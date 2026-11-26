/**
 * Cliente HTTP tipado para a API FastAPI multi-tenant e RBAC do OrcaExato.
 */

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const AUTH_STORAGE_KEY = "orcaexato_auth";
export const AUTH_EVENT_NAME = "orcaexato-auth-changed";

export type UserRole = "ADMIN" | "VENDEDOR" | "OFICINA";
export type MarginHealth = "HEALTHY" | "WARNING" | "BLOCKED";
export type MaterialCategory =
  | "CHAPA"
  | "VIDRO"
  | "PERFIL"
  | "FERRAGEM"
  | "MAO_DE_OBRA";

export type UnitType = "M2" | "ML" | "UN" | "HOUR";
export type TemplateNiche = "VIDRACARIA" | "MARCENARIA" | "SERRALHERIA" | "GERAL";
export type QuoteStatus = "DRAFT" | "SENT" | "APPROVED" | "REJECTED";

export interface AuthTenant {
  id: number;
  slug: string;
  name: string;
  active: boolean;
  plan_tier?: string;
  subscription_status?: string;
  upgrade_price_cents?: number;
}

export interface BillingCheckoutResponse {
  tenant_id: number;
  tenant_slug: string;
  plan_tier: string;
  subscription_status: string;
  upgrade_price_cents: number;
  provider: string;
  mercadopago_preference_id: string;
  checkout_url: string;
  txid: string;
  pix_key: string;
  pix_merchant_name: string;
  pix_brcode: string;
  pix_qr_svg: string;
  pix_expiration_minutes: number;
}

export interface PaywallDetail {
  code?: string;
  message?: string;
  tenant_id?: number;
  tenant_slug?: string;
  plan_tier?: string;
  upgrade_price_cents?: number;
  provider?: string;
  mercadopago_preference_id?: string;
  checkout_url?: string;
  txid?: string;
  pix_key?: string;
  pix_brcode?: string;
  pix_qr_svg?: string;
}

export class PaywallError extends Error {
  status: number;
  detail: PaywallDetail;

  constructor(detail: PaywallDetail) {
    super(
      detail.message ||
        "Exportação de PDF oficial disponível no plano PRO."
    );
    this.name = "PaywallError";
    this.status = 402;
    this.detail = detail;
  }
}

export interface AuthUser {
  id: number;
  tenant_id: number;
  email: string;
  full_name: string;
  role: UserRole;
  active: boolean;
}

export interface AuthSession {
  access_token: string;
  token_type: "bearer";
  user: AuthUser;
  tenant: AuthTenant;
}

export interface RegisterWorkspacePayload {
  company_name: string;
  workspace_slug?: string;
  cnpj?: string;
  phone_whatsapp?: string;
  niche: TemplateNiche;
  full_name: string;
  email: string;
  password: string;
}

export function getStoredSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.access_token || !parsed?.user?.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredSession(session: AuthSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event(AUTH_EVENT_NAME));
}

export function clearStoredSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  window.dispatchEvent(new Event(AUTH_EVENT_NAME));
}

export interface CompanyConfig {
  id: number;
  tenant_id: number;
  company_name: string;
  cnpj: string;
  phone_whatsapp: string;
  tax_bps: number;
  commission_bps: number;
  target_margin_bps: number;
  min_margin_bps: number;
  quote_validity_days: number;
  pix_key: string;
  pix_merchant_name: string;
  pix_merchant_city: string;
  down_payment_bps: number;
}

export interface CompanyConfigUpdate {
  company_name: string;
  cnpj: string;
  phone_whatsapp: string;
  tax_bps: number;
  commission_bps: number;
  target_margin_bps: number;
  min_margin_bps: number;
  quote_validity_days: number;
  pix_key: string;
  pix_merchant_name: string;
  pix_merchant_city: string;
  down_payment_bps: number;
}

export interface Material {
  id: number;
  tenant_id: number;
  code: string;
  name: string;
  category: MaterialCategory;
  unit_type: UnitType;
  unit_cost_cents: number;
  sheet_width_mm: number | null;
  sheet_height_mm: number | null;
  active: boolean;
  updated_at: string;
}

export interface MaterialCreate {
  code: string;
  name: string;
  category: MaterialCategory;
  unit_type: UnitType;
  unit_cost_cents: number;
  sheet_width_mm?: number | null;
  sheet_height_mm?: number | null;
  active?: boolean;
}

export interface MaterialUpdate {
  name?: string;
  category?: MaterialCategory;
  unit_type?: UnitType;
  unit_cost_cents?: number;
  sheet_width_mm?: number | null;
  sheet_height_mm?: number | null;
  active?: boolean;
}

export interface BomRule {
  id: number;
  material_id: number;
  material_code: string;
  material_name: string;
  unit_type: UnitType;
  unit_cost_cents: number;
  quantity_formula: string;
  waste_bps: number;
  round_up_unit: boolean;
}

export interface ProductTemplate {
  id: number;
  tenant_id?: number;
  name: string;
  niche: TemplateNiche;
  description: string;
  allow_depth: boolean;
  min_width_mm: number;
  max_width_mm: number;
  min_height_mm: number;
  max_height_mm: number;
  bom_rules?: BomRule[];
  rules_count?: number;
}

export interface BomRuleCreate {
  material_id: number;
  quantity_formula: string;
  waste_bps: number;
  round_up_unit: boolean;
}

export interface ProductTemplateCreate {
  name: string;
  niche: TemplateNiche;
  description: string;
  allow_depth: boolean;
  min_width_mm: number;
  max_width_mm: number;
  min_height_mm: number;
  max_height_mm: number;
  bom_rules: BomRuleCreate[];
}

export interface ValidateFormulaRequest {
  quantity_formula: string;
  largura_mm: number;
  altura_mm: number;
  profundidade_mm: number;
  quantidade: number;
  waste_bps: number;
  round_up_unit: boolean;
  unit_type: UnitType;
}

export interface ValidateFormulaResponse {
  valid: boolean;
  net_qty_milli: number | null;
  gross_qty_milli: number | null;
  net_qty_formatted: string | null;
  gross_qty_formatted: string | null;
  error: string | null;
}

export interface QuoteItemPayload {
  template_id: number;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
}

export interface BomLine {
  material_code: string;
  material_name: string;
  unit_type: UnitType;
  net_qty_milli: number;
  gross_qty_milli: number;
  unit_cost_snapshot_cents: number;
  total_cost_cents: number;
}

export interface SimulatedQuoteItem {
  template_id: number;
  template_name: string;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
  unit_suggested_price_cents: number;
  line_total_suggested_cents: number;
  unit_direct_cost_cents?: number;
  line_direct_cost_cents?: number;
  bom_lines?: BomLine[];
}

export interface QuoteSimulationResponse {
  items: SimulatedQuoteItem[];
  bom_summary?: BomLine[];
  subtotal_suggested_cents: number;
  discount_cents: number;
  total_final_cents: number;
  max_discount_cents: number;
  min_allowed_price_cents: number;
  is_margin_allowed: boolean;
  margin_health: MarginHealth;
  total_direct_cost_cents?: number;
  tax_bps?: number;
  commission_bps?: number;
  target_margin_bps?: number;
  min_margin_bps?: number;
  effective_margin_bps?: number;
  tax_amount_cents?: number;
  commission_amount_cents?: number;
  net_profit_cents?: number;
}

export interface QuoteSummary {
  id: number;
  quote_number: string;
  revision_number: number;
  public_token: string;
  customer_name: string;
  customer_phone: string;
  customer_document: string | null;
  status: QuoteStatus;
  subtotal_suggested_cents: number;
  discount_cents: number;
  total_final_cents: number;
  total_direct_cost_cents?: number;
  effective_margin_bps?: number;
  valid_until: string;
  approved_at: string | null;
  created_at: string;
  items_count: number;
}

export interface DashboardMetrics {
  open_pipeline_cents: number;
  approved_total_cents: number;
  conversion_rate_bps: number;
  average_margin_bps?: number;
  total_quotes: number;
}

export interface QuoteListResponse {
  metrics: DashboardMetrics;
  quotes: QuoteSummary[];
}

export interface QuoteItemDetail {
  id: number;
  template_id: number;
  template_name: string;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
  unit_suggested_price_cents: number;
  line_total_suggested_cents: number;
  unit_direct_cost_cents?: number;
  costs?: BomLine[];
}

export interface QuoteDetail {
  id: number;
  quote_number: string;
  revision_number: number;
  public_token: string;
  customer_name: string;
  customer_phone: string;
  customer_document: string | null;
  status: QuoteStatus;
  subtotal_suggested_cents: number;
  discount_cents: number;
  max_discount_cents: number;
  min_allowed_price_cents: number;
  total_final_cents: number;
  margin_health: MarginHealth;
  total_direct_cost_cents?: number;
  effective_margin_bps?: number;
  min_margin_bps?: number;
  notes: string;
  valid_until: string;
  approved_at: string | null;
  approved_by_name: string | null;
  approved_by_doc: string | null;
  created_at: string;
  items: QuoteItemDetail[];
  bom_summary?: BomLine[];
}

export interface QuoteCreatePayload {
  customer_name: string;
  customer_phone: string;
  customer_document?: string;
  items: QuoteItemPayload[];
  discount_cents: number;
  notes: string;
  status: "DRAFT" | "SENT";
}

export interface QuoteRevisionCreatePayload {
  items: QuoteItemPayload[];
  discount_cents: number;
  notes?: string;
  change_reason: string;
  status?: "DRAFT" | "SENT";
}

export interface QuoteRevisionItemSnapshot {
  template_id: number;
  template_name: string;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
  unit_suggested_price_cents: number;
  line_total_suggested_cents: number;
  unit_direct_cost_cents?: number;
  costs?: BomLine[];
}

export interface QuoteRevision {
  id: number;
  quote_id: number;
  revision_number: number;
  status_at_revision: QuoteStatus;
  subtotal_suggested_cents: number;
  discount_cents: number;
  total_final_cents: number;
  total_direct_cost_cents?: number;
  effective_margin_bps?: number;
  notes: string;
  change_reason: string;
  created_by_name: string;
  created_at: string;
  items_snapshot: QuoteRevisionItemSnapshot[];
}

export interface CuttingPlacement {
  piece_id: string;
  label: string;
  item_label: string;
  x_mm: number;
  y_mm: number;
  w_mm: number;
  h_mm: number;
  rotated: boolean;
  was_split: boolean;
}

export interface CuttingOffcut {
  x_mm: number;
  y_mm: number;
  w_mm: number;
  h_mm: number;
  area_mm2: number;
}

export interface CuttingSheet {
  sheet_index: number;
  sheet_width_mm: number;
  sheet_height_mm: number;
  used_area_mm2: number;
  utilization_bps: number;
  placements: CuttingPlacement[];
  offcuts: CuttingOffcut[];
}

export interface MaterialCuttingPlan {
  material_code: string;
  material_name: string;
  sheet_width_mm: number;
  sheet_height_mm: number;
  kerf_mm: number;
  allow_rotation: boolean;
  total_pieces: number;
  total_sheets: number;
  used_area_mm2: number;
  total_sheet_area_mm2: number;
  utilization_bps: number;
  waste_bps: number;
  sheets: CuttingSheet[];
}

export interface CuttingPlan {
  quote_id: number;
  quote_number: string;
  revision_number: number;
  kerf_mm: number;
  allow_rotation: boolean;
  total_sheets: number;
  total_pieces: number;
  overall_utilization_bps: number;
  overall_waste_bps: number;
  material_plans: MaterialCuttingPlan[];
}

export interface WorkshopBomLine {
  material_code: string;
  material_name: string;
  unit_type: UnitType;
  net_qty_milli: number;
  gross_qty_milli: number;
}

export interface WorkshopOrderItem {
  id: number;
  template_id: number;
  template_name: string;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
  materials: WorkshopBomLine[];
}

export interface WorkshopOrderSummary {
  id: number;
  quote_number: string;
  revision_number: number;
  customer_name: string;
  status: QuoteStatus;
  notes: string;
  items_count: number;
  created_at: string;
}

export interface WorkshopOrderDetail {
  id: number;
  quote_number: string;
  revision_number: number;
  customer_name: string;
  status: QuoteStatus;
  notes: string;
  created_at: string;
  items: WorkshopOrderItem[];
  bom_summary: WorkshopBomLine[];
  cutting_plan: CuttingPlan;
}

export interface PublicQuoteItem {
  id: number;
  template_name: string;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface PublicQuote {
  quote_number: string;
  revision_number: number;
  public_token: string;
  company: {
    company_name: string;
    cnpj: string;
    phone_whatsapp: string;
  };
  customer_name: string;
  customer_phone: string;
  customer_document: string | null;
  status: QuoteStatus;
  subtotal_cents: number;
  discount_cents: number;
  total_final_cents: number;
  down_payment_bps: number;
  down_payment_cents: number;
  pix_key: string;
  pix_merchant_name: string;
  pix_brcode: string | null;
  pix_qr_svg: string | null;
  notes: string;
  valid_until: string;
  is_expired: boolean;
  approved_at: string | null;
  approved_by_name: string | null;
  approved_by_doc: string | null;
  created_at: string;
  items: PublicQuoteItem[];
}

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options?: { skipAuth?: boolean }
): Promise<T> {
  const session = options?.skipAuth ? null : getStoredSession();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (session?.access_token && !headers.Authorization) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (response.status === 401 && !options?.skipAuth && typeof window !== "undefined") {
    clearStoredSession();
    const pathname = window.location.pathname;
    if (!pathname.startsWith("/login") && !pathname.startsWith("/p/")) {
      window.location.href = "/login";
    }
  }

    if (!response.ok) {
    let payload: Record<string, unknown> | null = null;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }
    const detail = payload?.detail;
    if (response.status === 402 && detail && typeof detail === "object") {
      throw new PaywallError(detail as PaywallDetail);
    }
    let message = `Erro na requisição (${response.status})`;
    if (typeof detail === "string") {
      message = detail;
    } else if (
      detail &&
      typeof detail === "object" &&
      "message" in detail &&
      typeof (detail as { message?: unknown }).message === "string"
    ) {
      message = (detail as { message: string }).message;
    }
    throw new ApiError(response.status, message, detail);
  }

  return (await response.json()) as T;
}

function withJwtQuery(url: string): string {
  const session = getStoredSession();
  if (!session?.access_token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(session.access_token)}`;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<AuthSession>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
      { skipAuth: true }
    ),
  demoLogin: (
    role: UserRole,
    tenant_slug = "atelier-metais",
    reset_to_free = false
  ) =>
    request<AuthSession>(
      "/api/auth/demo-login",
      {
        method: "POST",
        body: JSON.stringify({ role, tenant_slug, reset_to_free }),
      },
      { skipAuth: true }
    ),
  registerWorkspace: (payload: RegisterWorkspacePayload) =>
    request<AuthSession>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { skipAuth: true }
    ),
  getMe: () => request<{ user: AuthUser; tenant: AuthTenant }>("/api/auth/me"),

  // Billing & Checkout Mercado Pago
  createBillingCheckout: () =>
    request<BillingCheckoutResponse>("/api/billing/checkout", {
      method: "POST",
    }),
  confirmDemoPayment: (provider: "PIX" | "MERCADOPAGO") =>
    request<{
      status: string;
      tenant_id: number;
      plan_tier: string;
      subscription_status: string;
      provider: string;
    }>("/api/billing/demo-confirm-payment", {
      method: "POST",
      body: JSON.stringify({ provider }),
    }),
  resetDemoToFree: () =>
    request<{
      tenant_id: number;
      plan_tier: string;
      subscription_status: string;
    }>("/api/billing/demo-reset-free", {
      method: "POST",
    }),

  // Config
  getConfig: () => request<CompanyConfig>("/api/config"),
  updateConfig: (data: CompanyConfigUpdate) =>
    request<CompanyConfig>("/api/config", {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // Materials
  listMaterials: () => request<Material[]>("/api/materials"),
  createMaterial: (data: MaterialCreate) =>
    request<Material>("/api/materials", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateMaterial: (id: number, data: MaterialUpdate) =>
    request<Material>(`/api/materials/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Templates
  listTemplates: () => request<ProductTemplate[]>("/api/templates"),
  createTemplate: (data: ProductTemplateCreate) =>
    request<ProductTemplate>("/api/templates", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  validateFormula: (data: ValidateFormulaRequest) =>
    request<ValidateFormulaResponse>("/api/templates/validate-formula", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Quotes & Revisions
  listQuotes: () => request<QuoteListResponse>("/api/quotes"),
  getQuote: (id: number | string) => request<QuoteDetail>(`/api/quotes/${id}`),
  simulateQuote: (items: QuoteItemPayload[], discount_cents: number) =>
    request<QuoteSimulationResponse>("/api/quotes/simulate", {
      method: "POST",
      body: JSON.stringify({ items, discount_cents }),
    }),
  createQuote: (data: QuoteCreatePayload) =>
    request<QuoteDetail>("/api/quotes", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateQuoteStatus: (id: number | string, status: QuoteStatus) =>
    request<QuoteDetail>(`/api/quotes/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  listQuoteRevisions: (id: number | string) =>
    request<QuoteRevision[]>(`/api/quotes/${id}/revisions`),
  createQuoteRevision: (id: number | string, data: QuoteRevisionCreatePayload) =>
    request<QuoteDetail>(`/api/quotes/${id}/revisions`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Cutting Plan & Workshop
  getCuttingPlan: (
    quoteId: number | string,
    kerfMm = 4,
    allowRotation = true
  ) =>
    request<CuttingPlan>(
      `/api/quotes/${quoteId}/cutting-plan?kerf_mm=${kerfMm}&allow_rotation=${allowRotation}`
    ),
  listWorkshopOrders: () => request<WorkshopOrderSummary[]>("/api/workshop/orders"),
  getWorkshopOrder: (
    quoteId: number | string,
    kerfMm = 4,
    allowRotation = true
  ) =>
    request<WorkshopOrderDetail>(
      `/api/workshop/orders/${quoteId}?kerf_mm=${kerfMm}&allow_rotation=${allowRotation}`
    ),

  // PDFs com ?token= para links diretos e download protegido com Paywall 402
  getProposalPdfUrl: (id: number | string) =>
    withJwtQuery(`${API_BASE_URL}/api/quotes/${id}/pdf/proposal`),
  getBomPdfUrl: (id: number | string) =>
    withJwtQuery(`${API_BASE_URL}/api/quotes/${id}/pdf/bom`),
  downloadProtectedPdf: async (
    path: string,
    fallbackFilename: string
  ): Promise<void> => {
    const session = getStoredSession();
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(`${API_BASE_URL}${path}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) {
      if (res.status === 402) {
        let detailObj: PaywallDetail = {
          code: "PAYWALL_FREE_TIER_LIMIT",
          message:
            "Exportação oficial de PDF disponível no plano PRO.",
        };
        try {
          const body = (await res.json()) as { detail?: PaywallDetail };
          if (body.detail && typeof body.detail === "object") {
            detailObj = body.detail;
          }
        } catch {
          // ignore JSON parse failure
        }
        throw new PaywallError(detailObj);
      }
      let msg = `Falha ao gerar PDF (HTTP ${res.status})`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (typeof body.detail === "string") msg = body.detail;
      } catch {
        // ignore non-json
      }
      throw new ApiError(res.status, msg);
    }

    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const match = /filename="?([^"]+)"?/i.exec(disp);
    const filename = match?.[1] || fallbackFilename;

    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
  },

  // Public Portal (sem JWT)
  getPublicQuote: (token: string) =>
    request<PublicQuote>(
      `/api/public/quotes/${encodeURIComponent(token)}`,
      undefined,
      { skipAuth: true }
    ),
  approvePublicQuote: (
    token: string,
    approved_by_name: string,
    approved_by_document: string
  ) =>
    request<PublicQuote>(
      `/api/public/quotes/${encodeURIComponent(token)}/approve`,
      {
        method: "POST",
        body: JSON.stringify({ approved_by_name, approved_by_document }),
      },
      { skipAuth: true }
    ),
};
