"""Contratos Pydantic v2 estritos multi-tenant e RBAC da API REST OrcaExato."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

UserRole = Literal["ADMIN", "VENDEDOR", "OFICINA"]
MarginHealth = Literal["HEALTHY", "WARNING", "BLOCKED"]
MaterialCategory = Literal["CHAPA", "VIDRO", "PERFIL", "FERRAGEM", "MAO_DE_OBRA"]
UnitType = Literal["M2", "ML", "UN", "HOUR"]
TemplateNiche = Literal["VIDRACARIA", "MARCENARIA", "SERRALHERIA", "GERAL"]
QuoteStatus = Literal["DRAFT", "SENT", "APPROVED", "REJECTED"]


# ---------------------------------------------------------------------------
# Auth & Multi-Tenant
# ---------------------------------------------------------------------------


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    active: bool
    plan_tier: str = "PRO"
    subscription_status: str = "ACTIVE_PRO"
    upgrade_price_cents: int = 29700


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    email: str
    full_name: str
    role: UserRole
    active: bool


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=1, max_length=128)


class DemoLoginRequest(BaseModel):
    role: UserRole = "ADMIN"
    tenant_slug: str = Field(default="atelier-metais", min_length=2, max_length=64)
    reset_to_free: bool = False


class BillingCheckoutResponse(BaseModel):
    tenant_id: int
    tenant_slug: str
    plan_tier: str
    subscription_status: str
    upgrade_price_cents: int
    provider: str = "MERCADOPAGO"
    mercadopago_preference_id: str
    checkout_url: str
    txid: str
    pix_key: str
    pix_merchant_name: str
    pix_brcode: str
    pix_qr_svg: str
    pix_expiration_minutes: int = 30


class DemoConfirmPaymentRequest(BaseModel):
    provider: Literal["PIX", "MERCADOPAGO"] = "PIX"


class RegisterWorkspaceRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    workspace_slug: Optional[str] = Field(default=None, max_length=64)
    cnpj: str = Field(default="00.000.000/0001-00", min_length=4, max_length=24)
    phone_whatsapp: str = Field(default="5511999999999", min_length=6, max_length=32)
    niche: TemplateNiche = "MARCENARIA"
    full_name: str = Field(min_length=2, max_length=160)
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=6, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut
    tenant: TenantOut


class AuthMeResponse(BaseModel):
    user: UserOut
    tenant: TenantOut


# ---------------------------------------------------------------------------
# Company Config & Demo Seed
# ---------------------------------------------------------------------------


class CompanyConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    company_name: str
    cnpj: str
    phone_whatsapp: str
    tax_bps: int
    commission_bps: int
    target_margin_bps: int
    min_margin_bps: int
    quote_validity_days: int
    pix_key: str
    pix_merchant_name: str
    pix_merchant_city: str
    down_payment_bps: int


class CompanyConfigUpdate(BaseModel):
    company_name: str = Field(min_length=2, max_length=160)
    cnpj: str = Field(min_length=4, max_length=24)
    phone_whatsapp: str = Field(min_length=6, max_length=32)
    tax_bps: int = Field(ge=0, le=5000)
    commission_bps: int = Field(ge=0, le=5000)
    target_margin_bps: int = Field(ge=0, le=8000)
    min_margin_bps: int = Field(ge=0, le=8000)
    quote_validity_days: int = Field(ge=1, le=180)
    pix_key: str = Field(default="", max_length=120)
    pix_merchant_name: str = Field(default="", max_length=60)
    pix_merchant_city: str = Field(default="SAO PAULO", max_length=40)
    down_payment_bps: int = Field(default=5000, ge=0, le=10000)


class SeedResponse(BaseModel):
    seeded: bool
    materials_count: int
    templates_count: int
    quotes_count: int


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------


class MaterialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    code: str
    name: str
    category: str
    unit_type: str
    unit_cost_cents: int
    sheet_width_mm: Optional[int] = None
    sheet_height_mm: Optional[int] = None
    active: bool
    updated_at: datetime


class MaterialCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=160)
    category: MaterialCategory
    unit_type: UnitType
    unit_cost_cents: int = Field(ge=0)
    sheet_width_mm: Optional[int] = Field(default=None, ge=100, le=20000)
    sheet_height_mm: Optional[int] = Field(default=None, ge=100, le=20000)
    active: bool = True


class MaterialUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    category: Optional[MaterialCategory] = None
    unit_type: Optional[UnitType] = None
    unit_cost_cents: Optional[int] = Field(default=None, ge=0)
    sheet_width_mm: Optional[int] = Field(default=None, ge=100, le=20000)
    sheet_height_mm: Optional[int] = Field(default=None, ge=100, le=20000)
    active: Optional[bool] = None


# ---------------------------------------------------------------------------
# Product Templates & Formulas
# ---------------------------------------------------------------------------


class BomRuleOut(BaseModel):
    id: int
    material_id: int
    material_code: str
    material_name: str
    unit_type: str
    unit_cost_cents: int
    quantity_formula: str
    waste_bps: int
    round_up_unit: bool


class BomRuleCreate(BaseModel):
    material_id: int = Field(ge=1)
    quantity_formula: str = Field(min_length=1, max_length=300)
    waste_bps: int = Field(ge=0, le=20000)
    round_up_unit: bool = False


class ProductTemplateOut(BaseModel):
    id: int
    tenant_id: int
    name: str
    niche: str
    description: str
    allow_depth: bool
    min_width_mm: int
    max_width_mm: int
    min_height_mm: int
    max_height_mm: int
    bom_rules: list[BomRuleOut]


class SellerProductTemplateOut(BaseModel):
    """Visão do vendedor para templates: ZERO custos ou fórmulas/BOM."""

    id: int
    name: str
    niche: str
    description: str
    allow_depth: bool
    min_width_mm: int
    max_width_mm: int
    min_height_mm: int
    max_height_mm: int
    rules_count: int


class ProductTemplateCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    niche: TemplateNiche
    description: str = Field(min_length=2, max_length=500)
    allow_depth: bool = False
    min_width_mm: int = Field(ge=50, le=20000)
    max_width_mm: int = Field(ge=50, le=20000)
    min_height_mm: int = Field(ge=50, le=20000)
    max_height_mm: int = Field(ge=50, le=20000)
    bom_rules: list[BomRuleCreate] = Field(min_length=1)


class ValidateFormulaRequest(BaseModel):
    quantity_formula: str = Field(
        min_length=1,
        max_length=300,
        validation_alias=AliasChoices("quantity_formula", "formula"),
    )
    largura_mm: int = Field(default=1200, ge=1)
    altura_mm: int = Field(default=2100, ge=1)
    profundidade_mm: int = Field(default=600, ge=0)
    quantidade: int = Field(default=1, ge=1)
    waste_bps: int = Field(default=0, ge=0, le=20000)
    round_up_unit: bool = False
    unit_type: UnitType = "M2"


class ValidateFormulaResponse(BaseModel):
    valid: bool
    net_qty_milli: Optional[int] = None
    gross_qty_milli: Optional[int] = None
    net_qty_formatted: Optional[str] = None
    gross_qty_formatted: Optional[str] = None
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# Quotes & Simulation (ADMIN)
# ---------------------------------------------------------------------------


class QuoteItemCreate(BaseModel):
    template_id: int = Field(ge=1)
    item_label: str = Field(min_length=1, max_length=160)
    width_mm: int = Field(ge=1)
    height_mm: int = Field(ge=1)
    depth_mm: int = Field(default=0, ge=0)
    quantity: int = Field(default=1, ge=1, le=500)


class QuoteSimulateRequest(BaseModel):
    items: list[QuoteItemCreate] = Field(min_length=1)
    discount_cents: int = Field(default=0, ge=0)


class BomLineOut(BaseModel):
    material_code: str
    material_name: str
    unit_type: str
    net_qty_milli: int
    gross_qty_milli: int
    unit_cost_snapshot_cents: int
    total_cost_cents: int


class SimulatedQuoteItemOut(BaseModel):
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_direct_cost_cents: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int
    line_direct_cost_cents: int
    bom_lines: list[BomLineOut]


class QuoteSimulationResponse(BaseModel):
    items: list[SimulatedQuoteItemOut]
    bom_summary: list[BomLineOut]
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    total_direct_cost_cents: int
    tax_bps: int
    commission_bps: int
    target_margin_bps: int
    min_margin_bps: int
    effective_margin_bps: int
    tax_amount_cents: int
    commission_amount_cents: int
    net_profit_cents: int
    max_discount_cents: int
    min_allowed_price_cents: int
    is_margin_allowed: bool
    margin_health: MarginHealth


class QuoteCreateRequest(BaseModel):
    customer_name: str = Field(min_length=2, max_length=160)
    customer_phone: str = Field(min_length=6, max_length=32)
    customer_document: Optional[str] = Field(default=None, max_length=32)
    items: list[QuoteItemCreate] = Field(min_length=1)
    discount_cents: int = Field(default=0, ge=0)
    notes: str = Field(default="", max_length=2000)
    status: Literal["DRAFT", "SENT"] = "SENT"


class QuoteStatusUpdate(BaseModel):
    status: QuoteStatus


class QuoteItemOut(BaseModel):
    id: int
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_direct_cost_cents: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int
    costs: list[BomLineOut]


class QuoteSummaryOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    public_token: str
    customer_name: str
    customer_phone: str
    customer_document: Optional[str]
    status: str
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    total_direct_cost_cents: int
    effective_margin_bps: int
    valid_until: datetime
    approved_at: Optional[datetime]
    created_at: datetime
    items_count: int


class DashboardMetricsOut(BaseModel):
    open_pipeline_cents: int
    approved_total_cents: int
    conversion_rate_bps: int
    average_margin_bps: int
    total_quotes: int


class QuoteListResponse(BaseModel):
    metrics: DashboardMetricsOut
    quotes: list[QuoteSummaryOut]


class QuoteDetailOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    public_token: str
    customer_name: str
    customer_phone: str
    customer_document: Optional[str]
    status: str
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    total_direct_cost_cents: int
    effective_margin_bps: int
    min_margin_bps: int
    max_discount_cents: int
    min_allowed_price_cents: int
    margin_health: MarginHealth
    notes: str
    valid_until: datetime
    approved_at: Optional[datetime]
    approved_by_name: Optional[str]
    approved_by_doc: Optional[str]
    created_at: datetime
    items: list[QuoteItemOut]
    bom_summary: list[BomLineOut]


# ---------------------------------------------------------------------------
# Quotes & Simulation (VENDEDOR - ZERO cost/profit/bom keys)
# ---------------------------------------------------------------------------


class SellerSimulatedQuoteItemOut(BaseModel):
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int


class SellerQuoteSimulateOut(BaseModel):
    items: list[SellerSimulatedQuoteItemOut]
    subtotal_suggested_cents: int
    discount_cents: int
    max_discount_cents: int
    min_allowed_price_cents: int
    total_final_cents: int
    is_margin_allowed: bool
    margin_health: MarginHealth


class SellerDashboardMetricsOut(BaseModel):
    open_pipeline_cents: int
    approved_total_cents: int
    conversion_rate_bps: int
    total_quotes: int


class SellerQuoteSummaryOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    public_token: str
    customer_name: str
    customer_phone: str
    customer_document: Optional[str]
    status: str
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    valid_until: datetime
    approved_at: Optional[datetime]
    created_at: datetime
    items_count: int


class SellerQuoteListResponse(BaseModel):
    metrics: SellerDashboardMetricsOut
    quotes: list[SellerQuoteSummaryOut]


class SellerQuoteItemOut(BaseModel):
    id: int
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int


class SellerQuoteDetailOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    public_token: str
    customer_name: str
    customer_phone: str
    customer_document: Optional[str]
    status: str
    subtotal_suggested_cents: int
    discount_cents: int
    max_discount_cents: int
    min_allowed_price_cents: int
    total_final_cents: int
    margin_health: MarginHealth
    notes: str
    valid_until: datetime
    approved_at: Optional[datetime]
    approved_by_name: Optional[str]
    approved_by_doc: Optional[str]
    created_at: datetime
    items: list[SellerQuoteItemOut]


# ---------------------------------------------------------------------------
# Quote Revisions (ADMIN & VENDEDOR)
# ---------------------------------------------------------------------------


class QuoteRevisionCreateRequest(BaseModel):
    items: list[QuoteItemCreate] = Field(min_length=1)
    discount_cents: int = Field(default=0, ge=0)
    notes: Optional[str] = Field(default=None, max_length=2000)
    change_reason: str = Field(
        default="Ajuste comercial",
        min_length=1,
        max_length=300,
    )
    status: Optional[Literal["DRAFT", "SENT"]] = None


class QuoteRevisionItemSnapshotOut(BaseModel):
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_direct_cost_cents: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int
    costs: list[BomLineOut]


class QuoteRevisionOut(BaseModel):
    id: int
    quote_id: int
    revision_number: int
    status_at_revision: str
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    total_direct_cost_cents: int
    effective_margin_bps: int
    notes: str
    change_reason: str
    created_by_name: str
    created_at: datetime
    items_snapshot: list[QuoteRevisionItemSnapshotOut]


class SellerQuoteRevisionItemOut(BaseModel):
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_suggested_price_cents: int
    line_total_suggested_cents: int


class SellerQuoteRevisionOut(BaseModel):
    id: int
    quote_id: int
    revision_number: int
    status_at_revision: str
    subtotal_suggested_cents: int
    discount_cents: int
    total_final_cents: int
    notes: str
    change_reason: str
    created_by_name: str
    created_at: datetime
    items_snapshot: list[SellerQuoteRevisionItemOut]


# ---------------------------------------------------------------------------
# Cutting Plan 2D & Workshop (OFICINA - ZERO prices/costs/margins)
# ---------------------------------------------------------------------------


class CuttingPlacementOut(BaseModel):
    piece_id: str
    label: str
    item_label: str
    x_mm: int
    y_mm: int
    w_mm: int
    h_mm: int
    rotated: bool
    was_split: bool


class CuttingOffcutOut(BaseModel):
    x_mm: int
    y_mm: int
    w_mm: int
    h_mm: int
    area_mm2: int


class CuttingSheetOut(BaseModel):
    sheet_index: int
    sheet_width_mm: int
    sheet_height_mm: int
    used_area_mm2: int
    utilization_bps: int
    placements: list[CuttingPlacementOut]
    offcuts: list[CuttingOffcutOut]


class MaterialCuttingPlanOut(BaseModel):
    material_code: str
    material_name: str
    sheet_width_mm: int
    sheet_height_mm: int
    kerf_mm: int
    allow_rotation: bool
    total_pieces: int
    total_sheets: int
    used_area_mm2: int
    total_sheet_area_mm2: int
    utilization_bps: int
    waste_bps: int
    sheets: list[CuttingSheetOut]


class CuttingPlanOut(BaseModel):
    quote_id: int
    quote_number: str
    revision_number: int
    kerf_mm: int
    allow_rotation: bool
    total_sheets: int
    total_pieces: int
    overall_utilization_bps: int
    overall_waste_bps: int
    material_plans: list[MaterialCuttingPlanOut]


class WorkshopBomLineOut(BaseModel):
    material_code: str
    material_name: str
    unit_type: str
    net_qty_milli: int
    gross_qty_milli: int


class WorkshopOrderItemOut(BaseModel):
    id: int
    template_id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    materials: list[WorkshopBomLineOut]


class WorkshopOrderSummaryOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    customer_name: str
    status: str
    notes: str
    items_count: int
    created_at: datetime


class WorkshopOrderDetailOut(BaseModel):
    id: int
    quote_number: str
    revision_number: int
    customer_name: str
    status: str
    notes: str
    created_at: datetime
    items: list[WorkshopOrderItemOut]
    bom_summary: list[WorkshopBomLineOut]
    cutting_plan: CuttingPlanOut


# ---------------------------------------------------------------------------
# Public Portal Contracts (ZERO custos internos, ZERO margens, ZERO BOM)
# ---------------------------------------------------------------------------


class PublicCompanyOut(BaseModel):
    company_name: str
    cnpj: str
    phone_whatsapp: str


class PublicQuoteItemOut(BaseModel):
    id: int
    template_name: str
    item_label: str
    width_mm: int
    height_mm: int
    depth_mm: int
    quantity: int
    unit_price_cents: int
    line_total_cents: int


class PublicQuoteOut(BaseModel):
    quote_number: str
    revision_number: int
    public_token: str
    company: PublicCompanyOut
    customer_name: str
    customer_phone: str
    customer_document: Optional[str]
    status: str
    subtotal_cents: int
    discount_cents: int
    total_final_cents: int
    down_payment_bps: int
    down_payment_cents: int
    pix_key: str
    pix_merchant_name: str
    pix_brcode: Optional[str] = None
    pix_qr_svg: Optional[str] = None
    notes: str
    valid_until: datetime
    is_expired: bool
    approved_at: Optional[datetime]
    approved_by_name: Optional[str]
    approved_by_doc: Optional[str]
    created_at: datetime
    items: list[PublicQuoteItemOut]


class PublicApproveRequest(BaseModel):
    approved_by_name: str = Field(min_length=3, max_length=160)
    approved_by_document: str = Field(
        min_length=5,
        max_length=32,
        validation_alias=AliasChoices("approved_by_document", "approved_by_doc"),
    )
