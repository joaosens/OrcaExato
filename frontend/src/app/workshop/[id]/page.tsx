"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileSpreadsheet, Package, Scissors } from "lucide-react";
import { CuttingPlanViewer } from "@/components/CuttingPlanViewer";
import { QuoteStatusPill } from "@/components/QuoteStatusPill";
import { api, WorkshopOrderDetail } from "@/lib/api";
import {
  formatDateTimeBR,
  formatDimensionsMm,
  formatMilliQty,
} from "@/lib/formatters";

export default function WorkshopOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const quoteId = params.id;

  const [order, setOrder] = useState<WorkshopOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingPlan, setRefreshingPlan] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = async (kerfMm = 4, allowRotation = true, isPlanOnly = false) => {
    if (isPlanOnly) {
      setRefreshingPlan(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await api.getWorkshopOrder(quoteId, kerfMm, allowRotation);
      setOrder(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar ordem de produção."
      );
    } finally {
      setLoading(false);
      setRefreshingPlan(false);
    }
  };

  useEffect(() => {
    void loadOrder(4, true, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Carregando ordem de produção e calculando plano de corte 2D...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error ?? "Ordem de produção não encontrada."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/workshop"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar às Ordens da Oficina
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              Ordem {order.quote_number}
            </h1>
            <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-800">
              v{order.revision_number}
            </span>
            <QuoteStatusPill status={order.status} />
          </div>
          <p className="text-sm text-slate-600">
            Cliente: <strong className="text-slate-900">{order.customer_name}</strong> ·
            Emitido em {formatDateTimeBR(order.created_at)}
          </p>
        </div>

        <a
          href={api.getBomPdfUrl(order.id)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-slate-800"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Baixar Ordem de Produção (PDF)
        </a>
      </div>

      {order.notes && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
          <strong className="font-bold uppercase tracking-wider">Observações: </strong>
          {order.notes}
        </div>
      )}

      {/* Mapa Consolidado Físico (SEM preços ou custos) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-900 px-5 py-3 text-white">
          <Package className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-bold">
            Mapa Físico de Separação de Insumos (Sem Custos)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Código</th>
                <th className="px-5 py-3">Material / Mão de Obra</th>
                <th className="px-5 py-3 text-right">Líquido</th>
                <th className="px-5 py-3 text-right">Bruto a Separar (+Perda)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.bom_summary.map((line) => (
                <tr key={line.material_code}>
                  <td className="px-5 py-3 font-mono text-xs font-bold text-slate-700">
                    {line.material_code}
                  </td>
                  <td className="px-5 py-3 text-slate-900">{line.material_name}</td>
                  <td className="px-5 py-3 text-right text-slate-600 tabular-nums">
                    {formatMilliQty(line.net_qty_milli, line.unit_type)}
                  </td>
                  <td className="px-5 py-3 text-right font-extrabold text-slate-900 tabular-nums">
                    {formatMilliQty(line.gross_qty_milli, line.unit_type)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Itens Físicos */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Peças e Medidas de Fabricação ({order.items.length})
        </h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {order.items.map((item, idx) => (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-sm font-bold text-slate-900">
                  #{idx + 1} {item.item_label}
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {item.template_name} ·{" "}
                  <strong className="font-mono">
                    {formatDimensionsMm(item.width_mm, item.height_mm, item.depth_mm)}
                  </strong>{" "}
                  · Qtd: <strong>{item.quantity}</strong>
                </p>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {item.materials.map((mat) => (
                  <div
                    key={mat.material_code}
                    className="flex items-center justify-between px-4 py-2"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-700">
                        {mat.material_code}
                      </span>{" "}
                      <span className="text-slate-600">{mat.material_name}</span>
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatMilliQty(mat.gross_qty_milli, mat.unit_type)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Plano de Corte 2D */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Scissors className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">
            Plano de Corte 2D Guilhotinado (Chapas & Vidros)
          </h2>
        </div>
        <CuttingPlanViewer
          plan={order.cutting_plan}
          loading={refreshingPlan}
          onParamsChange={(kerf, rot) => void loadOrder(kerf, rot, true)}
        />
      </section>
    </div>
  );
}
