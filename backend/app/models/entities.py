"""Entidades SQLModel multi-tenant do domínio OrcaExato."""

from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from sqlalchemy import BigInteger, Text, UniqueConstraint
from sqlmodel import Field, Relationship, SQLModel


def utc_now() -> datetime:
    """Retorna timestamp UTC com timezone para colunas datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    """Normaliza datetimes naive (SQLite) ou aware para UTC comparável."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class Tenant(SQLModel, table=True):
    """Organização / empresa isolada na arquitetura multi-tenant."""

    __tablename__ = "tenant"

    id: Optional[int] = Field(default=None, primary_key=True)
    slug: str = Field(index=True, unique=True, max_length=64)
    name: str = Field(max_length=160)
    active: bool = Field(default=True)
    plan_tier: str = Field(default="PRO", max_length=20)
    subscription_status: str = Field(default="ACTIVE_PRO", max_length=32)
    billing_provider: Optional[str] = Field(default=None, max_length=32)
    external_payment_ref: Optional[str] = Field(default=None, max_length=120)
    unlocked_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utc_now)


class PaymentWebhookEvent(SQLModel, table=True):
    """Registro auditável e idempotente de webhooks de pagamento (Mercado Pago / Pix)."""

    __tablename__ = "payment_webhook_event"

    id: Optional[int] = Field(default=None, primary_key=True)
    event_id: str = Field(index=True, unique=True, max_length=120)
    provider: str = Field(max_length=32)
    tenant_id: int = Field(foreign_key="tenant.id", index=True)
    amount_cents: int = Field(sa_type=BigInteger)
    status: str = Field(default="PAID", max_length=32)
    payload_json: str = Field(default="{}", sa_type=Text)
    processed_at: datetime = Field(default_factory=utc_now)


class User(SQLModel, table=True):
    """Usuário autenticado com papel RBAC vinculado a um tenant."""

    __tablename__ = "app_user"

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(foreign_key="tenant.id", index=True)
    email: str = Field(index=True, unique=True, max_length=160)
    full_name: str = Field(max_length=160)
    password_hash: str = Field(max_length=255)
    role: str = Field(max_length=20)  # ADMIN, VENDEDOR, OFICINA
    active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now)


class CompanyConfig(SQLModel, table=True):
    """Parâmetros financeiros, cadastrais e Pix da empresa por tenant."""

    __tablename__ = "company_config"

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(default=1, foreign_key="tenant.id", index=True, unique=True)
    company_name: str = Field(max_length=160)
    cnpj: str = Field(max_length=24)
    phone_whatsapp: str = Field(max_length=32)
    tax_bps: int = Field(default=600)
    commission_bps: int = Field(default=500)
    target_margin_bps: int = Field(default=2500)
    min_margin_bps: int = Field(default=1500)
    quote_validity_days: int = Field(default=7)
    pix_key: str = Field(default="", max_length=120)
    pix_merchant_name: str = Field(default="", max_length=60)
    pix_merchant_city: str = Field(default="SAO PAULO", max_length=40)
    down_payment_bps: int = Field(default=5000)


class Material(SQLModel, table=True):
    """Catálogo de insumos de matéria-prima, chapas, ferragens e mão de obra."""

    __tablename__ = "material"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_material_tenant_code"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(default=1, foreign_key="tenant.id", index=True)
    code: str = Field(index=True, max_length=40)
    name: str = Field(max_length=160)
    category: str = Field(max_length=32)  # CHAPA, VIDRO, PERFIL, FERRAGEM, MAO_DE_OBRA
    unit_type: str = Field(max_length=16)  # M2, ML, UN, HOUR
    unit_cost_cents: int = Field(sa_type=BigInteger)
    sheet_width_mm: Optional[int] = Field(default=None)
    sheet_height_mm: Optional[int] = Field(default=None)
    active: bool = Field(default=True)
    updated_at: datetime = Field(default_factory=utc_now)


class ProductTemplate(SQLModel, table=True):
    """Template paramétrico de produto sob medida."""

    __tablename__ = "product_template"

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(default=1, foreign_key="tenant.id", index=True)
    name: str = Field(max_length=160)
    niche: str = Field(max_length=32)  # VIDRACARIA, MARCENARIA, SERRALHERIA, GERAL
    description: str = Field(max_length=500)
    allow_depth: bool = Field(default=False)
    min_width_mm: int = Field(default=200)
    max_width_mm: int = Field(default=6000)
    min_height_mm: int = Field(default=200)
    max_height_mm: int = Field(default=4000)

    bom_rules: list["BomRule"] = Relationship(back_populates="template")


class BomRule(SQLModel, table=True):
    """Regra de consumo de insumo por fórmula AST dentro de um template."""

    __tablename__ = "bom_rule"

    id: Optional[int] = Field(default=None, primary_key=True)
    template_id: int = Field(foreign_key="product_template.id", index=True)
    material_id: int = Field(foreign_key="material.id", index=True)
    quantity_formula: str = Field(max_length=300)
    waste_bps: int = Field(default=0)
    round_up_unit: bool = Field(default=False)

    template: Optional[ProductTemplate] = Relationship(back_populates="bom_rules")
    material: Optional[Material] = Relationship()


class Quote(SQLModel, table=True):
    """Orçamento / Proposta comercial com trava de margem e controle de revisões."""

    __tablename__ = "quote"
    __table_args__ = (
        UniqueConstraint("tenant_id", "quote_number", name="uq_quote_tenant_number"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(default=1, foreign_key="tenant.id", index=True)
    quote_number: str = Field(index=True, max_length=32)
    revision_number: int = Field(default=1)
    public_token: str = Field(
        default_factory=lambda: str(uuid4()),
        index=True,
        unique=True,
        max_length=64,
    )
    customer_name: str = Field(max_length=160)
    customer_phone: str = Field(max_length=32)
    customer_document: Optional[str] = Field(default=None, max_length=32)
    status: str = Field(default="DRAFT", max_length=20)  # DRAFT, SENT, APPROVED, REJECTED
    subtotal_suggested_cents: int = Field(sa_type=BigInteger)
    discount_cents: int = Field(default=0, sa_type=BigInteger)
    total_final_cents: int = Field(sa_type=BigInteger)
    total_direct_cost_cents: int = Field(sa_type=BigInteger)
    effective_margin_bps: int
    notes: str = Field(default="", max_length=2000)
    valid_until: datetime
    approved_at: Optional[datetime] = Field(default=None)
    approved_by_name: Optional[str] = Field(default=None, max_length=160)
    approved_by_doc: Optional[str] = Field(default=None, max_length=32)
    created_at: datetime = Field(default_factory=utc_now)

    items: list["QuoteItem"] = Relationship(back_populates="quote")


class QuoteItem(SQLModel, table=True):
    """Item configurado dentro de um orçamento."""

    __tablename__ = "quote_item"

    id: Optional[int] = Field(default=None, primary_key=True)
    quote_id: int = Field(foreign_key="quote.id", index=True)
    template_id: int = Field(foreign_key="product_template.id", index=True)
    item_label: str = Field(max_length=160)
    width_mm: int
    height_mm: int
    depth_mm: int = Field(default=0)
    quantity: int = Field(default=1)
    unit_direct_cost_cents: int = Field(sa_type=BigInteger)
    unit_suggested_price_cents: int = Field(sa_type=BigInteger)
    line_total_suggested_cents: int = Field(sa_type=BigInteger)

    quote: Optional[Quote] = Relationship(back_populates="items")
    template: Optional[ProductTemplate] = Relationship()
    costs: list["QuoteItemCost"] = Relationship(back_populates="quote_item")


class QuoteItemCost(SQLModel, table=True):
    """Snapshot congelado dos insumos calculados no momento da criação/revisão."""

    __tablename__ = "quote_item_cost"

    id: Optional[int] = Field(default=None, primary_key=True)
    quote_item_id: int = Field(foreign_key="quote_item.id", index=True)
    material_code: str = Field(max_length=40)
    material_name: str = Field(max_length=160)
    unit_type: str = Field(max_length=16)
    net_qty_milli: int = Field(sa_type=BigInteger)
    gross_qty_milli: int = Field(sa_type=BigInteger)
    unit_cost_snapshot_cents: int = Field(sa_type=BigInteger)
    total_cost_cents: int = Field(sa_type=BigInteger)

    quote_item: Optional[QuoteItem] = Relationship(back_populates="costs")


class QuoteRevision(SQLModel, table=True):
    """Histórico imutável de revisões (v1, v2, ...) de um orçamento."""

    __tablename__ = "quote_revision"
    __table_args__ = (
        UniqueConstraint("quote_id", "revision_number", name="uq_quote_revision_num"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(default=1, foreign_key="tenant.id", index=True)
    quote_id: int = Field(foreign_key="quote.id", index=True)
    revision_number: int
    status_at_revision: str = Field(max_length=20)
    subtotal_suggested_cents: int = Field(sa_type=BigInteger)
    discount_cents: int = Field(default=0, sa_type=BigInteger)
    total_final_cents: int = Field(sa_type=BigInteger)
    total_direct_cost_cents: int = Field(sa_type=BigInteger)
    effective_margin_bps: int
    notes: str = Field(default="", max_length=2000)
    change_reason: str = Field(default="", max_length=300)
    items_snapshot_json: str = Field(sa_type=Text)
    created_by_name: str = Field(default="Sistema", max_length=160)
    created_at: datetime = Field(default_factory=utc_now)
