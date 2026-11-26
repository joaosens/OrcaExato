"""Testes de Auth JWT, Multi-Tenancy, RBAC 3 papéis, Corte 2D, Revisões e Pix."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
import re
from typing import Any
import zlib

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text
from sqlmodel import Session

import app.db as db_module
import app.main as main_module
from app.db import build_engine, create_db_and_tables, get_session
from app.modules.auth.security import (
    TokenValidationError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.modules.cutting_engine.guillotine import CuttingPiece, pack_guillotine_2d
from app.modules.pix_engine.brcode import (
    build_pix_brcode,
    crc16_ccitt_false,
    verify_pix_brcode_crc,
)
from app.modules.pix_engine.qrcode_svg import generate_qr_svg


@pytest.fixture()
def multi_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_v02_orcaexato.db"
    test_engine = build_engine(f"sqlite:///{db_file}")

    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(main_module, "engine", test_engine)

    def _override_get_session():
        with Session(test_engine) as session:
            yield session

    main_module.app.dependency_overrides[get_session] = _override_get_session
    try:
        with TestClient(main_module.app) as test_client:
            yield test_client, test_engine
    finally:
        main_module.app.dependency_overrides.clear()
        test_engine.dispose()


def _collect_all_keys(payload: Any) -> list[str]:
    keys: list[str] = []
    if isinstance(payload, dict):
        for k, v in payload.items():
            keys.append(str(k).lower())
            keys.extend(_collect_all_keys(v))
    elif isinstance(payload, list):
        for item in payload:
            keys.extend(_collect_all_keys(item))
    return keys


def _auth_headers(
    http: TestClient,
    *,
    role: str = "ADMIN",
    tenant_slug: str = "atelier-metais",
) -> dict[str, str]:
    resp = http.post(
        "/api/auth/demo-login",
        json={"role": role, "tenant_slug": tenant_slug},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_password_hashing_and_jwt_hs256_stdlib() -> None:
    hashed = hash_password("demo123")
    assert hashed.startswith("pbkdf2_sha256$200000$")
    assert verify_password("demo123", hashed) is True
    assert verify_password("errada", hashed) is False
    assert verify_password("demo123", "malformed") is False

    token = create_access_token(
        {"sub": "1", "tenant_id": 1, "role": "ADMIN"},
        secret_key="segredo-teste",
        expires_minutes=10,
    )
    claims = decode_access_token(token, secret_key="segredo-teste")
    assert claims["sub"] == "1"
    assert claims["tenant_id"] == 1
    assert claims["role"] == "ADMIN"

    # Assinatura adulterada
    header_b64, payload_b64, sig_b64 = token.split(".")
    tampered_sig = ("A" if sig_b64[0] != "A" else "B") + sig_b64[1:]
    with pytest.raises(TokenValidationError):
        decode_access_token(
            f"{header_b64}.{payload_b64}.{tampered_sig}",
            secret_key="segredo-teste",
        )

    # Token expirado
    expired = create_access_token(
        {"sub": "1", "tenant_id": 1, "role": "ADMIN"},
        secret_key="segredo-teste",
        expires_minutes=-1,
    )
    with pytest.raises(TokenValidationError):
        decode_access_token(expired, secret_key="segredo-teste")


def test_login_endpoints_and_unauthenticated_401(multi_client) -> None:
    http, _ = multi_client

    # Rotas protegidas exigem JWT (401 sem token)
    for method, path in (
        ("GET", "/api/auth/me"),
        ("GET", "/api/config"),
        ("GET", "/api/materials"),
        ("GET", "/api/templates"),
        ("GET", "/api/quotes"),
        ("GET", "/api/workshop/orders"),
        ("GET", "/api/quotes/1/cutting-plan"),
        ("GET", "/api/quotes/1/pdf/bom"),
    ):
        r = http.request(method, path)
        assert r.status_code == 401, f"Esperava 401 em {method} {path}, veio {r.status_code}"

    # Login por email/senha válido e inválido
    bad_login = http.post(
        "/api/auth/login",
        json={"email": "admin@orcaexato.com.br", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    good_login = http.post(
        "/api/auth/login",
        json={"email": "admin@orcaexato.com.br", "password": "demo123"},
    )
    assert good_login.status_code == 200
    body = good_login.json()
    assert body["user"]["role"] == "ADMIN"
    assert body["tenant"]["slug"] == "atelier-metais"

    me = http.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "admin@orcaexato.com.br"

    # ?token= query param funciona para links diretos de PDF no browser
    quotes = http.get(
        "/api/quotes",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    ).json()["quotes"]
    qid = quotes[0]["id"]
    pdf_by_query = http.get(
        f"/api/quotes/{qid}/pdf/proposal?token={body['access_token']}"
    )
    assert pdf_by_query.status_code == 200
    assert pdf_by_query.content.startswith(b"%PDF-")


def test_multi_tenant_strict_isolation(multi_client) -> None:
    http, _ = multi_client
    h_t1 = _auth_headers(http, role="ADMIN", tenant_slug="atelier-metais")
    h_t2 = _auth_headers(http, role="ADMIN", tenant_slug="marcenaria-prime")

    t1_materials = http.get("/api/materials", headers=h_t1).json()
    t2_materials = http.get("/api/materials", headers=h_t2).json()
    assert len(t1_materials) == 12
    assert any(m["code"] == "MDF-BR-18" for m in t1_materials)
    assert any(m["code"] == "MDF-BR-18" for m in t2_materials)
    assert any(m["code"] == "MDF-GRAF-18" for m in t2_materials)

    t1_quotes = http.get("/api/quotes", headers=h_t1).json()["quotes"]
    t2_quotes = http.get("/api/quotes", headers=h_t2).json()["quotes"]
    assert len(t1_quotes) == 3
    assert len(t2_quotes) == 1

    t1_quote_id = t1_quotes[0]["id"]
    t1_mat_id = t1_materials[0]["id"]
    t1_tpl = http.get("/api/templates", headers=h_t1).json()[0]

    # Tenant 2 não pode acessar recursos do Tenant 1 (404)
    assert http.get(f"/api/quotes/{t1_quote_id}", headers=h_t2).status_code == 404
    assert http.get(f"/api/quotes/{t1_quote_id}/revisions", headers=h_t2).status_code == 404
    assert http.get(f"/api/quotes/{t1_quote_id}/cutting-plan", headers=h_t2).status_code == 404
    assert http.get(f"/api/workshop/orders/{t1_quote_id}", headers=h_t2).status_code == 404
    assert http.get(f"/api/quotes/{t1_quote_id}/pdf/proposal", headers=h_t2).status_code == 404
    assert http.get(f"/api/quotes/{t1_quote_id}/pdf/bom", headers=h_t2).status_code == 404
    assert (
        http.patch(
            f"/api/materials/{t1_mat_id}",
            headers=h_t2,
            json={"unit_cost_cents": 99999},
        ).status_code
        == 404
    )

    # Tenant 2 não pode criar orçamento referenciando template do Tenant 1
    cross_tpl_quote = http.post(
        "/api/quotes",
        headers=h_t2,
        json={
            "customer_name": "Cliente Cruzado",
            "customer_phone": "(41) 99999-0000",
            "items": [
                {
                    "template_id": t1_tpl["id"],
                    "item_label": "Tentativa",
                    "width_mm": 1200,
                    "height_mm": 2000,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
            "status": "SENT",
        },
    )
    assert cross_tpl_quote.status_code == 404

    # Portal público de Tenant 2 retorna empresa e Pix do Tenant 2
    t2_public = http.get(f"/api/public/quotes/{t2_quotes[0]['public_token']}").json()
    assert t2_public["company"]["company_name"] == "Marcenaria Prime Design Ltda"
    assert t2_public["pix_key"] == "45812900000112"
    assert t2_public["down_payment_bps"] == 4000


def test_vendedor_rbac_and_strict_zero_cost_leak(multi_client) -> None:
    http, _ = multi_client
    h_seller = _auth_headers(http, role="VENDEDOR", tenant_slug="atelier-metais")

    # Rotas bloqueadas (403)
    assert http.get("/api/config", headers=h_seller).status_code == 403
    assert http.put(
        "/api/config",
        headers=h_seller,
        json={
            "company_name": "X",
            "cnpj": "1234",
            "phone_whatsapp": "11999999",
            "tax_bps": 600,
            "commission_bps": 500,
            "target_margin_bps": 2500,
            "min_margin_bps": 1500,
            "quote_validity_days": 7,
        },
    ).status_code == 403
    assert http.post("/api/demo/seed", headers=h_seller).status_code == 403
    assert http.get("/api/materials", headers=h_seller).status_code == 403
    assert http.post(
        "/api/materials",
        headers=h_seller,
        json={
            "code": "TESTE",
            "name": "Teste",
            "category": "CHAPA",
            "unit_type": "M2",
            "unit_cost_cents": 1000,
        },
    ).status_code == 403
    assert http.patch("/api/materials/1", headers=h_seller, json={"unit_cost_cents": 100}).status_code == 403
    assert http.post(
        "/api/templates/validate-formula",
        headers=h_seller,
        json={"quantity_formula": "1"},
    ).status_code == 403
    assert http.post(
        "/api/templates",
        headers=h_seller,
        json={
            "name": "Proibido",
            "niche": "GERAL",
            "description": "Proibido",
            "allow_depth": False,
            "min_width_mm": 200,
            "max_width_mm": 1000,
            "min_height_mm": 200,
            "max_height_mm": 1000,
            "bom_rules": [{"material_id": 1, "quantity_formula": "1", "waste_bps": 0, "round_up_unit": False}],
        },
    ).status_code == 403
    assert http.get("/api/quotes/1/pdf/bom", headers=h_seller).status_code == 403
    assert http.get("/api/quotes/1/cutting-plan", headers=h_seller).status_code == 403
    assert http.get("/api/workshop/orders", headers=h_seller).status_code == 403
    assert http.get("/api/workshop/orders/1", headers=h_seller).status_code == 403

    # Rotas permitidas para VENDEDOR com ZERO chaves de custo/lucro/bom
    forbidden = ("cost", "profit", "bom")

    templates_resp = http.get("/api/templates", headers=h_seller)
    assert templates_resp.status_code == 200
    templates = templates_resp.json()
    assert len(templates) == 3
    for key in _collect_all_keys(templates):
        assert not any(frag in key for frag in forbidden), f"Vazamento em templates: {key}"

    box_tpl = next(t for t in templates if "Box Vidro" in t["name"])
    sim_resp = http.post(
        "/api/quotes/simulate",
        headers=h_seller,
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Vendedor",
                    "width_mm": 1400,
                    "height_mm": 2100,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
        },
    )
    assert sim_resp.status_code == 200
    sim = sim_resp.json()
    for key in _collect_all_keys(sim):
        assert not any(frag in key for frag in forbidden), f"Vazamento em simulate: {key}"
    assert sim["margin_health"] == "HEALTHY"
    assert sim["is_margin_allowed"] is True
    assert sim["min_allowed_price_cents"] == sim["subtotal_suggested_cents"] - sim["max_discount_cents"]

    # Margin Guard continua ativo para VENDEDOR (422)
    blocked = http.post(
        "/api/quotes",
        headers=h_seller,
        json={
            "customer_name": "Cliente Vendedor",
            "customer_phone": "(11) 98888-1111",
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Vendedor",
                    "width_mm": 1400,
                    "height_mm": 2100,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": sim["max_discount_cents"] + 1,
            "status": "SENT",
        },
    )
    assert blocked.status_code == 422

    # Criação válida + GET detail + list + status + revisions
    created = http.post(
        "/api/quotes",
        headers=h_seller,
        json={
            "customer_name": "Cliente Vendedor OK",
            "customer_phone": "(11) 98888-2222",
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Vendedor",
                    "width_mm": 1400,
                    "height_mm": 2100,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": sim["max_discount_cents"],
            "status": "DRAFT",
        },
    )
    assert created.status_code == 201
    q_detail = created.json()
    qid = q_detail["id"]
    assert q_detail["margin_health"] in ("HEALTHY", "WARNING")

    list_json = http.get("/api/quotes", headers=h_seller).json()
    detail_json = http.get(f"/api/quotes/{qid}", headers=h_seller).json()
    status_json = http.patch(
        f"/api/quotes/{qid}/status",
        headers=h_seller,
        json={"status": "SENT"},
    ).json()
    revs_json = http.get(f"/api/quotes/{qid}/revisions", headers=h_seller).json()
    rev2_json = http.post(
        f"/api/quotes/{qid}/revisions",
        headers=h_seller,
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Vendedor Revisado",
                    "width_mm": 1500,
                    "height_mm": 2100,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
            "change_reason": "Largura ajustada em obra",
        },
    ).json()

    for payload in (q_detail, list_json, detail_json, status_json, revs_json, rev2_json):
        for key in _collect_all_keys(payload):
            assert not any(frag in key for frag in forbidden), (
                f"Chave sensível '{key}' vazou para VENDEDOR"
            )

    # Vendedor pode baixar PDF comercial do cliente
    prop_pdf = http.get(f"/api/quotes/{qid}/pdf/proposal", headers=h_seller)
    assert prop_pdf.status_code == 200
    assert prop_pdf.content.startswith(b"%PDF-")


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Descomprime streams FlateDecode de um PDF gerado pelo fpdf2 para inspeção textual."""
    chunks: list[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", pdf_bytes, flags=re.DOTALL):
        raw = match.group(1)
        try:
            chunks.append(zlib.decompress(raw).decode("latin-1", errors="replace"))
        except zlib.error:
            chunks.append(raw.decode("latin-1", errors="replace"))
    return "\n".join(chunks)


def test_oficina_rbac_zero_price_cost_and_pdf_omits_costs(multi_client) -> None:
    http, _ = multi_client
    h_admin = _auth_headers(http, role="ADMIN", tenant_slug="atelier-metais")
    h_oficina = _auth_headers(http, role="OFICINA", tenant_slug="atelier-metais")

    # Rotas comerciais/admin bloqueadas (403)
    assert http.get("/api/quotes", headers=h_oficina).status_code == 403
    assert http.get("/api/quotes/1", headers=h_oficina).status_code == 403
    assert http.post("/api/quotes/simulate", headers=h_oficina, json={"items": [{"template_id": 1, "item_label": "x", "width_mm": 1000, "height_mm": 2000, "depth_mm": 0, "quantity": 1}], "discount_cents": 0}).status_code == 403
    assert http.get("/api/quotes/1/revisions", headers=h_oficina).status_code == 403
    assert http.get("/api/quotes/1/pdf/proposal", headers=h_oficina).status_code == 403
    assert http.get("/api/materials", headers=h_oficina).status_code == 403
    assert http.get("/api/templates", headers=h_oficina).status_code == 403
    assert http.get("/api/config", headers=h_oficina).status_code == 403

    # Ordens da oficina sem nenhum campo comercial/custo
    orders_resp = http.get("/api/workshop/orders", headers=h_oficina)
    assert orders_resp.status_code == 200
    orders = orders_resp.json()
    assert len(orders) == 3

    forbidden_workshop = ("cost", "price", "margin", "profit", "subtotal", "discount", "total_final")
    for key in _collect_all_keys(orders):
        assert not any(frag in key for frag in forbidden_workshop), f"Vazou em orders: {key}"

    armario_order = next(o for o in orders if o["quote_number"].endswith("0002"))
    qid = armario_order["id"]

    detail_resp = http.get(f"/api/workshop/orders/{qid}", headers=h_oficina)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    for key in _collect_all_keys(detail):
        assert not any(frag in key for frag in forbidden_workshop), f"Vazou em order detail: {key}"

    cutting_resp = http.get(f"/api/quotes/{qid}/cutting-plan", headers=h_oficina)
    assert cutting_resp.status_code == 200
    for key in _collect_all_keys(cutting_resp.json()):
        assert not any(frag in key for frag in forbidden_workshop), f"Vazou em cutting-plan: {key}"

    # PDF BOM da OFICINA não contém custos/R$ enquanto PDF BOM do ADMIN contém custos
    pdf_oficina = http.get(f"/api/quotes/{qid}/pdf/bom", headers=h_oficina)
    assert pdf_oficina.status_code == 200
    assert pdf_oficina.content.startswith(b"%PDF-")
    oficina_text = _extract_pdf_text(pdf_oficina.content)
    assert "MDF-BR-18" in oficina_text
    assert "Custo Congelado" not in oficina_text
    assert "Custo Total" not in oficina_text
    assert "R$" not in oficina_text

    pdf_admin = http.get(f"/api/quotes/{qid}/pdf/bom", headers=h_admin)
    assert pdf_admin.status_code == 200
    assert pdf_admin.content.startswith(b"%PDF-")
    admin_text = _extract_pdf_text(pdf_admin.content)
    assert "Custo Congelado" in admin_text
    assert "Custo Total" in admin_text
    assert "R$" in admin_text


def test_cutting_plan_guillotine_invariants_and_cabinet_decomposition(multi_client) -> None:
    # 1. Teste unitário puro do empacotador 2D
    pieces = [
        CuttingPiece("p1", "Porta 1", "Armário", 600, 2200),
        CuttingPiece("p2", "Porta 2", "Armário", 600, 2200),
        CuttingPiece("p3", "Lateral 1", "Armário", 550, 2200),
        CuttingPiece("p4", "Lateral 2", "Armário", 550, 2200),
        CuttingPiece("p5", "Base", "Armário", 1200, 550),
        CuttingPiece("p6", "Topo", "Armário", 1200, 550),
        CuttingPiece("p7", "Prat.", "Armário", 1200, 550),
        CuttingPiece("p8", "Painel Extra Grande", "Portão", 3400, 2450),
    ]
    plan = pack_guillotine_2d(
        material_code="MDF-BR-18",
        material_name="MDF Branco",
        pieces=pieces,
        sheet_width_mm=2750,
        sheet_height_mm=1850,
        kerf_mm=4,
        allow_rotation=True,
    )
    assert plan.total_sheets >= 1
    assert plan.utilization_bps + plan.waste_bps == 10000
    assert any(
        pl.was_split for sh in plan.sheets for pl in sh.placements
    ), "Peça 3400x2450 deve ser dividida deterministicamente"

    for sh in plan.sheets:
        assert sh.used_area_mm2 == sum(p.w_mm * p.h_mm for p in sh.placements)
        for i, a in enumerate(sh.placements):
            assert a.x_mm >= 0 and a.y_mm >= 0
            assert a.x_mm + a.w_mm <= sh.sheet_width_mm
            assert a.y_mm + a.h_mm <= sh.sheet_height_mm
            for b in sh.placements[i + 1 :]:
                overlap_x = a.x_mm < b.x_mm + b.w_mm and b.x_mm < a.x_mm + a.w_mm
                overlap_y = a.y_mm < b.y_mm + b.h_mm and b.y_mm < a.y_mm + a.h_mm
                assert not (overlap_x and overlap_y), f"Sobreposição entre {a.piece_id} e {b.piece_id}"

    # 2. Teste via API no orçamento de marcenaria (2 armários = 14 peças MDF-BR-18 + 2 painéis MDF-FUNDO-06)
    http, _ = multi_client
    h_oficina = _auth_headers(http, role="OFICINA", tenant_slug="atelier-metais")
    orders = http.get("/api/workshop/orders", headers=h_oficina).json()
    armario_order = next(o for o in orders if o["quote_number"].endswith("0002"))
    portao_order = next(o for o in orders if o["quote_number"].endswith("0003"))

    armario_plan = http.get(
        f"/api/quotes/{armario_order['id']}/cutting-plan?kerf_mm=4&allow_rotation=true",
        headers=h_oficina,
    ).json()
    mdf18_plan = next(
        mp for mp in armario_plan["material_plans"] if mp["material_code"] == "MDF-BR-18"
    )
    fundo_plan = next(
        mp for mp in armario_plan["material_plans"] if mp["material_code"] == "MDF-FUNDO-06"
    )
    assert mdf18_plan["total_pieces"] == 14
    assert mdf18_plan["sheet_width_mm"] == 2750
    assert mdf18_plan["sheet_height_mm"] == 1850
    assert fundo_plan["total_pieces"] == 2

    # Portão 3400x2450 em CHAPA-LAM-20 (3000x1200) -> split automático
    portao_plan = http.get(
        f"/api/quotes/{portao_order['id']}/cutting-plan",
        headers=h_oficina,
    ).json()
    chapa_plan = next(
        mp for mp in portao_plan["material_plans"] if mp["material_code"] == "CHAPA-LAM-20"
    )
    assert chapa_plan["sheet_width_mm"] == 3000
    assert chapa_plan["sheet_height_mm"] == 1200
    assert chapa_plan["total_pieces"] == 3
    assert all(
        pl["was_split"] for sh in chapa_plan["sheets"] for pl in sh["placements"]
    )


def test_quote_revisions_v1_v2_and_approved_conflict_409(multi_client) -> None:
    http, _ = multi_client
    h_admin = _auth_headers(http, role="ADMIN", tenant_slug="atelier-metais")

    quotes = http.get("/api/quotes", headers=h_admin).json()["quotes"]
    q2 = next(q for q in quotes if q["quote_number"].endswith("0002"))
    assert q2["revision_number"] == 2
    q2_revs = http.get(f"/api/quotes/{q2['id']}/revisions", headers=h_admin).json()
    assert [r["revision_number"] for r in q2_revs] == [1, 2]

    # Cria novo orçamento v1 -> cria v2 -> aprova -> bloqueia v3 com 409
    templates = http.get("/api/templates", headers=h_admin).json()
    box_tpl = next(t for t in templates if "Box Vidro" in t["name"])
    created = http.post(
        "/api/quotes",
        headers=h_admin,
        json={
            "customer_name": "Cliente Revisão",
            "customer_phone": "(11) 97777-8888",
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Banheiro",
                    "width_mm": 1200,
                    "height_mm": 2000,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
            "status": "SENT",
        },
    ).json()
    assert created["revision_number"] == 1
    revs_v1 = http.get(f"/api/quotes/{created['id']}/revisions", headers=h_admin).json()
    assert len(revs_v1) == 1

    # Nova revisão respeita Margin Guard (422 se desconto impossível)
    bad_rev = http.post(
        f"/api/quotes/{created['id']}/revisions",
        headers=h_admin,
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Banheiro",
                    "width_mm": 1200,
                    "height_mm": 2000,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": created["total_final_cents"] - 100,
            "change_reason": "Desconto abusivo",
        },
    )
    assert bad_rev.status_code == 422

    # Revisão v2 válida altera medidas e valor
    v2 = http.post(
        f"/api/quotes/{created['id']}/revisions",
        headers=h_admin,
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Banheiro Ampliado",
                    "width_mm": 1600,
                    "height_mm": 2150,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
            "change_reason": "Ampliação do vão",
        },
    )
    assert v2.status_code == 201
    v2_json = v2.json()
    assert v2_json["revision_number"] == 2
    assert v2_json["total_final_cents"] > created["total_final_cents"]

    revs_v2 = http.get(f"/api/quotes/{created['id']}/revisions", headers=h_admin).json()
    assert [r["revision_number"] for r in revs_v2] == [1, 2]
    assert revs_v2[0]["total_final_cents"] == created["total_final_cents"]
    assert revs_v2[1]["total_final_cents"] == v2_json["total_final_cents"]

    # Aprova via portal público
    approve = http.post(
        f"/api/public/quotes/{created['public_token']}/approve",
        json={"approved_by_name": "Cliente Aprovador", "approved_by_document": "12345678900"},
    )
    assert approve.status_code == 200

    # Tentar criar v3 após aprovação retorna 409 Conflict
    blocked_v3 = http.post(
        f"/api/quotes/{created['id']}/revisions",
        headers=h_admin,
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Box Pós Aprovação",
                    "width_mm": 1700,
                    "height_mm": 2150,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
            "change_reason": "Tentativa após aprovado",
        },
    )
    assert blocked_v3.status_code == 409


def test_pix_brcode_crc16_qrcode_svg_and_public_portal_integrity(multi_client) -> None:
    # Vetor padrão CRC-16/CCITT-FALSE
    assert crc16_ccitt_false(b"123456789") == "29B1"

    brcode = build_pix_brcode(
        pix_key="27419830000154",
        merchant_name="Atelier Metais & Vidros São Paulo",
        merchant_city="São Paulo",
        amount_cents=145090,
        txid="ORC-2026-0002",
    )
    assert "54071450.90" in brcode
    assert "br.gov.bcb.pix" in brcode
    assert verify_pix_brcode_crc(brcode) is True

    svg = generate_qr_svg(brcode)
    assert svg.startswith("<svg ")
    assert 'shape-rendering="crispEdges"' in svg
    assert "<rect " in svg
    assert "<path " in svg

    http, _ = multi_client
    h_admin = _auth_headers(http, role="ADMIN", tenant_slug="atelier-metais")
    quotes = http.get("/api/quotes", headers=h_admin).json()["quotes"]
    q2 = next(q for q in quotes if q["quote_number"].endswith("0002"))

    public_resp = http.get(f"/api/public/quotes/{q2['public_token']}")
    assert public_resp.status_code == 200
    pub = public_resp.json()
    assert pub["revision_number"] == 2
    assert pub["down_payment_bps"] == 5000
    assert pub["down_payment_cents"] == (pub["total_final_cents"] * 5000 + 5000) // 10000
    assert pub["pix_key"] == "27419830000154"
    assert pub["pix_brcode"] is not None
    assert verify_pix_brcode_crc(pub["pix_brcode"]) is True
    assert pub["pix_qr_svg"] is not None
    assert pub["pix_qr_svg"].startswith("<svg ")

    forbidden = ("cost", "margin", "bom", "tax", "commission", "profit")
    for key in _collect_all_keys(pub):
        assert not any(frag in key for frag in forbidden), f"Vazamento no portal público: {key}"


def test_legacy_v01_sqlite_schema_auto_recreation(tmp_path: Path) -> None:
    legacy_db = tmp_path / "legacy_v01.db"
    eng = build_engine(f"sqlite:///{legacy_db}")
    with eng.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE material (id INTEGER PRIMARY KEY, code VARCHAR(40) UNIQUE, name VARCHAR(160))"
            )
        )
        conn.execute(
            text(
                "INSERT INTO material (id, code, name) VALUES (1, 'MDF-BR-18', 'Legacy')"
            )
        )

    create_db_and_tables(eng)
    with Session(eng) as session:
        res = main_module.seed_database(session)
        assert res["seeded"] is True
        assert res["materials_count"] == 12
        assert res["templates_count"] == 3
        assert res["quotes_count"] == 3
    eng.dispose()


def test_register_workspace_creates_isolated_tenant_and_catalog(multi_client) -> None:
    http, _ = multi_client

    reg = http.post(
        "/api/auth/register",
        json={
            "company_name": "Indústria Nova Era Ltda",
            "cnpj": "41.888.999/0001-12",
            "phone_whatsapp": "5511977776666",
            "niche": "VIDRACARIA",
            "full_name": "Mariana Costa",
            "email": "mariana@novaera.com.br",
            "password": "senhaForte123",
        },
    )
    assert reg.status_code == 201
    body = reg.json()
    assert body["user"]["role"] == "ADMIN"
    assert body["user"]["email"] == "mariana@novaera.com.br"
    assert body["tenant"]["slug"] == "industria-nova-era-ltda"
    assert body["access_token"]

    headers = {"Authorization": f"Bearer {body['access_token']}"}
    cfg = http.get("/api/config", headers=headers)
    assert cfg.status_code == 200
    assert cfg.json()["company_name"] == "Indústria Nova Era Ltda"

    templates = http.get("/api/templates", headers=headers)
    assert templates.status_code == 200
    assert len(templates.json()) == 1
    assert templates.json()[0]["niche"] == "VIDRACARIA"

    # E-mail duplicado retorna 409
    dup = http.post(
        "/api/auth/register",
        json={
            "company_name": "Outra Empresa",
            "niche": "MARCENARIA",
            "full_name": "Outro",
            "email": "mariana@novaera.com.br",
            "password": "senhaForte123",
        },
    )
    assert dup.status_code == 409


def test_demo_routes_blocked_in_production(
    multi_client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http, _ = multi_client
    headers = _auth_headers(http, role="ADMIN", tenant_slug="atelier-metais")

    from app.config import settings as app_settings

    monkeypatch.setattr(app_settings, "ENV", "production")

    demo_resp = http.post(
        "/api/auth/demo-login",
        json={"role": "ADMIN", "tenant_slug": "atelier-metais"},
    )
    assert demo_resp.status_code == 403

    seed_resp = http.post("/api/demo/seed", headers=headers)
    assert seed_resp.status_code == 403


def test_saas_billing_checkout_mercadopago_paywall_402_and_webhook(
    multi_client,
) -> None:
    import hashlib
    import hmac
    import json
    from app.config import settings as app_settings

    http, _ = multi_client

    # 1. Novo workspace criado via /api/auth/register inicia no plano FREE com 1 proposta starter
    reg = http.post(
        "/api/auth/register",
        json={
            "company_name": "Vidraçaria Alpha Ltda",
            "niche": "VIDRACARIA",
            "full_name": "Lucas Martins",
            "email": "lucas@vidracariaalpha.com.br",
            "password": "SenhaForte123",
        },
    )
    assert reg.status_code == 201
    reg_body = reg.json()
    assert reg_body["tenant"]["plan_tier"] == "FREE"
    assert reg_body["tenant"]["subscription_status"] == "TRIAL_FREE"
    tenant_id = reg_body["tenant"]["id"]
    headers = {"Authorization": f"Bearer {reg_body['access_token']}"}

    quotes = http.get("/api/quotes", headers=headers).json()["quotes"]
    assert len(quotes) >= 1
    qid = quotes[0]["id"]

    # 2. Tenant FREE é barrado com HTTP 402 ao tentar exportar PDF Comercial ou Ordem de Produção
    blocked_prop = http.get(f"/api/quotes/{qid}/pdf/proposal", headers=headers)
    blocked_bom = http.get(f"/api/quotes/{qid}/pdf/bom", headers=headers)
    assert blocked_prop.status_code == 402
    assert blocked_bom.status_code == 402
    assert blocked_prop.json()["detail"]["code"] == "PAYWALL_FREE_TIER_LIMIT"
    assert blocked_prop.json()["detail"]["checkout_url"].startswith(
        "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id="
    )

    # 3. POST /api/billing/checkout retorna Checkout Pro Mercado Pago + Pix EMVCo + QR SVG
    checkout_resp = http.post("/api/billing/checkout", headers=headers)
    assert checkout_resp.status_code == 200
    chk = checkout_resp.json()
    assert chk["provider"] == "MERCADOPAGO"
    assert chk["mercadopago_preference_id"].startswith("MP-OE-")
    assert chk["checkout_url"].startswith(
        "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id="
    )
    assert chk["upgrade_price_cents"] == app_settings.PRO_PLAN_PRICE_CENTS
    assert verify_pix_brcode_crc(chk["pix_brcode"]) is True
    assert chk["pix_qr_svg"].startswith("<svg ")

    # 4. Webhook Mercado Pago com HMAC inválido retorna 401
    bad_wh = http.post(
        "/api/billing/webhooks/mercadopago",
        content=b"{}",
        headers={"X-Webhook-Signature": "assinatura-invalida"},
    )
    assert bad_wh.status_code == 401

    # 5. Webhook Mercado Pago válido libera plano PRO e desbloqueia PDFs (HTTP 200)
    mp_payload = json.dumps(
        {
            "id": "mp_evt_oe_001",
            "status": "approved",
            "external_reference": str(tenant_id),
            "amount_cents": app_settings.PRO_PLAN_PRICE_CENTS,
        }
    ).encode("utf-8")
    secret = (
        (app_settings.MERCADOPAGO_WEBHOOK_SECRET or "").strip()
        or app_settings.WEBHOOK_SECRET
    ).encode("utf-8")
    sig = hmac.new(secret, mp_payload, hashlib.sha256).hexdigest()

    ok_wh = http.post(
        "/api/billing/webhooks/mercadopago",
        content=mp_payload,
        headers={
            "Content-Type": "application/json",
            "X-Webhook-Signature": sig,
        },
    )
    assert ok_wh.status_code == 200
    assert ok_wh.json()["plan_tier"] == "PRO"
    assert ok_wh.json()["provider"] == "MERCADOPAGO"

    ok_prop = http.get(f"/api/quotes/{qid}/pdf/proposal", headers=headers)
    ok_bom = http.get(f"/api/quotes/{qid}/pdf/bom", headers=headers)
    assert ok_prop.status_code == 200
    assert ok_bom.status_code == 200
    assert ok_prop.content.startswith(b"%PDF-")
    assert ok_bom.content.startswith(b"%PDF-")
