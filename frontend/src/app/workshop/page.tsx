"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileSpreadsheet, RefreshCw, Scissors, Wrench } from "lucide-react";
import { QuoteStatusPill } from "@/components/QuoteStatusPill";
import { usePaywallModal } from "@/components/PaywallModalContext";
import { api, WorkshopOrderSummary } from "@/lib/api";
import { formatDateTimeBR } from "@/lib/formatters";

export default function WorkshopOrdersPage() {
  const { downloadPdfWithPaywall } = usePaywallModal();
  const [orders, setOrders] = useState<WorkshopOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listWorkshopOrders();
      setOrders(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar ordens da oficina."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-amber-600" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-obsidian">
              Painel da Oficina & Corte 2D
            </h1>
          </div>
          <p className="text-sm text-slate-500">
            Ordens de fabricação físicas, lista de separação e otimização de corte sem valores comerciais.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-zinc-100"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Atualizar
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="border-b border-steel/40 bg-obsidian px-5 py-3.5 text-ice">
          <h2 className="font-display text-sm font-bold">
            Ordens de Produção Ativas ({orders.length})
          </h2>
        </div>

        {loading && orders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Carregando ordens de produção...
          </div>
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhuma ordem de produção disponível neste tenant.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-zinc-100/90 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-5 py-3">Ordem / Rev.</th>
                  <th className="px-5 py-3">Cliente / Obra</th>
                  <th className="px-5 py-3">Situação</th>
                  <th className="px-5 py-3 text-right">Itens</th>
                  <th className="px-5 py-3">Observações Técnicas</th>
                  <th className="px-5 py-3">Emissão</th>
                  <th className="px-5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-bold text-slate-900 tabular-nums">
                      <Link
                        href={`/workshop/${order.id}`}
                        className="font-mono font-semibold text-obsidian hover:underline"
                      >
                        {order.quote_number}
                      </Link>
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        v{order.revision_number}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {order.customer_name}
                    </td>
                    <td className="px-5 py-3.5">
                      <QuoteStatusPill status={order.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-700 tabular-nums">
                      {order.items_count}
                    </td>
                    <td className="max-w-xs truncate px-5 py-3.5 text-xs text-slate-500">
                      {order.notes || "-"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                      {formatDateTimeBR(order.created_at)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadPdfWithPaywall(
                              order.id,
                              "bom",
                              order.quote_number
                            ).catch((err) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Erro ao baixar PDF da oficina."
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600" />
                          <span>PDF Oficina</span>
                        </button>
                        <Link
                          href={`/workshop/${order.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-obsidian px-2.5 py-1 text-xs font-semibold text-ice transition hover:bg-graphite"
                        >
                          <Scissors className="h-3 w-3" />
                          <span>Plano de Corte</span>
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
