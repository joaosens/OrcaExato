"""Rotas SaaS de Checkout Mercado Pago (Checkout Pro + Pix Transparente), Webhooks e Paywall."""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request, status
from sqlmodel import Session, select

from app.config import settings
from app.db import get_session
from app.models.entities import PaymentWebhookEvent, Tenant, User, utc_now
from app.modules.auth.security import get_current_user
from app.modules.pix_engine.brcode import build_pix_brcode
from app.modules.pix_engine.qrcode_svg import generate_qr_svg
from app.schemas.api import BillingCheckoutResponse, DemoConfirmPaymentRequest

router = APIRouter(tags=["billing"])


def verify_webhook_hmac(raw_body: bytes, signature_header: str | None) -> bool:
    if not signature_header:
        return False
    raw_secret = (settings.MERCADOPAGO_WEBHOOK_SECRET or "").strip() or settings.WEBHOOK_SECRET
    key = raw_secret.encode("utf-8")
    header_clean = signature_header.strip()

    if "v1=" in header_clean:
        ts_val = ""
        v1_vals: list[str] = []
        for part in header_clean.split(","):
            part = part.strip()
            if part.startswith("t="):
                ts_val = part[2:]
            elif part.startswith("v1="):
                v1_vals.append(part[3:])
        signed_payload = f"{ts_val}.".encode("utf-8") + raw_body if ts_val else raw_body
        expected_v1 = hmac.new(key, signed_payload, hashlib.sha256).hexdigest()
        expected_raw = hmac.new(key, raw_body, hashlib.sha256).hexdigest()
        return any(
            hmac.compare_digest(candidate, expected_v1)
            or hmac.compare_digest(candidate, expected_raw)
            for candidate in v1_vals
        )

    clean_hex = header_clean.removeprefix("sha256=")
    expected_hex = hmac.new(key, raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(clean_hex, expected_hex)


def build_tenant_checkout_payload(tenant: Tenant) -> BillingCheckoutResponse:
    assert tenant.id is not None
    clean_slug = "".join(ch for ch in tenant.slug.upper() if ch.isalnum())[:12] or "WORKSPACE"
    txid = f"OE{tenant.id:04d}{clean_slug}"[:18]
    pref_id = f"MP-OE-{tenant.id}-{settings.PRO_PLAN_PRICE_CENTS}"
    checkout_url = f"https://www.mercadopago.com.br/checkout/v1/redirect?pref_id={pref_id}"

    pix_brcode = build_pix_brcode(
        pix_key=settings.SAAS_PIX_KEY.strip(),
        merchant_name=settings.SAAS_PIX_MERCHANT_NAME.strip(),
        merchant_city=settings.DEFAULT_PIX_MERCHANT_CITY.strip(),
        amount_cents=settings.PRO_PLAN_PRICE_CENTS,
        txid=txid,
    )
    pix_qr_svg = generate_qr_svg(pix_brcode)

    return BillingCheckoutResponse(
        tenant_id=tenant.id,
        tenant_slug=tenant.slug,
        plan_tier=tenant.plan_tier,
        subscription_status=tenant.subscription_status,
        upgrade_price_cents=settings.PRO_PLAN_PRICE_CENTS,
        provider="MERCADOPAGO",
        mercadopago_preference_id=pref_id,
        checkout_url=checkout_url,
        txid=txid,
        pix_key=settings.SAAS_PIX_KEY,
        pix_merchant_name=settings.SAAS_PIX_MERCHANT_NAME,
        pix_brcode=pix_brcode,
        pix_qr_svg=pix_qr_svg,
        pix_expiration_minutes=30,
    )


def ensure_pro_plan_for_tenant(session: Session, tenant_id: int) -> Tenant:
    tenant = session.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace não encontrado.",
        )
    if tenant.plan_tier != "PRO":
        checkout = build_tenant_checkout_payload(tenant)
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": "PAYWALL_FREE_TIER_LIMIT",
                "message": (
                    "Exportação oficial de Proposta Comercial PDF e Ordem de Produção (BOM) "
                    "disponível no plano PRO. Conclua a assinatura via Mercado Pago (Pix Transparente ou Checkout Pro)."
                ),
                "tenant_id": checkout.tenant_id,
                "tenant_slug": checkout.tenant_slug,
                "plan_tier": checkout.plan_tier,
                "upgrade_price_cents": checkout.upgrade_price_cents,
                "provider": checkout.provider,
                "mercadopago_preference_id": checkout.mercadopago_preference_id,
                "checkout_url": checkout.checkout_url,
                "txid": checkout.txid,
                "pix_key": checkout.pix_key,
                "pix_brcode": checkout.pix_brcode,
                "pix_qr_svg": checkout.pix_qr_svg,
            },
        )
    return tenant


def _apply_pro_upgrade(
    session: Session,
    *,
    event_id: str,
    provider: str,
    tenant_id: int,
    amount_cents: int,
    external_ref: str,
    raw_payload: str,
) -> dict:
    tenant = session.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tenant {tenant_id} não encontrado.",
        )

    existing_evt = session.exec(
        select(PaymentWebhookEvent).where(PaymentWebhookEvent.event_id == event_id)
    ).first()
    if existing_evt is None:
        session.add(
            PaymentWebhookEvent(
                event_id=event_id,
                provider=provider,
                tenant_id=tenant_id,
                amount_cents=amount_cents,
                status="PAID",
                payload_json=raw_payload,
            )
        )

    tenant.plan_tier = "PRO"
    tenant.subscription_status = "ACTIVE_PRO"
    tenant.billing_provider = provider
    tenant.external_payment_ref = external_ref
    tenant.unlocked_at = utc_now()
    session.add(tenant)
    session.commit()
    session.refresh(tenant)

    return {
        "status": "upgraded",
        "tenant_id": tenant.id,
        "tenant_slug": tenant.slug,
        "plan_tier": tenant.plan_tier,
        "subscription_status": tenant.subscription_status,
        "provider": provider,
        "event_id": event_id,
    }


@router.post("/api/billing/checkout", response_model=BillingCheckoutResponse)
def create_billing_checkout(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> BillingCheckoutResponse:
    """Gera Checkout Pro Mercado Pago + Pix Transparente EMVCo para o workspace atual."""
    tenant = session.get(Tenant, current_user.tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Workspace não encontrado.")
    return build_tenant_checkout_payload(tenant)


@router.get("/api/billing/status", response_model=BillingCheckoutResponse)
def get_billing_status(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> BillingCheckoutResponse:
    tenant = session.get(Tenant, current_user.tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Workspace não encontrado.")
    return build_tenant_checkout_payload(tenant)


@router.post("/api/billing/webhooks/mercadopago")
async def mercadopago_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None),
    x_signature: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict:
    raw_body = await request.body()
    sig_header = x_webhook_signature or x_signature
    if not verify_webhook_hmac(raw_body, sig_header):
        raise HTTPException(status_code=401, detail="Assinatura HMAC Mercado Pago inválida.")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Payload JSON Mercado Pago inválido.") from exc

    status_str = str(payload.get("status") or payload.get("action") or "approved").upper()
    if status_str not in ("APPROVED", "PAID", "PAYMENT.UPDATED", "PAYMENT.CREATED"):
        return {"status": "ignored", "reason": status_str}

    data_obj = payload.get("data", {}) if isinstance(payload.get("data"), dict) else {}
    raw_tenant_ref = (
        payload.get("tenant_id")
        or payload.get("external_reference")
        or data_obj.get("external_reference")
        or ""
    )
    try:
        tenant_id = int(raw_tenant_ref)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="tenant_id/external_reference inválido.") from exc

    event_id = str(payload.get("id") or data_obj.get("id") or uuid.uuid4().hex)
    amount_cents = int(payload.get("amount_cents") or settings.PRO_PLAN_PRICE_CENTS)

    return _apply_pro_upgrade(
        session,
        event_id=event_id,
        provider="MERCADOPAGO",
        tenant_id=tenant_id,
        amount_cents=amount_cents,
        external_ref=event_id,
        raw_payload=raw_body.decode("utf-8", errors="replace"),
    )


@router.post("/api/billing/webhooks/pix")
async def pix_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> dict:
    raw_body = await request.body()
    if not verify_webhook_hmac(raw_body, x_webhook_signature):
        raise HTTPException(status_code=401, detail="Assinatura HMAC Pix inválida.")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Payload JSON Pix inválido.") from exc

    status_str = str(payload.get("status", "PAID")).upper()
    if status_str not in ("PAID", "CONCLUIDA", "SETTLED"):
        return {"status": "ignored", "reason": status_str}

    try:
        tenant_id = int(payload.get("tenant_id") or 0)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="tenant_id inválido.") from exc

    event_id = str(payload.get("event_id") or payload.get("txid") or uuid.uuid4().hex)
    amount_cents = int(payload.get("amount_cents") or settings.PRO_PLAN_PRICE_CENTS)
    txid = str(payload.get("txid") or event_id)

    return _apply_pro_upgrade(
        session,
        event_id=event_id,
        provider="PIX",
        tenant_id=tenant_id,
        amount_cents=amount_cents,
        external_ref=txid,
        raw_payload=raw_body.decode("utf-8", errors="replace"),
    )


@router.post("/api/billing/demo-confirm-payment")
def demo_confirm_payment(
    payload: DemoConfirmPaymentRequest = Body(default_factory=DemoConfirmPaymentRequest),
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> dict:
    """Confirma pagamento de avaliação e ativa o plano PRO no workspace atual."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Confirmação demo desabilitada em produção.",
        )
    event_id = f"demo_{payload.provider.lower()}_{current_user.tenant_id}_{uuid.uuid4().hex[:8]}"
    return _apply_pro_upgrade(
        session,
        event_id=event_id,
        provider=payload.provider,
        tenant_id=current_user.tenant_id,
        amount_cents=settings.PRO_PLAN_PRICE_CENTS,
        external_ref=event_id,
        raw_payload=json.dumps({"demo_confirm": True, "provider": payload.provider}),
    )


@router.post("/api/billing/demo-reset-free")
def demo_reset_to_free(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> dict:
    """Alterna o tenant atual para FREE para simular o Paywall HTTP 402 em desenvolvimento."""
    if settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Reset para FREE desabilitado em produção.",
        )
    tenant = session.get(Tenant, current_user.tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Workspace não encontrado.")
    tenant.plan_tier = "FREE"
    tenant.subscription_status = "TRIAL_FREE"
    tenant.billing_provider = None
    tenant.external_payment_ref = None
    tenant.unlocked_at = None
    session.add(tenant)
    session.commit()
    session.refresh(tenant)
    return {
        "tenant_id": tenant.id,
        "plan_tier": tenant.plan_tier,
        "subscription_status": tenant.subscription_status,
    }
