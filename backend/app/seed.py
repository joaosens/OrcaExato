"""Seed idempotente multi-tenant com 2 organizações, 3 papéis RBAC e dados reais."""

from __future__ import annotations

from datetime import timedelta

from sqlmodel import Session, select

from app.config import settings
from app.api.routes_quotes import (
    build_company_params,
    create_quote_revision_from_simulation,
    load_template_pricing_map,
    persist_quote_from_simulation,
)
from app.models.entities import (
    BomRule,
    CompanyConfig,
    Material,
    ProductTemplate,
    Quote,
    Tenant,
    User,
    utc_now,
)
from app.modules.auth.security import hash_password
from app.modules.pricing_engine.calculator import (
    QuoteItemInput,
    simulate_quote_preview,
)

SHEET_DIMENSIONS_BY_CODE: dict[str, tuple[int, int]] = {
    "MDF-BR-18": (2750, 1850),
    "MDF-GRAF-18": (2750, 1850),
    "MDF-FUNDO-06": (2750, 1850),
    "VID-TEMP-08": (3210, 2200),
    "CHAPA-LAM-20": (3000, 1200),
}


def _ensure_tenant_and_users(
    session: Session,
    *,
    slug: str,
    name: str,
    users_spec: list[tuple[str, str, str]],
    demo_password_hash: str,
) -> tuple[Tenant, bool]:
    created_any = False
    tenant = session.exec(select(Tenant).where(Tenant.slug == slug)).first()
    if tenant is None:
        tenant = Tenant(slug=slug, name=name, active=True)
        session.add(tenant)
        session.flush()
        created_any = True
    assert tenant.id is not None

    for email, full_name, role in users_spec:
        normalized_email = email.strip().lower()
        existing_user = session.exec(
            select(User).where(User.email == normalized_email)
        ).first()
        if existing_user is None:
            session.add(
                User(
                    tenant_id=tenant.id,
                    email=normalized_email,
                    full_name=full_name,
                    password_hash=demo_password_hash,
                    role=role,
                    active=True,
                )
            )
            created_any = True

    session.flush()
    return tenant, created_any


def _seed_atelier_metais(session: Session, tenant: Tenant) -> bool:
    assert tenant.id is not None
    tid = tenant.id
    changed = False

    company = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == tid)
    ).first()
    existing_materials = list(
        session.exec(select(Material).where(Material.tenant_id == tid)).all()
    )
    existing_templates = list(
        session.exec(
            select(ProductTemplate).where(ProductTemplate.tenant_id == tid)
        ).all()
    )
    existing_quotes = list(
        session.exec(select(Quote).where(Quote.tenant_id == tid)).all()
    )

    if company is not None and existing_materials and existing_templates and existing_quotes:
        return False

    if company is None:
        company = CompanyConfig(
            tenant_id=tid,
            company_name="Atelier Metais, Vidros & Planejados Ltda",
            cnpj="27.419.830/0001-54",
            phone_whatsapp="5511987654321",
            tax_bps=600,
            commission_bps=500,
            target_margin_bps=2500,
            min_margin_bps=1500,
            quote_validity_days=7,
            pix_key="27419830000154",
            pix_merchant_name="ATELIER METAIS E VIDROS",
            pix_merchant_city="SAO PAULO",
            down_payment_bps=5000,
        )
        session.add(company)
        session.flush()
        changed = True

    materials_spec = [
        ("VID-TEMP-08", "Vidro Temperado Incolor 8mm", "VIDRO", "M2", 24000),
        ("PER-ALUM-BOX", "Perfil Alumínio U/Trilho Box", "PERFIL", "ML", 4200),
        ("KIT-ROLD-BOX", "Kit Roldanas e Puxador Inox Box", "FERRAGEM", "UN", 11500),
        ("MDF-BR-18", "Chapa MDF Branco Tx 18mm", "CHAPA", "M2", 13800),
        ("MDF-FUNDO-06", "Chapa MDF Fundo 6mm", "CHAPA", "M2", 6500),
        ("FITA-BORDA-22", "Fita de Borda PVC 22mm", "PERFIL", "ML", 450),
        ("DOB-AMORT-35", "Dobradiça Caneco 35mm c/ Amortecedor", "FERRAGEM", "UN", 1850),
        ("PUX-PERFIL-ALU", "Puxador Perfil Alumínio Anodizado", "FERRAGEM", "ML", 3600),
        ("MET-50X30-18", "Tubo Metalon Galvanizado 50x30mm #18", "PERFIL", "ML", 3400),
        ("CHAPA-LAM-20", "Chapa Aço Lambril Galvanizada #20", "CHAPA", "M2", 16500),
        ("KIT-BASC-PORTAO", "Kit Roldana/Trava/Cabo Portão Basculante", "FERRAGEM", "UN", 29000),
        ("MO-FAB-INST", "Mão de Obra Fabricação e Instalação", "MAO_DE_OBRA", "HOUR", 8500),
    ]

    materials_by_code: dict[str, Material] = {m.code: m for m in existing_materials}
    for code, name, category, unit_type, unit_cost_cents in materials_spec:
        if code not in materials_by_code:
            sheet_dims = SHEET_DIMENSIONS_BY_CODE.get(code)
            mat = Material(
                tenant_id=tid,
                code=code,
                name=name,
                category=category,
                unit_type=unit_type,
                unit_cost_cents=unit_cost_cents,
                sheet_width_mm=sheet_dims[0] if sheet_dims else None,
                sheet_height_mm=sheet_dims[1] if sheet_dims else None,
                active=True,
                updated_at=utc_now(),
            )
            session.add(mat)
            session.flush()
            materials_by_code[code] = mat
            changed = True

    templates_by_name: dict[str, ProductTemplate] = {
        t.name: t for t in existing_templates
    }
    templates_spec = [
        {
            "name": "Box Vidro Temperado 8mm",
            "niche": "VIDRACARIA",
            "description": "Box frontal de correr em vidro temperado 8mm com kit roldanas inox e perfis em alumínio.",
            "allow_depth": False,
            "min_width_mm": 700,
            "max_width_mm": 3200,
            "min_height_mm": 1500,
            "max_height_mm": 2400,
            "rules": [
                ("VID-TEMP-08", "(largura_mm * altura_mm) / 1000000", 800, False),
                ("PER-ALUM-BOX", "((largura_mm * 2) + (altura_mm * 2)) / 1000", 1000, False),
                ("KIT-ROLD-BOX", "ceil(largura_mm / 1800)", 0, True),
                ("MO-FAB-INST", "max(2, round(((largura_mm * altura_mm) / 1000000) * 1.1, 1))", 0, False),
            ],
        },
        {
            "name": "Armário Planejado MDF 18mm 2 Portas",
            "niche": "MARCENARIA",
            "description": "Armário sob medida em MDF 18mm com fundo 6mm, fita de borda PVC, dobradiças amortecidas e puxador perfil.",
            "allow_depth": True,
            "min_width_mm": 500,
            "max_width_mm": 2400,
            "min_height_mm": 600,
            "max_height_mm": 2700,
            "rules": [
                (
                    "MDF-BR-18",
                    "((largura_mm * altura_mm) + (2 * altura_mm * profundidade_mm) + (3 * largura_mm * profundidade_mm)) / 1000000",
                    1500,
                    False,
                ),
                ("MDF-FUNDO-06", "(largura_mm * altura_mm) / 1000000", 1000, False),
                ("FITA-BORDA-22", "((largura_mm * 6) + (altura_mm * 6)) / 1000", 1200, False),
                ("DOB-AMORT-35", "ceil(altura_mm / 550) * 2", 0, True),
                ("PUX-PERFIL-ALU", "(altura_mm * 2) / 1000", 500, False),
                ("MO-FAB-INST", "max(4, round(((largura_mm * altura_mm) / 1000000) * 2.5, 1))", 0, False),
            ],
        },
        {
            "name": "Portão Serralheria Metalon",
            "niche": "SERRALHERIA",
            "description": "Portão basculante estruturado em tubo metalon 50x30 #18 com fechamento em chapa lambril galvanizada.",
            "allow_depth": False,
            "min_width_mm": 1200,
            "max_width_mm": 6000,
            "min_height_mm": 1800,
            "max_height_mm": 3500,
            "rules": [
                ("MET-50X30-18", "((largura_mm * 4) + (altura_mm * 4)) / 1000", 1000, False),
                ("CHAPA-LAM-20", "(largura_mm * altura_mm) / 1000000", 1200, False),
                ("KIT-BASC-PORTAO", "1", 0, True),
                ("MO-FAB-INST", "max(6, round(((largura_mm * altura_mm) / 1000000) * 1.4, 1))", 0, False),
            ],
        },
    ]

    for spec in templates_spec:
        tpl_name = str(spec["name"])
        if tpl_name in templates_by_name:
            continue
        tpl = ProductTemplate(
            tenant_id=tid,
            name=tpl_name,
            niche=str(spec["niche"]),
            description=str(spec["description"]),
            allow_depth=bool(spec["allow_depth"]),
            min_width_mm=int(spec["min_width_mm"]),
            max_width_mm=int(spec["max_width_mm"]),
            min_height_mm=int(spec["min_height_mm"]),
            max_height_mm=int(spec["max_height_mm"]),
        )
        session.add(tpl)
        session.flush()
        assert tpl.id is not None
        for mat_code, formula, waste_bps, round_up in spec["rules"]:  # type: ignore[attr-defined]
            mat = materials_by_code[mat_code]
            assert mat.id is not None
            session.add(
                BomRule(
                    template_id=tpl.id,
                    material_id=mat.id,
                    quantity_formula=formula,
                    waste_bps=waste_bps,
                    round_up_unit=round_up,
                )
            )
        templates_by_name[tpl_name] = tpl
        changed = True

    session.flush()

    if not existing_quotes:
        box_tpl = templates_by_name["Box Vidro Temperado 8mm"]
        armario_tpl = templates_by_name["Armário Planejado MDF 18mm 2 Portas"]
        portao_tpl = templates_by_name["Portão Serralheria Metalon"]

        assert box_tpl.id is not None
        assert armario_tpl.id is not None
        assert portao_tpl.id is not None

        tpl_map = load_template_pricing_map(
            session, {box_tpl.id, armario_tpl.id, portao_tpl.id}, tid
        )
        company_params = build_company_params(company)
        now = utc_now()

        # Orçamento 1: Aprovado (Vidraçaria residencial) - v1
        sim1 = simulate_quote_preview(
            company=company_params,
            items=[
                QuoteItemInput(
                    template=tpl_map[box_tpl.id],
                    item_label="Suíte Master - Box Frontal",
                    width_mm=1450,
                    height_mm=2100,
                    quantity=1,
                ),
                QuoteItemInput(
                    template=tpl_map[box_tpl.id],
                    item_label="Banheiro Social - Box",
                    width_mm=1100,
                    height_mm=1950,
                    quantity=1,
                ),
            ],
            discount_cents=0,
        )
        persist_quote_from_simulation(
            session,
            tenant_id=tid,
            customer_name="Mariana Albuquerque",
            customer_phone="(11) 99234-8810",
            customer_document="384.291.048-22",
            notes="Incluso silicone antimofo e instalação agendada em até 7 dias úteis.",
            status_value="APPROVED",
            validity_days=company.quote_validity_days,
            simulation=sim1,
            quote_number=f"ORC-{now.year}-0001",
            created_at=now - timedelta(days=3),
            approved_at=now - timedelta(days=2),
            approved_by_name="Mariana Albuquerque",
            approved_by_doc="384.291.048-22",
            created_by_name="Ana Paula (Comercial)",
            change_reason="Proposta inicial aprovada pela cliente",
        )

        # Orçamento 2: Marcenaria com v1 e v2 no histórico de revisões
        sim2_v1 = simulate_quote_preview(
            company=company_params,
            items=[
                QuoteItemInput(
                    template=tpl_map[armario_tpl.id],
                    item_label="Cozinha - Torre Armário Superior",
                    width_mm=1200,
                    height_mm=2100,
                    depth_mm=550,
                    quantity=1,
                ),
                QuoteItemInput(
                    template=tpl_map[armario_tpl.id],
                    item_label="Lavanderia - Armário Multiuso",
                    width_mm=900,
                    height_mm=2000,
                    depth_mm=500,
                    quantity=1,
                ),
            ],
            discount_cents=0,
        )
        quote2 = persist_quote_from_simulation(
            session,
            tenant_id=tid,
            customer_name="Construtora Horizonte Sul Ltda",
            customer_phone="(11) 97112-4400",
            customer_document="18.940.112/0001-09",
            notes="Condições iniciais: 50% na aprovação e 50% na entrega.",
            status_value="SENT",
            validity_days=company.quote_validity_days,
            simulation=sim2_v1,
            quote_number=f"ORC-{now.year}-0002",
            created_at=now - timedelta(days=2),
            created_by_name="Ana Paula (Comercial)",
            change_reason="Levantamento inicial de medidas",
        )

        v2_items = [
            QuoteItemInput(
                template=tpl_map[armario_tpl.id],
                item_label="Cozinha - Torre Armário Superior",
                width_mm=1200,
                height_mm=2200,
                depth_mm=550,
                quantity=1,
            ),
            QuoteItemInput(
                template=tpl_map[armario_tpl.id],
                item_label="Lavanderia - Armário Multiuso",
                width_mm=900,
                height_mm=2100,
                depth_mm=500,
                quantity=1,
            ),
        ]
        base_sim2 = simulate_quote_preview(
            company=company_params,
            items=v2_items,
            discount_cents=0,
        )
        safe_discount = min(15000, base_sim2.max_discount_cents // 2)
        sim2_v2 = simulate_quote_preview(
            company=company_params,
            items=v2_items,
            discount_cents=safe_discount,
        )
        create_quote_revision_from_simulation(
            session,
            quote=quote2,
            config=company,
            simulation=sim2_v2,
            change_reason="Ajuste de pé-direito (+100 mm) após conferência em obra e desconto comercial",
            created_by_name="Ana Paula (Comercial)",
            notes_override="Condições: 50% via Pix na aprovação e 50% na conclusão da montagem.",
            status_override="SENT",
            created_at=now - timedelta(days=1),
        )

        # Orçamento 3: Rascunho (Serralheria) - v1
        sim3 = simulate_quote_preview(
            company=company_params,
            items=[
                QuoteItemInput(
                    template=tpl_map[portao_tpl.id],
                    item_label="Garagem Principal - Portão Basculante",
                    width_mm=3400,
                    height_mm=2450,
                    quantity=1,
                ),
            ],
            discount_cents=0,
        )
        persist_quote_from_simulation(
            session,
            tenant_id=tid,
            customer_name="Ricardo Mendes Engenharia",
            customer_phone="(11) 98440-1920",
            customer_document="42.105.780/0001-33",
            notes="Estrutura preparada para automação por motor basculante (não incluso).",
            status_value="DRAFT",
            validity_days=company.quote_validity_days,
            simulation=sim3,
            quote_number=f"ORC-{now.year}-0003",
            created_at=now,
            created_by_name="Carlos Eduardo (Diretoria)",
            change_reason="Emissão inicial da proposta",
        )
        changed = True

    return changed


def _seed_marcenaria_prime(session: Session, tenant: Tenant) -> bool:
    assert tenant.id is not None
    tid = tenant.id
    changed = False

    company = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == tid)
    ).first()
    existing_materials = list(
        session.exec(select(Material).where(Material.tenant_id == tid)).all()
    )
    existing_templates = list(
        session.exec(
            select(ProductTemplate).where(ProductTemplate.tenant_id == tid)
        ).all()
    )
    existing_quotes = list(
        session.exec(select(Quote).where(Quote.tenant_id == tid)).all()
    )

    if company is not None and existing_materials and existing_templates and existing_quotes:
        return False

    if company is None:
        company = CompanyConfig(
            tenant_id=tid,
            company_name="Marcenaria Prime Design Ltda",
            cnpj="45.812.900/0001-12",
            phone_whatsapp="5541998771234",
            tax_bps=800,
            commission_bps=400,
            target_margin_bps=2800,
            min_margin_bps=1800,
            quote_validity_days=10,
            pix_key="45812900000112",
            pix_merchant_name="MARCENARIA PRIME DESIGN",
            pix_merchant_city="CURITIBA",
            down_payment_bps=4000,
        )
        session.add(company)
        session.flush()
        changed = True

    materials_spec = [
        ("MDF-BR-18", "Chapa MDF Branco Supremo 18mm (Prime)", "CHAPA", "M2", 14900),
        ("MDF-GRAF-18", "Chapa MDF Grafite Trama 18mm", "CHAPA", "M2", 16900),
        ("MDF-FUNDO-06", "Chapa MDF Fundo Grafite 6mm", "CHAPA", "M2", 6900),
        ("FITA-BORDA-22", "Fita de Borda PVC Grafite 22mm", "PERFIL", "ML", 520),
        ("DOB-AMORT-35", "Dobradiça Soft-Close 35mm", "FERRAGEM", "UN", 2100),
        ("PUX-PERFIL-ALU", "Puxador Perfil Cava Preto Fosco", "FERRAGEM", "ML", 3900),
        ("MO-FAB-INST", "Mão de Obra Marcenaria Fina", "MAO_DE_OBRA", "HOUR", 9500),
    ]

    materials_by_code: dict[str, Material] = {m.code: m for m in existing_materials}
    for code, name, category, unit_type, unit_cost_cents in materials_spec:
        if code not in materials_by_code:
            sheet_dims = SHEET_DIMENSIONS_BY_CODE.get(code)
            mat = Material(
                tenant_id=tid,
                code=code,
                name=name,
                category=category,
                unit_type=unit_type,
                unit_cost_cents=unit_cost_cents,
                sheet_width_mm=sheet_dims[0] if sheet_dims else None,
                sheet_height_mm=sheet_dims[1] if sheet_dims else None,
                active=True,
                updated_at=utc_now(),
            )
            session.add(mat)
            session.flush()
            materials_by_code[code] = mat
            changed = True

    templates_by_name: dict[str, ProductTemplate] = {
        t.name: t for t in existing_templates
    }
    prime_tpl_name = "Roupeiro Sob Medida MDF Grafite"
    if prime_tpl_name not in templates_by_name:
        tpl = ProductTemplate(
            tenant_id=tid,
            name=prime_tpl_name,
            niche="MARCENARIA",
            description="Roupeiro alto padrão em MDF Grafite 18mm com fundo 6mm e ferragens soft-close.",
            allow_depth=True,
            min_width_mm=600,
            max_width_mm=2600,
            min_height_mm=1000,
            max_height_mm=2700,
        )
        session.add(tpl)
        session.flush()
        assert tpl.id is not None
        prime_rules = [
            (
                "MDF-GRAF-18",
                "((largura_mm * altura_mm) + (2 * altura_mm * profundidade_mm) + (3 * largura_mm * profundidade_mm)) / 1000000",
                1500,
                False,
            ),
            ("MDF-FUNDO-06", "(largura_mm * altura_mm) / 1000000", 1000, False),
            ("FITA-BORDA-22", "((largura_mm * 6) + (altura_mm * 6)) / 1000", 1200, False),
            ("DOB-AMORT-35", "ceil(altura_mm / 550) * 2", 0, True),
            ("PUX-PERFIL-ALU", "(altura_mm * 2) / 1000", 500, False),
            ("MO-FAB-INST", "max(4, round(((largura_mm * altura_mm) / 1000000) * 2.5, 1))", 0, False),
        ]
        for mat_code, formula, waste_bps, round_up in prime_rules:
            mat = materials_by_code[mat_code]
            assert mat.id is not None
            session.add(
                BomRule(
                    template_id=tpl.id,
                    material_id=mat.id,
                    quantity_formula=formula,
                    waste_bps=waste_bps,
                    round_up_unit=round_up,
                )
            )
        templates_by_name[prime_tpl_name] = tpl
        changed = True

    session.flush()

    if not existing_quotes:
        prime_tpl = templates_by_name[prime_tpl_name]
        assert prime_tpl.id is not None
        tpl_map = load_template_pricing_map(session, {prime_tpl.id}, tid)
        company_params = build_company_params(company)
        now = utc_now()
        sim = simulate_quote_preview(
            company=company_params,
            items=[
                QuoteItemInput(
                    template=tpl_map[prime_tpl.id],
                    item_label="Suíte Casal - Roupeiro Grafite",
                    width_mm=1800,
                    height_mm=2400,
                    depth_mm=600,
                    quantity=1,
                )
            ],
            discount_cents=0,
        )
        persist_quote_from_simulation(
            session,
            tenant_id=tid,
            customer_name="Estúdio Batel Interiores",
            customer_phone="(41) 99120-5500",
            customer_document="33.210.890/0001-77",
            notes="Sinal de 40% via Pix na aprovação e saldo na entrega instalada.",
            status_value="SENT",
            validity_days=company.quote_validity_days,
            simulation=sim,
            quote_number=f"ORC-{now.year}-0001",
            created_at=now,
            created_by_name="Juliana Ramos (Comercial)",
            change_reason="Emissão inicial da proposta",
        )
        changed = True

    return changed


def provision_starter_catalog_for_tenant(
    session: Session,
    *,
    tenant: Tenant,
    cnpj: str,
    phone_whatsapp: str,
    niche: str,
) -> None:
    """Inicializa CompanyConfig e catálogo inicial determinístico para novos workspaces."""
    assert tenant.id is not None
    tid = tenant.id

    merchant_name = (tenant.name or "ORCAEXATO WORKSPACE")[:60].upper()
    company = CompanyConfig(
        tenant_id=tid,
        company_name=tenant.name,
        cnpj=cnpj,
        phone_whatsapp=phone_whatsapp,
        tax_bps=600,
        commission_bps=500,
        target_margin_bps=2500,
        min_margin_bps=1500,
        quote_validity_days=7,
        pix_key=cnpj if cnpj != "00.000.000/0001-00" else "",
        pix_merchant_name=merchant_name,
        pix_merchant_city=settings.DEFAULT_PIX_MERCHANT_CITY,
        down_payment_bps=5000,
    )
    session.add(company)

    starter_materials = [
        ("VID-TEMP-08", "Vidro Temperado Incolor 8mm", "VIDRO", "M2", 24000),
        ("PER-ALUM-BOX", "Perfil Alumínio U/Trilho Box", "PERFIL", "ML", 4200),
        ("MDF-BR-18", "Chapa MDF Branco Tx 18mm", "CHAPA", "M2", 13800),
        ("FITA-BORDA-22", "Fita de Borda PVC 22mm", "PERFIL", "ML", 450),
        ("DOB-AMORT-35", "Dobradiça Caneco 35mm c/ Amortecedor", "FERRAGEM", "UN", 1850),
        ("MET-50X30-18", "Tubo Metalon Galvanizado 50x30mm #18", "PERFIL", "ML", 3400),
        ("CHAPA-LAM-20", "Chapa Aço Lambril Galvanizada #20", "CHAPA", "M2", 16500),
        ("MO-FAB-INST", "Mão de Obra Fabricação e Instalação", "MAO_DE_OBRA", "HOUR", 8500),
    ]
    materials_by_code: dict[str, Material] = {}
    for code, name, category, unit_type, unit_cost_cents in starter_materials:
        sheet_dims = SHEET_DIMENSIONS_BY_CODE.get(code)
        mat = Material(
            tenant_id=tid,
            code=code,
            name=name,
            category=category,
            unit_type=unit_type,
            unit_cost_cents=unit_cost_cents,
            sheet_width_mm=sheet_dims[0] if sheet_dims else None,
            sheet_height_mm=sheet_dims[1] if sheet_dims else None,
            active=True,
            updated_at=utc_now(),
        )
        session.add(mat)
        session.flush()
        materials_by_code[code] = mat

    if niche == "VIDRACARIA":
        tpl_spec = (
            "Box Vidro Temperado 8mm",
            "VIDRACARIA",
            "Box frontal de correr em vidro temperado 8mm com perfis de alumínio e instalação.",
            False,
            700,
            3200,
            1500,
            2400,
            [
                ("VID-TEMP-08", "(largura_mm * altura_mm) / 1000000", 800, False),
                ("PER-ALUM-BOX", "((largura_mm * 2) + (altura_mm * 2)) / 1000", 1000, False),
                ("MO-FAB-INST", "max(2, round(((largura_mm * altura_mm) / 1000000) * 1.1, 1))", 0, False),
            ],
        )
    elif niche == "SERRALHERIA":
        tpl_spec = (
            "Portão Basculante Metalon",
            "SERRALHERIA",
            "Portão basculante em tubo metalon 50x30 #18 com chapa lambril galvanizada.",
            False,
            1200,
            6000,
            1800,
            3500,
            [
                ("MET-50X30-18", "((largura_mm * 4) + (altura_mm * 4)) / 1000", 1000, False),
                ("CHAPA-LAM-20", "(largura_mm * altura_mm) / 1000000", 1200, False),
                ("MO-FAB-INST", "max(6, round(((largura_mm * altura_mm) / 1000000) * 1.4, 1))", 0, False),
            ],
        )
    else:
        tpl_spec = (
            "Armário Planejado MDF 18mm 2 Portas",
            niche if niche in ("MARCENARIA", "GERAL") else "MARCENARIA",
            "Módulo sob medida em MDF 18mm com fita de borda, dobradiças amortecidas e fabricação.",
            True,
            500,
            2400,
            600,
            2700,
            [
                (
                    "MDF-BR-18",
                    "((largura_mm * altura_mm) + (2 * altura_mm * profundidade_mm) + (3 * largura_mm * profundidade_mm)) / 1000000",
                    1500,
                    False,
                ),
                ("FITA-BORDA-22", "((largura_mm * 6) + (altura_mm * 6)) / 1000", 1200, False),
                ("DOB-AMORT-35", "ceil(altura_mm / 550) * 2", 0, True),
                ("MO-FAB-INST", "max(4, round(((largura_mm * altura_mm) / 1000000) * 2.5, 1))", 0, False),
            ],
        )

    tpl = ProductTemplate(
        tenant_id=tid,
        name=tpl_spec[0],
        niche=tpl_spec[1],
        description=tpl_spec[2],
        allow_depth=tpl_spec[3],
        min_width_mm=tpl_spec[4],
        max_width_mm=tpl_spec[5],
        min_height_mm=tpl_spec[6],
        max_height_mm=tpl_spec[7],
    )
    session.add(tpl)
    session.flush()
    assert tpl.id is not None

    for mat_code, formula, waste_bps, round_up in tpl_spec[8]:
        mat = materials_by_code[mat_code]
        assert mat.id is not None
        session.add(
            BomRule(
                template_id=tpl.id,
                material_id=mat.id,
                quantity_formula=formula,
                waste_bps=waste_bps,
                round_up_unit=round_up,
            )
        )

    session.flush()

    # Cria 1 orçamento demonstrativo para que o novo workspace já possa testar simulação e Paywall de PDF
    tpl_map = load_template_pricing_map(session, {tpl.id}, tid)
    company_params = build_company_params(company)
    now = utc_now()
    starter_sim = simulate_quote_preview(
        company=company_params,
        items=[
            QuoteItemInput(
                template=tpl_map[tpl.id],
                item_label=f"{tpl.name} — Demonstração Inicial",
                width_mm=1200 if tpl.allow_depth else 1400,
                height_mm=2100,
                depth_mm=550 if tpl.allow_depth else 0,
                quantity=1,
            )
        ],
        discount_cents=0,
    )
    persist_quote_from_simulation(
        session,
        tenant_id=tid,
        customer_name="Cliente Demonstração Inicial",
        customer_phone="(11) 99000-0000",
        customer_document=None,
        notes="Proposta inicial gerada no provisionamento do workspace.",
        status_value="SENT",
        validity_days=company.quote_validity_days,
        simulation=starter_sim,
        quote_number=f"ORC-{now.year}-0001",
        created_at=now,
        created_by_name="Sistema",
        change_reason="Provisionamento inicial do workspace",
    )
    session.flush()


def seed_database(
    session: Session,
    *,
    tenant_id: int | None = None,
) -> dict[str, int | bool]:
    """Popula Tenants 1 e 2, usuários RBAC, insumos, templates e orçamentos."""
    demo_pw_hash = hash_password(settings.DEMO_DEFAULT_PASSWORD)

    t1, t1_users_created = _ensure_tenant_and_users(
        session,
        slug="atelier-metais",
        name="Atelier Metais, Vidros & Planejados Ltda",
        users_spec=[
            ("admin@orcaexato.com.br", "Carlos Eduardo (Diretoria)", "ADMIN"),
            ("vendedor@orcaexato.com.br", "Ana Paula (Comercial)", "VENDEDOR"),
            ("oficina@orcaexato.com.br", "Marcos Silva (Produção)", "OFICINA"),
        ],
        demo_password_hash=demo_pw_hash,
    )
    t2, t2_users_created = _ensure_tenant_and_users(
        session,
        slug="marcenaria-prime",
        name="Marcenaria Prime Design Ltda",
        users_spec=[
            ("admin@prime.com.br", "Henrique Prado (Diretoria)", "ADMIN"),
            ("vendedor@prime.com.br", "Juliana Ramos (Comercial)", "VENDEDOR"),
            ("oficina@prime.com.br", "Roberto Alves (Produção)", "OFICINA"),
        ],
        demo_password_hash=demo_pw_hash,
    )

    t1_data_created = _seed_atelier_metais(session, t1)
    t2_data_created = _seed_marcenaria_prime(session, t2)

    seeded_any = (
        t1_users_created or t2_users_created or t1_data_created or t2_data_created
    )
    session.commit()

    assert t1.id is not None
    scope_tid = tenant_id if tenant_id is not None else t1.id

    materials_count = len(
        session.exec(select(Material).where(Material.tenant_id == scope_tid)).all()
    )
    templates_count = len(
        session.exec(
            select(ProductTemplate).where(ProductTemplate.tenant_id == scope_tid)
        ).all()
    )
    quotes_count = len(
        session.exec(select(Quote).where(Quote.tenant_id == scope_tid)).all()
    )

    return {
        "seeded": seeded_any,
        "materials_count": materials_count,
        "templates_count": templates_count,
        "quotes_count": quotes_count,
    }
