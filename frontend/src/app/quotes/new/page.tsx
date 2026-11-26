"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { MarginGuardBadge } from "@/components/MarginGuardBadge";
import {
  DraftQuoteItem,
  ParametricConfigurator,
} from "@/components/ParametricConfigurator";
import {
  api,
  ApiError,
  getStoredSession,
  ProductTemplate,
  QuoteSimulationResponse,
  UserRole,
} from "@/lib/api";
import {
  formatBpsToPercent,
  formatCentsToBRL,
  formatCentsToInputValue,
  parseBRLToCents,
} from "@/lib/formatters";

export default function NewQuoteSimulatorPage() {
  const router = useRouter();
  const [role, setRole] = useState<UserRole>("ADMIN");
  const [templates, setTemplates] = useState<ProductTemplate[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerDocument, setCustomerDocument] = useState("");
  const [notes, setNotes] = useState(
    "Prazo de produção estimado de 10 dias úteis após aprovação formal e medição final."
  );
  const [quoteStatus, setQuoteStatus] = useState<"SENT" | "DRAFT">("SENT");

  const [items, setItems] = useState<DraftQuoteItem[]>([]);
  const [discountInput, setDiscountInput] = useState("0,00");
  const discountCents = parseBRLToCents(discountInput);

  const [simulation, setSimulation] =
    useState<QuoteSimulationResponse | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const session = getStoredSession();
    if (session?.user?.role) {
      setRole(session.user.role);
    }

    let active = true;
    const loadTemplates = async () => {
      try {
        const list = await api.listTemplates();
        if (!active) return;
        setTemplates(list);
        if (list.length > 0) {
          const first = list[0];
          setItems([
            {
              key: "item-initial",
              template_id: first.id,
              item_label: `${first.name} - Principal`,
              width_mm: Math.max(1200, first.min_width_mm),
              height_mm: Math.max(2000, first.min_height_mm),
              depth_mm: first.allow_depth ? 550 : 0,
              quantity: 1,
            },
          ]);
        }
      } catch (err) {
        if (active) {
          setSimError(
            err instanceof Error
              ? err.message
              : "Falha ao carregar templates."
          );
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    };
    void loadTemplates();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSimulating(true);
      setSimError(null);
      try {
        const res = await api.simulateQuote(
          items.map((item) => ({
            template_id: item.template_id,
            item_label: item.item_label.trim() || "Item Sob Medida",
            width_mm: item.width_mm,
            height_mm: item.height_mm,
            depth_mm: item.depth_mm,
            quantity: item.quantity,
          })),
          discountCents
        );
        if (!cancelled) {
          setSimulation(res);
        }
      } catch (err) {
        if (!cancelled) {
          setSimulation(null);
          setSimError(
            err instanceof Error
              ? err.message
              : "Erro ao simular orçamento."
          );
        }
      } finally {
        if (!cancelled) setSimulating(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items, discountCents]);

  const isSeller = role === "VENDEDOR";

  const handleApplyMaxDiscount = () => {
    if (!simulation) return;
    setDiscountInput(formatCentsToInputValue(simulation.max_discount_cents));
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!simulation || !simulation.is_margin_allowed) {
      setSubmitError(
        "Desconto acima do teto permitido. Ajuste o valor antes de gerar a proposta."
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createQuote({
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_document: customerDocument.trim() || undefined,
        items: items.map((item) => ({
          template_id: item.template_id,
          item_label: item.item_label.trim() || "Item Sob Medida",
          width_mm: item.width_mm,
          height_mm: item.height_mm,
          depth_mm: item.depth_mm,
          quantity: item.quantity,
        })),
        discount_cents: discountCents,
        notes,
        status: quoteStatus,
      });
      router.push(`/quotes/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Erro inesperado ao salvar orçamento.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Carregando simulador paramétrico...
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmitQuote} className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-obsidian">
          Simulador de Orçamento CPQ
        </h1>
        <p className="text-sm text-slate-500">
          {isSeller
            ? "Configure as medidas em milímetros e simule o preço comercial dentro do limite de desconto autorizado."
            : "Configure as medidas em milímetros e valide a margem líquida em tempo real antes de enviar ao cliente."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Coluna Esquerda: Cliente + Itens */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-md border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-obsidian">
                Dados do Cliente
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCustomerName("Marcenaria & Arquitetura Horizonte Ltda");
                  setCustomerPhone("(11) 98765-4321");
                  setCustomerDocument("12.345.678/0001-90");
                }}
                className="inline-flex items-center gap-1 rounded-sm border border-slate-300 bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-obsidian transition hover:bg-zinc-200/70"
              >
                <Sparkles className="h-3 w-3" />
                Preencher Cliente de Exemplo
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nome Completo / Razão Social *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex: Juliana Martins Arquitetura"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Telefone / WhatsApp *
                </label>
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  CPF / CNPJ (opcional)
                </label>
                <input
                  type="text"
                  value={customerDocument}
                  onChange={(e) => setCustomerDocument(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>
            </div>
          </div>

          <ParametricConfigurator
            templates={templates}
            items={items}
            simulatedItems={simulation?.items}
            hideCosts={isSeller}
            onChange={setItems}
          />

          <div className="rounded-md border border-slate-200 bg-white p-5">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700">
              Observações e Condições Comerciais (visível ao cliente)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
            />
          </div>
        </div>

        {/* Coluna Direita: Sticky Financial Summary & Margin Guard */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 space-y-4 rounded-md border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-obsidian">
                  {isSeller ? "Resumo Comercial & Alçada" : "Resumo Financeiro & Trava"}
                </h2>
                <p className="text-xs text-slate-500">
                  {isSeller
                    ? "Proteção automática de política comercial"
                    : "Visão interna com proteção de margem líquida"}
                </p>
              </div>
              {simulating && (
                <span className="font-mono text-xs font-medium text-slate-600">
                  Calculando...
                </span>
              )}
            </div>

            {simError && (
              <div className="flex items-start gap-2 rounded-md border border-rose-300/80 bg-rose-50/75 p-3 text-xs font-medium text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{simError}</span>
              </div>
            )}

            {simulation && (
              <>
                <MarginGuardBadge
                  effectiveMarginBps={simulation.effective_margin_bps}
                  minMarginBps={simulation.min_margin_bps}
                  targetMarginBps={simulation.target_margin_bps}
                  isMarginAllowed={simulation.is_margin_allowed}
                  marginHealth={simulation.margin_health}
                  minAllowedPriceCents={simulation.min_allowed_price_cents}
                />

                {!isSeller &&
                typeof simulation.total_direct_cost_cents === "number" ? (
                  <div className="space-y-2 rounded-sm border border-slate-200/80 bg-zinc-100/70 p-4 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>Custo Direto (Materiais + MO)</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatCentsToBRL(simulation.total_direct_cost_cents)}
                      </span>
                    </div>
                    {typeof simulation.tax_bps === "number" &&
                      typeof simulation.tax_amount_cents === "number" && (
                        <div className="flex justify-between text-slate-600">
                          <span>
                            Impostos ({formatBpsToPercent(simulation.tax_bps)})
                          </span>
                          <span className="tabular-nums">
                            {formatCentsToBRL(simulation.tax_amount_cents)}
                          </span>
                        </div>
                      )}
                    {typeof simulation.commission_bps === "number" &&
                      typeof simulation.commission_amount_cents === "number" && (
                        <div className="flex justify-between text-slate-600">
                          <span>
                            Comissão (
                            {formatBpsToPercent(simulation.commission_bps)})
                          </span>
                          <span className="tabular-nums">
                            {formatCentsToBRL(simulation.commission_amount_cents)}
                          </span>
                        </div>
                      )}
                    {typeof simulation.net_profit_cents === "number" && (
                      <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                        <span className="text-slate-700">
                          Lucro Líquido Estimado
                        </span>
                        <span
                          className={`tabular-nums ${
                            simulation.is_margin_allowed
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatCentsToBRL(simulation.net_profit_cents)}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-sm border border-slate-200/80 bg-zinc-100/70 px-4 py-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldCheck className="h-4 w-4 text-obsidian" />
                      Valor Mínimo Autorizado
                    </span>
                    <strong className="text-sm text-slate-900 tabular-nums">
                      {formatCentsToBRL(simulation.min_allowed_price_cents)}
                    </strong>
                  </div>
                )}

                {/* Controle de Desconto com Alerta de Teto */}
                <div className="rounded-md border border-slate-200 p-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">
                      Desconto Comercial (R$)
                    </label>
                    <button
                      type="button"
                      onClick={handleApplyMaxDiscount}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-obsidian underline-offset-2 hover:underline"
                    >
                      <Sparkles className="h-3 w-3" />
                      Teto: {formatCentsToBRL(simulation.max_discount_cents)}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    className={`w-full rounded-md border px-3 py-2 text-right font-mono text-base font-bold tabular-nums focus:outline-none focus:ring-1 ${
                      simulation.is_margin_allowed
                        ? "border-slate-300 text-obsidian focus:border-obsidian focus:ring-obsidian"
                        : "border-rose-400 bg-rose-50/75 text-rose-900 focus:ring-rose-300"
                    }`}
                  />

                  <input
                    type="range"
                    min={0}
                    max={Math.max(simulation.subtotal_suggested_cents, 100)}
                    step={100}
                    value={Math.min(discountCents, simulation.subtotal_suggested_cents)}
                    onChange={(e) =>
                      setDiscountInput(
                        formatCentsToInputValue(Number(e.target.value) || 0)
                      )
                    }
                    className="mt-2.5 w-full accent-obsidian"
                  />

                  {!simulation.is_margin_allowed && (
                    <div className="mt-2 flex items-start gap-2 rounded-sm border border-rose-300/80 bg-rose-50/75 px-2.5 py-2 text-xs font-semibold text-rose-900">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="tabular-nums">
                        Desconto bloqueado! Máximo permitido:{" "}
                        <strong>
                          {formatCentsToBRL(simulation.max_discount_cents)}
                        </strong>
                        .
                      </span>
                    </div>
                  )}
                </div>

                {/* Totais ao Cliente */}
                <div className="space-y-1.5 border-t border-slate-200 pt-3">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>Subtotal Sugerido</span>
                    <span className="tabular-nums">
                      {formatCentsToBRL(simulation.subtotal_suggested_cents)}
                    </span>
                  </div>
                  {discountCents > 0 && (
                    <div className="flex justify-between text-sm text-emerald-700">
                      <span>Desconto Aplicado</span>
                      <span className="tabular-nums">
                        - {formatCentsToBRL(discountCents)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="text-base font-bold text-slate-900">
                      Valor Final ao Cliente
                    </span>
                    <span className="font-mono text-2xl font-bold text-obsidian tabular-nums">
                      {formatCentsToBRL(simulation.total_final_cents)}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Status Inicial do Orçamento
              </label>
              <select
                value={quoteStatus}
                onChange={(e) =>
                  setQuoteStatus(e.target.value as "SENT" | "DRAFT")
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="SENT">Enviado ao Cliente (Pronto para Aprovação)</option>
                <option value="DRAFT">Salvar como Rascunho</option>
              </select>
            </div>

            {submitError && (
              <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-3 text-xs font-semibold text-rose-800">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting || !simulation || !simulation.is_margin_allowed
              }
              className="flex w-full items-center justify-center gap-2 rounded-md bg-obsidian px-4 py-3 text-sm font-bold text-ice transition hover:bg-graphite disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              {!simulation?.is_margin_allowed ? (
                <>
                  <Lock className="h-4 w-4" />
                  <span>Bloqueado pela Trava de Margem</span>
                </>
              ) : (
                <>
                  <span>
                    {submitting
                      ? "Salvando Proposta..."
                      : "Gerar Proposta & Link"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
