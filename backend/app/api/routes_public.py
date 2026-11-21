"""Rotas públicas de visualização, Pix de sinal e aprovação digital (zero vazamento interno)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.models.entities import (
    CompanyConfig,
    ProductTemplate,
    Quote,
    QuoteItem,
    ensure_utc,
    utc_now,
)
from app.modules.pix_engine.brcode import build_pix_brcode
from app.modules.pix_engine.qrcode_svg import generate_qr_svg
from app.schemas.api import (
    PublicApproveRequest,
    PublicCompanyOut,
    PublicQuoteItemOut,
    PublicQuoteOut,
)

router = APIRouter(tags=["public"])


def _build_public_quote_response(session: Session, quote: Quote) -> PublicQuoteOut:
    assert quote.id is not None
    company = session.exec(
        select(CompanyConfig).where(CompanyConfig.tenant_id == quote.tenant_id)
    ).first()
    if company is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Empresa não configurada.",
        )

    items = list(
        session.exec(
            select(QuoteItem)
            .where(QuoteItem.quote_id == quote.id)
            .order_by(QuoteItem.id)
        ).all()
    )
    tpl_ids = {item.template_id for item in items}
    tpl_map: dict[int, str] = {}
    if tpl_ids:
        tpls = list(
            session.exec(
                select(ProductTemplate).where(
                    ProductTemplate.id.in_(tpl_ids),  # type: ignore[attr-defined]
                    ProductTemplate.tenant_id == quote.tenant_id,
                )
            ).all()
        )
        tpl_map = {t.id: t.name for t in tpls if t.id is not None}

    is_expired = quote.status != "APPROVED" and utc_now() > ensure_utc(quote.valid_until)

    down_payment_bps = company.down_payment_bps
    down_payment_cents = (
        (quote.total_final_cents * down_payment_bps + 5000) // 10000
        if quote.total_final_cents > 0 and down_payment_bps > 0
        else 0
    )
    pix_key = company.pix_key.strip()
    pix_merchant_name = (company.pix_merchant_name or company.company_name).strip()
    pix_brcode: str | None = None
    pix_qr_svg: str | None = None
    if pix_key and down_payment_cents > 0:
        pix_brcode = build_pix_brcode(
            pix_key=pix_key,
            merchant_name=pix_merchant_name,
            merchant_city=company.pix_merchant_city,
            amount_cents=down_payment_cents,
            txid=quote.quote_number,
        )
        pix_qr_svg = generate_qr_svg(pix_brcode)

    return PublicQuoteOut(
        quote_number=quote.quote_number,
        revision_number=quote.revision_number,
        public_token=quote.public_token,
        company=PublicCompanyOut(
            company_name=company.company_name,
            cnpj=company.cnpj,
            phone_whatsapp=company.phone_whatsapp,
        ),
        customer_name=quote.customer_name,
        customer_phone=quote.customer_phone,
        customer_document=quote.customer_document,
        status=quote.status,
        subtotal_cents=quote.subtotal_suggested_cents,
        discount_cents=quote.discount_cents,
        total_final_cents=quote.total_final_cents,
        down_payment_bps=down_payment_bps,
        down_payment_cents=down_payment_cents,
        pix_key=pix_key,
        pix_merchant_name=pix_merchant_name,
        pix_brcode=pix_brcode,
        pix_qr_svg=pix_qr_svg,
        notes=quote.notes,
        valid_until=quote.valid_until,
        is_expired=is_expired,
        approved_at=quote.approved_at,
        approved_by_name=quote.approved_by_name,
        approved_by_doc=quote.approved_by_doc,
        created_at=quote.created_at,
        items=[
            PublicQuoteItemOut(
                id=item.id or 0,
                template_name=tpl_map.get(item.template_id, "Produto Sob Medida"),
                item_label=item.item_label,
                width_mm=item.width_mm,
                height_mm=item.height_mm,
                depth_mm=item.depth_mm,
                quantity=item.quantity,
                unit_price_cents=item.unit_suggested_price_cents,
                line_total_cents=item.line_total_suggested_cents,
            )
            for item in items
        ],
    )


@router.get("/api/public/quotes/{public_token}", response_model=PublicQuoteOut)
def get_public_quote(
    public_token: str,
    session: Session = Depends(get_session),
) -> PublicQuoteOut:
    """Retorna apenas os dados comerciais públicos da proposta e Pix via token."""
    quote = session.exec(
        select(Quote).where(Quote.public_token == public_token)
    ).first()
    if quote is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposta não encontrada ou link inválido.",
        )
    return _build_public_quote_response(session, quote)


@router.post(
    "/api/public/quotes/{public_token}/approve",
    response_model=PublicQuoteOut,
)
def approve_public_quote(
    public_token: str,
    payload: PublicApproveRequest,
    session: Session = Depends(get_session),
) -> PublicQuoteOut:
    """Registra aprovação digital do cliente via link público."""
    quote = session.exec(
        select(Quote).where(Quote.public_token == public_token)
    ).first()
    if quote is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposta não encontrada.",
        )
    if quote.status == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Esta proposta já foi aprovada anteriormente.",
        )
    if quote.status == "REJECTED":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Esta proposta foi recusada e não pode ser aprovada.",
        )
    if utc_now() > ensure_utc(quote.valid_until):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O prazo de validade desta proposta expirou.",
        )

    quote.status = "APPROVED"
    quote.approved_at = utc_now()
    quote.approved_by_name = payload.approved_by_name.strip()
    quote.approved_by_doc = payload.approved_by_document.strip()

    session.commit()
    session.refresh(quote)
    return _build_public_quote_response(session, quote)
