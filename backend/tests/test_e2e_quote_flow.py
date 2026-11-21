"""Testes ponta a ponta (E2E) da API REST, Margin Guard, Snapshot BOM, Segurança Pública e PDFs."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
import pytest
from sqlmodel import Session, select

import app.db as db_module
import app.main as main_module
from app.db import build_engine, get_session
from app.models.entities import Quote, utc_now


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_orcaexato.db"
    test_engine = build_engine(f"sqlite:///{db_file}")

    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(main_module, "engine", test_engine)

    def _override_get_session():
        with Session(test_engine) as session:
            yield session

    main_module.app.dependency_overrides[get_session] = _override_get_session
    try:
        with TestClient(main_module.app) as test_client:
            login_resp = test_client.post(
                "/api/auth/demo-login",
                json={"role": "ADMIN", "tenant_slug": "atelier-metais"},
            )
            assert login_resp.status_code == 200
            token = login_resp.json()["access_token"]
            test_client.headers.update({"Authorization": f"Bearer {token}"})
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


def test_health_and_idempotent_seed(client) -> None:
    http, _ = client
    resp = http.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}

    materials = http.get("/api/materials").json()
    templates = http.get("/api/templates").json()
    quotes_data = http.get("/api/quotes").json()
    assert len(materials) == 12
    assert len(templates) == 3
    assert len(quotes_data["quotes"]) == 3

    seed_again = http.post("/api/demo/seed")
    assert seed_again.status_code == 200
    body = seed_again.json()
    assert body["seeded"] is False
    assert body["materials_count"] == 12
    assert body["templates_count"] == 3
    assert body["quotes_count"] == 3


def test_formula_validation_and_template_creation(client) -> None:
    http, _ = client

    valid = http.post(
        "/api/templates/validate-formula",
        json={
            "quantity_formula": "(largura_mm * altura_mm) / 1000000",
            "largura_mm": 1200,
            "altura_mm": 2000,
            "profundidade_mm": 0,
            "quantidade": 1,
            "waste_bps": 1000,
            "round_up_unit": False,
            "unit_type": "M2",
        },
    )
    assert valid.status_code == 200
    assert valid.json()["valid"] is True
    assert valid.json()["net_qty_milli"] == 2400
    assert valid.json()["gross_qty_milli"] == 2640

    unsafe = http.post(
        "/api/templates/validate-formula",
        json={
            "quantity_formula": "__import__('os').system('ls')",
            "largura_mm": 1200,
            "altura_mm": 2000,
        },
    )
    assert unsafe.status_code == 200
    assert unsafe.json()["valid"] is False
    assert unsafe.json()["error"]

    materials = http.get("/api/materials").json()
    first_mat_id = materials[0]["id"]
    created = http.post(
        "/api/templates",
        json={
            "name": "Espelho Bisotado Sob Medida",
            "niche": "VIDRACARIA",
            "description": "Espelho 4mm lapidado.",
            "allow_depth": False,
            "min_width_mm": 300,
            "max_width_mm": 3000,
            "min_height_mm": 300,
            "max_height_mm": 2400,
            "bom_rules": [
                {
                    "material_id": first_mat_id,
                    "quantity_formula": "(largura_mm * altura_mm) / 1000000",
                    "waste_bps": 500,
                    "round_up_unit": False,
                }
            ],
        },
    )
    assert created.status_code == 201
    assert created.json()["name"] == "Espelho Bisotado Sob Medida"


def test_e2e_quote_simulate_margin_guard_snapshot_public_approve_and_pdfs(client) -> None:
    http, test_engine = client
    templates = http.get("/api/templates").json()
    box_tpl = next(t for t in templates if "Box Vidro" in t["name"])

    # 1. Simulação sem desconto
    sim_resp = http.post(
        "/api/quotes/simulate",
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Suíte Hóspedes - Box",
                    "width_mm": 1350,
                    "height_mm": 2050,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": 0,
        },
    )
    assert sim_resp.status_code == 200
    sim = sim_resp.json()
    assert sim["is_margin_allowed"] is True
    max_discount = sim["max_discount_cents"]
    assert max_discount > 0

    # 2. Simulação acima do teto indica bloqueio
    sim_over = http.post(
        "/api/quotes/simulate",
        json={
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Suíte Hóspedes - Box",
                    "width_mm": 1350,
                    "height_mm": 2050,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": max_discount + 1,
        },
    )
    assert sim_over.status_code == 200
    assert sim_over.json()["is_margin_allowed"] is False

    # 3. Bloqueio HTTP 422 ao tentar salvar desconto que viola min_margin_bps
    blocked_create = http.post(
        "/api/quotes",
        json={
            "customer_name": "Cliente Teste Desconto",
            "customer_phone": "(11) 99999-0000",
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Suíte Hóspedes - Box",
                    "width_mm": 1350,
                    "height_mm": 2050,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": max_discount + 1,
            "status": "SENT",
        },
    )
    assert blocked_create.status_code == 422
    detail = blocked_create.json()["detail"]
    assert detail["max_discount_cents"] == max_discount
    assert detail["requested_discount_cents"] == max_discount + 1

    # 4. Criação válida exatamente no limite permitido
    created_resp = http.post(
        "/api/quotes",
        json={
            "customer_name": "Fernanda Costa Arquitetura",
            "customer_phone": "(11) 98888-1234",
            "customer_document": "123.456.789-00",
            "items": [
                {
                    "template_id": box_tpl["id"],
                    "item_label": "Suíte Hóspedes - Box",
                    "width_mm": 1350,
                    "height_mm": 2050,
                    "depth_mm": 0,
                    "quantity": 1,
                }
            ],
            "discount_cents": max_discount,
            "notes": "Entrega em 10 dias úteis.",
            "status": "SENT",
        },
    )
    assert created_resp.status_code == 201
    quote_detail = created_resp.json()
    quote_id = quote_detail["id"]
    public_token = quote_detail["public_token"]
    frozen_direct_cost = quote_detail["total_direct_cost_cents"]

    # 5. Reajuste de preço de material NÃO altera snapshot congelado do orçamento criado
    materials = http.get("/api/materials").json()
    vidro = next(m for m in materials if m["code"] == "VID-TEMP-08")
    patch_resp = http.patch(
        f"/api/materials/{vidro['id']}",
        json={"unit_cost_cents": vidro["unit_cost_cents"] + 10000},
    )
    assert patch_resp.status_code == 200

    reloaded_detail = http.get(f"/api/quotes/{quote_id}").json()
    assert reloaded_detail["total_direct_cost_cents"] == frozen_direct_cost

    # 6. Segurança/privacidade na rota pública: ZERO chaves cost/margin/bom/tax/commission/profit
    public_resp = http.get(f"/api/public/quotes/{public_token}")
    assert public_resp.status_code == 200
    public_json = public_resp.json()
    all_keys = _collect_all_keys(public_json)
    forbidden_fragments = ("cost", "margin", "bom", "tax", "commission", "profit")
    for key in all_keys:
        assert not any(frag in key for frag in forbidden_fragments), (
            f"Chave sensível vazou na rota pública: {key}"
        )

    # 7. Aprovação pública pelo cliente
    approve_resp = http.post(
        f"/api/public/quotes/{public_token}/approve",
        json={
            "approved_by_name": "Fernanda Costa",
            "approved_by_document": "123.456.789-00",
        },
    )
    assert approve_resp.status_code == 200
    approved_json = approve_resp.json()
    assert approved_json["status"] == "APPROVED"
    assert approved_json["approved_by_name"] == "Fernanda Costa"
    assert approved_json["approved_at"] is not None

    # Segunda aprovação duplicada deve ser bloqueada (409)
    dup_approve = http.post(
        f"/api/public/quotes/{public_token}/approve",
        json={
            "approved_by_name": "Outra Pessoa",
            "approved_by_document": "000.000.000-00",
        },
    )
    assert dup_approve.status_code == 409

    # 8. Bloqueio de aprovação para orçamento vencido
    quotes_list = http.get("/api/quotes").json()["quotes"]
    draft_quote = next(q for q in quotes_list if q["status"] == "DRAFT")
    with Session(test_engine) as s:
        q_db = s.exec(select(Quote).where(Quote.id == draft_quote["id"])).one()
        q_db.valid_until = utc_now() - timedelta(days=1)
        s.commit()

    expired_resp = http.post(
        f"/api/public/quotes/{draft_quote['public_token']}/approve",
        json={
            "approved_by_name": "Cliente Atrasado",
            "approved_by_document": "111.222.333-44",
        },
    )
    assert expired_resp.status_code == 422

    # 9. Download dos 2 PDFs válidos (%PDF-)
    proposal_pdf = http.get(f"/api/quotes/{quote_id}/pdf/proposal")
    assert proposal_pdf.status_code == 200
    assert proposal_pdf.headers["content-type"].startswith("application/pdf")
    assert proposal_pdf.content.startswith(b"%PDF-")
    assert len(proposal_pdf.content) > 1000
    # Garante que código interno de insumo ou texto de oficina não aparece no PDF do cliente
    assert b"VID-TEMP-08" not in proposal_pdf.content
    assert b"ORDEM DE PRODU" not in proposal_pdf.content

    bom_pdf = http.get(f"/api/quotes/{quote_id}/pdf/bom")
    assert bom_pdf.status_code == 200
    assert bom_pdf.headers["content-type"].startswith("application/pdf")
    assert bom_pdf.content.startswith(b"%PDF-")
    assert len(bom_pdf.content) > 1000
