"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Percent,
  Plus,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { QuoteStatusPill } from "@/components/QuoteStatusPill";
import { usePaywallModal } from "@/components/PaywallModalContext";
import { api, getStoredSession, QuoteListResponse, UserRole } from "@/lib/api";
import {
  formatBpsToPercent,
  formatCentsToBRL,
  formatDateBR,
} from "@/lib/formatters";

export default function DashboardPage() {
  const { downloadPdfWithPaywall } = usePaywallModal();
  const [data, setData] = useState<QuoteListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>("ADMIN");

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const session = getStoredSession();
      if (session?.user?.role) {
        setRole(session.user.role);
        if (session.user.role === "OFICINA") {
          return;
        }
      }
      const res = await api.listQuotes();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao carregar dados do dashboard."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const isAdmin = role === "ADMIN";

  const handleCopyPublicLink = async (token: string) => {
    const url = `${window.location.origin}/p/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      window.prompt("Copie o link público de aprovação:", url);
    }
  };

  const metrics = data?.metrics ?? {
    open_pipeline_cents: 0,
    approved_total_cents: 0,
    conversion_rate_bps: 0,
    average_margin_bps: 0,
    total_quotes: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-obsidian">
            Dashboard Comercial
          </h1>
          <p className="text-sm text-slate-500">
            {isAdmin
              ? "Acompanhe pipeline, aprovações de clientes e saúde das margens em tempo real."
              : "Acompanhe seu pipeline de propostas, descontos liberados e aprovações."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/landing"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-zinc-100"
          >
            Landing &amp; Simulador Público
          </Link>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-zinc-100"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
          <Link
            href="/quotes/new"
            className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-4 py-2 text-sm font-semibold text-ice transition hover:bg-graphite"
          >
            <Plus className="h-4 w-4" />
            Novo Orçamento CPQ
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-4 text-sm text-rose-800">
          <p className="font-semibold">Falha ao conectar com a API:</p>
          <p className="mt-1">{error}</p>
        </div>
      )}

      {/* KPIs no topo */}
      <section
        className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
          isAdmin ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        <div className="rounded-md border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pipeline em Aberto
            </span>
            <Wallet className="h-4 w-4 text-obsidian" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatCentsToBRL(metrics.open_pipeline_cents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Propostas em rascunho ou enviadas
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Aprovado
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {formatCentsToBRL(metrics.approved_total_cents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pedidos confirmados por clientes
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Taxa de Conversão
            </span>
            <Percent className="h-4 w-4 text-obsidian" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatBpsToPercent(metrics.conversion_rate_bps)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Base de {metrics.total_quotes} orçamentos emitidos
          </p>
        </div>

        {isAdmin && typeof metrics.average_margin_bps === "number" && (
          <div className="rounded-md border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Margem Líquida Média
              </span>
              <TrendingUp className="h-4 w-4 text-slate-700" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatBpsToPercent(metrics.average_margin_bps)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Após custos diretos, imposto e comissão
            </p>
          </div>
        )}
      </section>

      {/* Lista de Orçamentos Recentes */}
      <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-obsidian">
              Orçamentos Recentes
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? "Acesse revisões, baixe o PDF do cliente, Ordem de Produção ou copie o link de aprovação."
                : "Acesse detalhes, revisões comerciais, baixe o PDF do cliente ou copie o link de aprovação."}
            </p>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Carregando orçamentos...
          </div>
        ) : !data || data.quotes.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-600">
              Nenhum orçamento cadastrado ainda.
            </p>
            <Link
              href="/quotes/new"
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-obsidian px-4 py-2 text-xs font-semibold text-ice transition hover:bg-graphite"
            >
              <Plus className="h-4 w-4" />
              Criar Primeiro Orçamento
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-zinc-100/90 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Código</th>
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-5 py-3">Situação</th>
                  <th className="px-5 py-3 text-right">Valor Final</th>
                  {isAdmin && (
                    <th className="px-5 py-3 text-right">Margem Líq.</th>
                  )}
                  <th className="px-5 py-3">Validade</th>
                  <th className="px-5 py-3 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.quotes.map((quote) => (
                  <tr key={quote.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono font-semibold text-obsidian tabular-nums">
                      <Link href={`/quotes/${quote.id}`} className="hover:underline">
                        {quote.quote_number}
                      </Link>
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        v{quote.revision_number}
                      </span>
                      <span className="block text-[11px] font-normal text-slate-400">
                        {quote.items_count}{" "}
                        {quote.items_count === 1 ? "item" : "itens"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {quote.customer_name}
                      </p>
                      <p className="text-xs text-slate-500">{quote.customer_phone}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <QuoteStatusPill status={quote.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                      {formatCentsToBRL(quote.total_final_cents)}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                        {typeof quote.effective_margin_bps === "number"
                          ? formatBpsToPercent(quote.effective_margin_bps)
                          : "-"}
                      </td>
                    )}
                    <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                      {formatDateBR(quote.valid_until)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadPdfWithPaywall(
                              quote.id,
                              "proposal",
                              quote.quote_number
                            ).catch((err) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Erro ao baixar PDF."
                              )
                            )
                          }
                          title="Baixar PDF Cliente"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <FileText className="h-3.5 w-3.5 text-obsidian" />
                          <span className="hidden xl:inline">PDF</span>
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
                                    : "Erro ao baixar PDF da oficina."
                                )
                              )
                            }
                            title="Ordem de Produção / Oficina"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Wrench className="h-3.5 w-3.5 text-slate-600" />
                            <span className="hidden xl:inline">Oficina</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopyPublicLink(quote.public_token)}
                          title="Copiar link público de aprovação"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {copiedToken === quote.public_token ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-slate-500" />
                              <span className="hidden xl:inline">Link</span>
                            </>
                          )}
                        </button>
                        <Link
                          href={`/quotes/${quote.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-obsidian px-2.5 py-1 text-xs font-semibold text-ice transition hover:bg-graphite"
                        >
                          <span>Abrir</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
