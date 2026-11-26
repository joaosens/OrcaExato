"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  GitBranch,
  Lock,
  MessageCircle,
  Scissors,
  Wrench,
} from "lucide-react";
import { CuttingPlanViewer } from "@/components/CuttingPlanViewer";
import { MarginGuardBadge } from "@/components/MarginGuardBadge";
import {
  DraftQuoteItem,
  ParametricConfigurator,
} from "@/components/ParametricConfigurator";
import { QuoteStatusPill } from "@/components/QuoteStatusPill";
import { usePaywallModal } from "@/components/PaywallModalContext";
import {
  api,
  ApiError,
  CuttingPlan,
  getStoredSession,
  ProductTemplate,
  QuoteDetail,
  QuoteRevision,
  QuoteSimulationResponse,
  QuoteStatus,
  UserRole,
} from "@/lib/api";
import {
  formatBpsToPercent,
  formatCentsToBRL,
  formatCentsToInputValue,
  formatDateBR,
  formatDateTimeBR,
  formatDimensionsMm,
  formatMilliQty,
  getUnitLabel,
  parseBRLToCents,
} from "@/lib/formatters";

type DetailTab = "commercial" | "revisions" | "bom" | "cutting";

export default function QuoteDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { downloadPdfWithPaywall } = usePaywallModal();
  const quoteId = params.id;

  const [role, setRole] = useState<UserRole>("ADMIN");
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [revisions, setRevisions] = useState<QuoteRevision[]>([]);
  const [templates, setTemplates] = useState<ProductTemplate[]>([]);
  const [cuttingPlan, setCuttingPlan] = useState<CuttingPlan | null>(null);
  const [loadingCutting, setLoadingCutting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>("commercial");
  const [copied, setCopied] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Estado do editor "Gerar Nova Revisão"
  const [showRevisionEditor, setShowRevisionEditor] = useState(false);
  const [revItems, setRevItems] = useState<DraftQuoteItem[]>([]);
  const [revDiscountInput, setRevDiscountInput] = useState("0,00");
  const [revNotes, setRevNotes] = useState("");
  const [revReason, setRevReason] = useState("");
  const [revSim, setRevSim] = useState<QuoteSimulationResponse | null>(null);
  const [revSimError, setRevSimError] = useState<string | null>(null);
  const [revSubmitting, setRevSubmitting] = useState(false);
  const [revSubmitError, setRevSubmitError] = useState<string | null>(null);

  const hydrateRevisionEditor = (q: QuoteDetail) => {
    setRevItems(
      q.items.map((item, idx) => ({
        key: `rev-item-${item.id}-${idx}`,
        template_id: item.template_id,
        item_label: item.item_label,
        width_mm: item.width_mm,
        height_mm: item.height_mm,
        depth_mm: item.depth_mm,
        quantity: item.quantity,
      }))
    );
    setRevDiscountInput(formatCentsToInputValue(q.discount_cents));
    setRevNotes(q.notes);
    setRevReason("");
    setRevSubmitError(null);
  };

  useEffect(() => {
    const session = getStoredSession();
    const currentRole = session?.user?.role ?? "ADMIN";
    setRole(currentRole);

    if (currentRole === "OFICINA") {
      router.replace(`/workshop/${quoteId}`);
      return;
    }

    let active = true;
    const loadAll = async () => {
      setLoading(true);
      try {
        const [qData, revData, tplData] = await Promise.all([
          api.getQuote(quoteId),
          api.listQuoteRevisions(quoteId),
          api.listTemplates(),
        ]);
        if (!active) return;
        setQuote(qData);
        setRevisions(revData);
        setTemplates(tplData);
        hydrateRevisionEditor(qData);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Erro ao carregar orçamento."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAll();
    return () => {
      active = false;
    };
  }, [quoteId, router]);

  const isAdmin = role === "ADMIN";
  const revDiscountCents = parseBRLToCents(revDiscountInput);

  useEffect(() => {
    if (!showRevisionEditor || revItems.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setRevSimError(null);
      try {
        const res = await api.simulateQuote(
          revItems.map((it) => ({
            template_id: it.template_id,
            item_label: it.item_label.trim() || "Item Sob Medida",
            width_mm: it.width_mm,
            height_mm: it.height_mm,
            depth_mm: it.depth_mm,
            quantity: it.quantity,
          })),
          revDiscountCents
        );
        if (!cancelled) setRevSim(res);
      } catch (err) {
        if (!cancelled) {
          setRevSim(null);
          setRevSimError(
            err instanceof Error ? err.message : "Erro ao simular revisão."
          );
        }
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showRevisionEditor, revItems, revDiscountCents]);

  const loadCuttingPlan = async (kerfMm = 4, allowRotation = true) => {
    setLoadingCutting(true);
    try {
      const plan = await api.getCuttingPlan(quoteId, kerfMm, allowRotation);
      setCuttingPlan(plan);
    } finally {
      setLoadingCutting(false);
    }
  };

  const handleTabChange = (nextTab: DetailTab) => {
    setActiveTab(nextTab);
    if (nextTab === "cutting" && isAdmin && !cuttingPlan) {
      void loadCuttingPlan(4, true);
    }
  };

  const getPublicUrl = () => {
    if (!quote || typeof window === "undefined") return "";
    return `${window.location.origin}/p/${quote.public_token}`;
  };

  const handleCopyLink = async () => {
    const url = getPublicUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copie o link público da proposta:", url);
    }
  };

  const getWhatsAppUrl = () => {
    if (!quote) return "#";
    const digits = quote.customer_phone.replace(/\D/g, "");
    const phone = digits.startsWith("55") ? digits : `55${digits}`;
    const publicLink = getPublicUrl();
    const message =
      `Olá ${quote.customer_name}! Segue sua proposta comercial ${quote.quote_number} (v${quote.revision_number}) ` +
      `no valor total de ${formatCentsToBRL(quote.total_final_cents)} ` +
      `(válida até ${formatDateBR(quote.valid_until)}).\n\n` +
      `Você pode conferir todos os itens, Pix de sinal e aprovar online por este link:\n${publicLink}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  };

  const handleStatusChange = async (newStatus: QuoteStatus) => {
    if (!quote) return;
    setUpdatingStatus(true);
    try {
      const updated = await api.updateQuoteStatus(quote.id, newStatus);
      setQuote(updated);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreateRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote) return;
    setRevSubmitError(null);
    if (!revSim || !revSim.is_margin_allowed) {
      setRevSubmitError(
        "Desconto acima do teto permitido. Ajuste antes de salvar a revisão."
      );
      return;
    }

    setRevSubmitting(true);
    try {
      const updated = await api.createQuoteRevision(quote.id, {
        items: revItems.map((it) => ({
          template_id: it.template_id,
          item_label: it.item_label.trim() || "Item Sob Medida",
          width_mm: it.width_mm,
          height_mm: it.height_mm,
          depth_mm: it.depth_mm,
          quantity: it.quantity,
        })),
        discount_cents: revDiscountCents,
        notes: revNotes,
        change_reason: revReason.trim() || "Ajuste comercial",
      });
      const updatedRevs = await api.listQuoteRevisions(quote.id);
      setQuote(updated);
      setRevisions(updatedRevs);
      setCuttingPlan(null);
      hydrateRevisionEditor(updated);
      setShowRevisionEditor(false);
    } catch (err) {
      setRevSubmitError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível salvar a nova revisão."
      );
    } finally {
      setRevSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Carregando detalhes do orçamento...
      </div>
    );
  }

  if (error || !quote) {
    return (
      <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-6 text-sm text-rose-800">
        {error ?? "Orçamento não encontrado."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-obsidian tabular-nums">
              {quote.quote_number}
            </h1>
            <span className="rounded-sm border border-slate-300 bg-zinc-100 px-2 py-0.5 font-mono text-xs font-bold text-obsidian">
              Revisão v{quote.revision_number}
            </span>
            <QuoteStatusPill status={quote.status} />
          </div>
          <p className="text-sm text-slate-600">
            Cliente: <strong className="text-slate-900">{quote.customer_name}</strong>{" "}
            · {quote.customer_phone}
            {quote.customer_document ? ` · Doc: ${quote.customer_document}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void downloadPdfWithPaywall(
                quote.id,
                "proposal",
                quote.quote_number
              ).catch((err) =>
                setError(
                  err instanceof Error ? err.message : "Erro ao baixar PDF."
                )
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3.5 py-2 text-xs font-semibold text-ice transition hover:bg-graphite"
          >
            <FileText className="h-4 w-4" />
            Baixar PDF Cliente
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() =>
                void downloadPdfWithPaywall(
                  quote.id,
                  "bom",
                  quote.quote_number
                ).catch((err) =>
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Erro ao baixar Ordem de Produção."
                  )
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-steel/40 bg-graphite px-3.5 py-2 text-xs font-semibold text-ice transition hover:bg-elevated"
            >
              <Wrench className="h-4 w-4" />
              Baixar Ordem de Produção (Oficina)
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-zinc-100"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-700">Link Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Copiar Link de Aprovação</span>
              </>
            )}
          </button>
          <a
            href={getWhatsAppUrl()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-900"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar no WhatsApp
          </a>
          <Link
            href={`/p/${quote.public_token}`}
            target="_blank"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-zinc-100 px-3 py-2 text-xs font-semibold text-obsidian transition hover:bg-zinc-200"
          >
            <span>Portal Cliente</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {quote.status === "APPROVED" && quote.approved_by_name && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-300/80 bg-emerald-50/75 p-4 text-emerald-900">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="text-sm font-bold">
                Proposta aprovada digitalmente por {quote.approved_by_name}
              </p>
              <p className="text-xs text-emerald-800 tabular-nums">
                Documento: {quote.approved_by_doc ?? "-"} · Registrado em{" "}
                {formatDateTimeBR(quote.approved_at)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Abas Alternáveis por Papel + Ações de Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-zinc-100 p-1">
          <button
            type="button"
            onClick={() => handleTabChange("commercial")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === "commercial"
                ? "bg-obsidian text-ice"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Visão Comercial
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("revisions")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === "revisions"
                ? "bg-obsidian text-ice"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Revisões ({revisions.length})
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => handleTabChange("bom")}
                className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTab === "bom"
                    ? "bg-obsidian text-ice"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Raio-X Custos / BOM
              </button>
              <button
                type="button"
                onClick={() => handleTabChange("cutting")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTab === "cutting"
                    ? "bg-obsidian text-ice"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Scissors className="h-3.5 w-3.5" />
                Plano de Corte 2D (SVG)
              </button>
            </>
          )}
        </div>

        {quote.status !== "APPROVED" && (
          <div className="flex items-center gap-2">
            {quote.status === "DRAFT" && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void handleStatusChange("SENT")}
                className="rounded-md border border-slate-300 bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-obsidian transition hover:bg-zinc-200"
              >
                Marcar como Enviado
              </button>
            )}
            {quote.status !== "REJECTED" && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void handleStatusChange("REJECTED")}
                className="rounded-md border border-rose-300/80 bg-rose-50/75 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Marcar Recusado
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === "commercial" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-zinc-100/90 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Item / Ambiente</th>
                    <th className="px-5 py-3">Produto</th>
                    <th className="px-5 py-3">Medidas</th>
                    <th className="px-5 py-3 text-right">Qtd</th>
                    <th className="px-5 py-3 text-right">Unitário</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quote.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {item.item_label}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {item.template_name}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                        {formatDimensionsMm(
                          item.width_mm,
                          item.height_mm,
                          item.depth_mm
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {formatCentsToBRL(item.unit_suggested_price_cents)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                        {formatCentsToBRL(item.line_total_suggested_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col items-end gap-1.5 border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm">
              <div className="flex w-full max-w-xs justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="tabular-nums">
                  {formatCentsToBRL(quote.subtotal_suggested_cents)}
                </span>
              </div>
              {quote.discount_cents > 0 && (
                <div className="flex w-full max-w-xs justify-between text-emerald-700">
                  <span>Desconto Concedido:</span>
                  <span className="tabular-nums">
                    - {formatCentsToBRL(quote.discount_cents)}
                  </span>
                </div>
              )}
              <div className="flex w-full max-w-xs justify-between border-t border-slate-200 pt-2 font-mono text-base font-bold text-obsidian tabular-nums">
                <span>Valor Total Final:</span>
                <span className="tabular-nums">
                  {formatCentsToBRL(quote.total_final_cents)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500 tabular-nums">
              <span>Criado em: {formatDateTimeBR(quote.created_at)}</span>
              <span>
                Teto máximo de desconto: {formatCentsToBRL(quote.max_discount_cents)}
              </span>
              <span>Válido até: {formatDateBR(quote.valid_until)}</span>
            </div>
            <p className="mt-2 text-sm text-slate-700">
              <strong className="text-slate-900">Observações: </strong>
              {quote.notes || "Sem observações adicionais."}
            </p>
          </div>
        </div>
      )}

      {activeTab === "revisions" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-5">
            <div>
              <h2 className="font-display text-base font-bold text-obsidian">
                Histórico Auditável de Revisões (v1..v{quote.revision_number})
              </h2>
              <p className="text-xs text-slate-500">
                Cada revisão congela os valores comerciais e insumos vigentes no momento da emissão.
              </p>
            </div>
            {quote.status === "APPROVED" ? (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-300/80 bg-emerald-50/75 px-3 py-1.5 text-xs font-bold text-emerald-800">
                <Lock className="h-3.5 w-3.5" />
                Proposta Aprovada — Revisões Bloqueadas
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowRevisionEditor((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-4 py-2 text-xs font-bold text-ice transition hover:bg-graphite"
              >
                <GitBranch className="h-4 w-4" />
                {showRevisionEditor
                  ? "Fechar Editor de Revisão"
                  : `Gerar Nova Revisão (v${quote.revision_number + 1})`}
              </button>
            )}
          </div>

          {showRevisionEditor && quote.status !== "APPROVED" && (
            <form
              onSubmit={handleCreateRevision}
              className="space-y-4 rounded-md border-2 border-obsidian bg-white p-5"
            >
              <h3 className="font-display text-sm font-bold text-obsidian">
                Nova Revisão v{quote.revision_number + 1}
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Motivo da Revisão *
                  </label>
                  <input
                    type="text"
                    required
                    value={revReason}
                    onChange={(e) => setRevReason(e.target.value)}
                    placeholder="Ex: Ajuste de medidas após vistoria técnica"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Desconto Comercial (R$)
                  </label>
                  <input
                    type="text"
                    value={revDiscountInput}
                    onChange={(e) => setRevDiscountInput(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm font-bold tabular-nums"
                  />
                </div>
              </div>

              <ParametricConfigurator
                templates={templates}
                items={revItems}
                simulatedItems={revSim?.items}
                hideCosts={!isAdmin}
                onChange={setRevItems}
              />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observações da Revisão
                </label>
                <textarea
                  rows={2}
                  value={revNotes}
                  onChange={(e) => setRevNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {revSimError && (
                <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-3 text-xs font-semibold text-rose-800">
                  {revSimError}
                </div>
              )}

              {revSim && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <MarginGuardBadge
                    effectiveMarginBps={revSim.effective_margin_bps}
                    minMarginBps={revSim.min_margin_bps}
                    targetMarginBps={revSim.target_margin_bps}
                    isMarginAllowed={revSim.is_margin_allowed}
                    marginHealth={revSim.margin_health}
                    minAllowedPriceCents={revSim.min_allowed_price_cents}
                  />
                  <div className="flex flex-col justify-center rounded-md border border-slate-200 bg-zinc-100/70 px-4 py-3 text-sm tabular-nums">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>Teto de desconto:</span>
                      <strong>{formatCentsToBRL(revSim.max_discount_cents)}</strong>
                    </div>
                    <div className="mt-1 flex justify-between font-mono font-bold text-obsidian">
                      <span>Novo Valor Final:</span>
                      <span>{formatCentsToBRL(revSim.total_final_cents)}</span>
                    </div>
                  </div>
                </div>
              )}

              {revSubmitError && (
                <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-3 text-xs font-semibold text-rose-800">
                  {revSubmitError}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRevisionEditor(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-zinc-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={revSubmitting || !revSim || !revSim.is_margin_allowed}
                  className="rounded-md bg-obsidian px-4 py-2 text-xs font-bold text-ice transition hover:bg-graphite disabled:opacity-50"
                >
                  {revSubmitting
                    ? "Gravando Revisão..."
                    : `Salvar Revisão v${quote.revision_number + 1}`}
                </button>
              </div>
            </form>
          )}

          {/* Lista de Revisões */}
          <div className="space-y-3">
            {[...revisions]
              .sort((a, b) => b.revision_number - a.revision_number)
              .map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-md border border-slate-200 bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-sm bg-obsidian px-2 py-0.5 font-mono text-xs font-bold text-ice">
                          v{rev.revision_number}
                        </span>
                        {rev.revision_number === quote.revision_number && (
                          <span className="rounded-sm border border-slate-300 bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold text-obsidian">
                            VERSÃO ATUAL
                          </span>
                        )}
                        <span className="text-sm font-bold text-slate-900">
                          {rev.change_reason}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Por <strong>{rev.created_by_name}</strong> em{" "}
                        <span className="tabular-nums">
                          {formatDateTimeBR(rev.created_at)}
                        </span>
                      </p>
                    </div>

                    <div className="text-right tabular-nums">
                      <p className="font-mono text-base font-bold text-obsidian tabular-nums">
                        {formatCentsToBRL(rev.total_final_cents)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Desconto: {formatCentsToBRL(rev.discount_cents)}
                        {isAdmin &&
                        typeof rev.effective_margin_bps === "number"
                          ? ` · Margem: ${formatBpsToPercent(rev.effective_margin_bps)}`
                          : ""}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {rev.items_snapshot.map((it, idx) => (
                      <div
                        key={`rev-${rev.id}-item-${idx}`}
                        className="flex items-center justify-between rounded-sm border border-slate-200/80 bg-zinc-100/70 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {it.item_label}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatDimensionsMm(
                              it.width_mm,
                              it.height_mm,
                              it.depth_mm
                            )}{" "}
                            · Qtd {it.quantity}
                          </p>
                        </div>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatCentsToBRL(it.line_total_suggested_cents)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {activeTab === "bom" && isAdmin && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Custo Direto Congelado
              </span>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {formatCentsToBRL(quote.total_direct_cost_cents ?? 0)}
              </p>
              <span className="text-xs text-slate-500">
                Protegido contra reajustes futuros
              </span>
            </div>
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Receita Final
              </span>
              <p className="mt-1 font-mono text-xl font-bold text-obsidian tabular-nums">
                {formatCentsToBRL(quote.total_final_cents)}
              </p>
              <span className="text-xs text-slate-500">
                Diferença bruta:{" "}
                {formatCentsToBRL(
                  quote.total_final_cents - (quote.total_direct_cost_cents ?? 0)
                )}
              </span>
            </div>
            <MarginGuardBadge
              effectiveMarginBps={quote.effective_margin_bps}
              minMarginBps={quote.min_margin_bps}
              isMarginAllowed={
                (quote.effective_margin_bps ?? 0) >= (quote.min_margin_bps ?? 0)
              }
              marginHealth={quote.margin_health}
              minAllowedPriceCents={quote.min_allowed_price_cents}
            />
          </div>

          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            <div className="border-b border-steel/40 bg-obsidian px-5 py-3 text-ice">
              <h2 className="font-display text-sm font-bold">
                Mapa Consolidado de Insumos (Separação & Compras)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-zinc-100/90 text-xs font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Código</th>
                    <th className="px-5 py-3">Insumo</th>
                    <th className="px-5 py-3 text-right">Qtd Líquida</th>
                    <th className="px-5 py-3 text-right">Qtd Bruta (+Perda)</th>
                    <th className="px-5 py-3 text-right">Custo Unit. Congelado</th>
                    <th className="px-5 py-3 text-right">Custo Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(quote.bom_summary ?? []).map((line) => (
                    <tr key={line.material_code}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-700">
                        {line.material_code}
                      </td>
                      <td className="px-5 py-3 text-slate-900">
                        {line.material_name}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                        {formatMilliQty(line.net_qty_milli, line.unit_type)}
                      </td>
                      <td className="px-5 py-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatMilliQty(line.gross_qty_milli, line.unit_type)}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                        {formatCentsToBRL(line.unit_cost_snapshot_cents)} /{" "}
                        {getUnitLabel(line.unit_type)}
                      </td>
                      <td className="px-5 py-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatCentsToBRL(line.total_cost_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            {quote.items.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-md border border-slate-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {item.item_label} — {item.template_name}
                    </h3>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Medidas:{" "}
                      {formatDimensionsMm(
                        item.width_mm,
                        item.height_mm,
                        item.depth_mm
                      )}{" "}
                      · Qtd: {item.quantity}
                    </p>
                  </div>
                  {typeof item.unit_direct_cost_cents === "number" && (
                    <div className="text-right text-xs tabular-nums">
                      <span className="text-slate-500">Custo Direto Unit.: </span>
                      <strong className="text-slate-900">
                        {formatCentsToBRL(item.unit_direct_cost_cents)}
                      </strong>
                    </div>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-slate-500">
                      <tr>
                        <th className="px-5 py-2">Código</th>
                        <th className="px-5 py-2">Insumo</th>
                        <th className="px-5 py-2 text-right">Líquido</th>
                        <th className="px-5 py-2 text-right">Bruto c/ Perda</th>
                        <th className="px-5 py-2 text-right">Custo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(item.costs ?? []).map((cost) => (
                        <tr key={cost.material_code}>
                          <td className="px-5 py-2 font-mono text-slate-600">
                            {cost.material_code}
                          </td>
                          <td className="px-5 py-2 text-slate-900">
                            {cost.material_name}
                          </td>
                          <td className="px-5 py-2 text-right tabular-nums">
                            {formatMilliQty(cost.net_qty_milli, cost.unit_type)}
                          </td>
                          <td className="px-5 py-2 text-right font-semibold tabular-nums">
                            {formatMilliQty(cost.gross_qty_milli, cost.unit_type)}
                          </td>
                          <td className="px-5 py-2 text-right font-semibold tabular-nums">
                            {formatCentsToBRL(cost.total_cost_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "cutting" && isAdmin && (
        <div>
          {loadingCutting && !cuttingPlan ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Calculando plano de corte 2D guilhotinado...
            </div>
          ) : cuttingPlan ? (
            <CuttingPlanViewer
              plan={cuttingPlan}
              loading={loadingCutting}
              onParamsChange={(kerf, rot) => void loadCuttingPlan(kerf, rot)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
