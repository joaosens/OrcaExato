"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useState,
} from "react";
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  QrCode,
  X,
} from "lucide-react";
import {
  api,
  BillingCheckoutResponse,
  getStoredSession,
  PaywallDetail,
  PaywallError,
  setStoredSession,
} from "@/lib/api";
import { formatCentsToBRL } from "@/lib/formatters";

interface PaywallModalContextValue {
  openPaywallModal: (detail?: PaywallDetail) => Promise<void>;
  downloadPdfWithPaywall: (
    quoteId: number | string,
    kind: "proposal" | "bom",
    quoteNumber?: string
  ) => Promise<void>;
}

const PaywallModalContext = createContext<PaywallModalContextValue | undefined>(
  undefined
);

export function PaywallModalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<PaywallDetail | null>(null);
  const [checkoutData, setCheckoutData] =
    useState<BillingCheckoutResponse | null>(null);
  const [tab, setTab] = useState<"PIX" | "CHECKOUT_PRO">("PIX");
  const [busy, setBusy] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const openPaywallModal = useCallback(async (paywallDetail?: PaywallDetail) => {
    setDetail(paywallDetail || null);
    setStatusMessage(null);
    setErrorMessage(null);
    setCopiedPix(false);
    setOpen(true);
    try {
      const res = await api.createBillingCheckout();
      setCheckoutData(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os dados de checkout."
      );
    }
  }, []);

  const downloadPdfWithPaywall = useCallback(
    async (
      quoteId: number | string,
      kind: "proposal" | "bom",
      quoteNumber?: string
    ) => {
      const path =
        kind === "proposal"
          ? `/api/quotes/${quoteId}/pdf/proposal`
          : `/api/quotes/${quoteId}/pdf/bom`;
      const fallback =
        kind === "proposal"
          ? `proposta-${quoteNumber || quoteId}.pdf`
          : `ordem-producao-${quoteNumber || quoteId}.pdf`;
      try {
        await api.downloadProtectedPdf(path, fallback);
      } catch (err) {
        if (err instanceof PaywallError) {
          await openPaywallModal(err.detail);
          return;
        }
        throw err;
      }
    },
    [openPaywallModal]
  );

  const handleConfirmPayment = async (provider: "PIX" | "MERCADOPAGO") => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.confirmDemoPayment(provider);
      const current = getStoredSession();
      if (current) {
        setStoredSession({
          ...current,
          tenant: {
            ...current.tenant,
            plan_tier: "PRO",
            subscription_status: "ACTIVE_PRO",
          },
        });
      }
      setStatusMessage(
        `Pagamento ${provider} confirmado! Plano OrcaExato PRO liberado para exportação de PDFs e Ordem de Produção.`
      );
      window.setTimeout(() => {
        setOpen(false);
      }, 900);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Erro ao confirmar pagamento."
      );
    } finally {
      setBusy(false);
    }
  };

  const priceCents =
    checkoutData?.upgrade_price_cents || detail?.upgrade_price_cents || 29700;
  const pixBrcode = checkoutData?.pix_brcode || detail?.pix_brcode || "";
  const pixQrSvg = checkoutData?.pix_qr_svg || detail?.pix_qr_svg || "";
  const checkoutUrl =
    checkoutData?.checkout_url ||
    detail?.checkout_url ||
    "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=MP-OE-1-29700";

  return (
    <PaywallModalContext.Provider
      value={{ openPaywallModal, downloadPdfWithPaywall }}
    >
      {children}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg overflow-hidden rounded-md border border-steel/40 bg-graphite text-ice shadow-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-titanium/65 to-transparent"
            />
            <div className="flex items-center justify-between border-b border-steel/25 bg-obsidian px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-amber-400" />
                <div>
                  <h2 className="font-display text-base font-bold text-ice">
                    Desbloquear PDF Comercial &amp; Ordem de Produção
                  </h2>
                  <p className="font-mono text-[11px] text-titanium">
                    CHECKOUT MERCADO PAGO // PIX TRANSPARENTE &amp; CHECKOUT PRO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-titanium hover:bg-elevated hover:text-ice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              <div className="flex items-center justify-between gap-3 rounded-md border border-amber-500/35 bg-amber-950/30 p-3.5 text-amber-100">
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Plano OrcaExato PRO Industrial
                  </p>
                  <p className="mt-0.5 text-xs text-silver/90">
                    {detail?.message ||
                      "Libere exportação ilimitada de Proposta Comercial PDF, Ordem de Produção (BOM) e Plano de Corte 2D."}
                  </p>
                  <p className="mt-1.5 font-mono text-[10px] font-semibold text-emerald-300">
                    ROI imediato: evite até R$ 5.760,00/ano por vendedor em erros de retalho e descontos sem trava
                  </p>
                </div>
                <div className="shrink-0 pl-2 text-right">
                  <span className="font-mono text-xl font-bold tabular-nums text-ice">
                    {formatCentsToBRL(priceCents)}
                  </span>
                  <span className="block font-mono text-[11px] text-titanium">
                    /mês
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-md border border-steel/35 bg-obsidian p-1 font-mono text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setTab("PIX")}
                  className={`flex items-center justify-center gap-1.5 rounded-sm py-2 transition ${
                    tab === "PIX"
                      ? "bg-elevated text-ice shadow-xs"
                      : "text-titanium hover:text-ice"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5 text-emerald-400" />
                  Pix Transparente
                </button>
                <button
                  type="button"
                  onClick={() => setTab("CHECKOUT_PRO")}
                  className={`flex items-center justify-center gap-1.5 rounded-sm py-2 transition ${
                    tab === "CHECKOUT_PRO"
                      ? "bg-elevated text-ice shadow-xs"
                      : "text-titanium hover:text-ice"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5 text-silver" />
                  Checkout Pro (Cartão)
                </button>
              </div>

              {tab === "PIX" ? (
                <div className="space-y-3 rounded-md border border-steel/35 bg-obsidian p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    {pixQrSvg ? (
                      <div
                        className="h-24 w-24 shrink-0 overflow-hidden rounded-sm border border-steel/40 bg-white p-1.5 [&>svg]:h-full [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: pixQrSvg }}
                      />
                    ) : (
                      <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-sm border border-steel/40 bg-graphite">
                        <QrCode className="h-8 w-8 text-titanium" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-silver">
                        <span className="flex items-center gap-1.5">
                          <QrCode className="h-4 w-4 text-emerald-400" />
                          Pix Copia e Cola (EMVCo)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (!pixBrcode) return;
                            navigator.clipboard.writeText(pixBrcode);
                            setCopiedPix(true);
                            window.setTimeout(() => setCopiedPix(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:text-emerald-200"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedPix ? "Copiado!" : "Copiar Código Pix"}
                        </button>
                      </div>
                      <code className="block max-h-16 overflow-y-auto break-all rounded-sm border border-steel/30 bg-graphite p-2 font-mono text-[10px] text-silver">
                        {pixBrcode || "Gerando código Pix EMVCo..."}
                      </code>
                      <p className="font-mono text-[10px] text-titanium">
                        Chave: {checkoutData?.pix_key || detail?.pix_key || "financeiro@orcaexato.com.br"} • Expira em{" "}
                        {checkoutData?.pix_expiration_minutes || 30} min
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmPayment("PIX")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-600/90 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-emerald-600 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Já Paguei via Pix — Liberar Exportação PRO Agora
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-md border border-steel/35 bg-obsidian p-3.5">
                  <p className="text-xs leading-relaxed text-silver">
                    Pague com segurança no{" "}
                    <strong className="text-ice">Mercado Pago Checkout Pro</strong> via
                    cartão de crédito corporativo (até 12x), saldo Mercado Pago ou
                    boleto. A liberação ocorre automaticamente via webhook após
                    confirmação.
                  </p>
                  <a
                    href={checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-silver/30 bg-ice px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Ir para Mercado Pago Checkout Pro ({formatCentsToBRL(priceCents)})
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmPayment("MERCADOPAGO")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-steel/45 bg-elevated px-4 py-2 text-xs font-semibold text-silver transition hover:border-silver hover:text-ice disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CreditCard className="h-4 w-4" />
                    )}
                    Confirmar Pagamento Checkout Pro (Ambiente Demo)
                  </button>
                </div>
              )}

              {statusMessage && (
                <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{statusMessage}</span>
                </div>
              )}
              {errorMessage && (
                <div className="rounded-md border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {errorMessage}
                </div>
              )}

              {checkoutData && (
                <p className="text-center font-mono text-[10px] text-steel">
                  Endpoint: POST /api/billing/checkout • Pref:{" "}
                  {checkoutData.mercadopago_preference_id} • TXID: {checkoutData.txid}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </PaywallModalContext.Provider>
  );
}

export function usePaywallModal(): PaywallModalContextValue {
  const ctx = useContext(PaywallModalContext);
  if (!ctx) {
    throw new Error(
      "usePaywallModal deve ser usado dentro de PaywallModalProvider."
    );
  }
  return ctx;
}
