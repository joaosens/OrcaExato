"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { ProductTemplate, SimulatedQuoteItem } from "@/lib/api";
import {
  formatCentsToBRL,
  formatDimensionsMm,
  getNicheLabel,
} from "@/lib/formatters";

export interface DraftQuoteItem {
  key: string;
  template_id: number;
  item_label: string;
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  quantity: number;
}

interface ParametricConfiguratorProps {
  templates: ProductTemplate[];
  items: DraftQuoteItem[];
  simulatedItems?: SimulatedQuoteItem[];
  hideCosts?: boolean;
  onChange: (items: DraftQuoteItem[]) => void;
}

export function ParametricConfigurator({
  templates,
  items,
  simulatedItems,
  hideCosts = false,
  onChange,
}: ParametricConfiguratorProps) {
  const templatesMap = new Map<number, ProductTemplate>();
  for (const tpl of templates) {
    templatesMap.set(tpl.id, tpl);
  }

  const handleUpdate = (
    key: string,
    patch: Partial<DraftQuoteItem>
  ) => {
    onChange(
      items.map((item) => {
        if (item.key !== key) return item;
        const next = { ...item, ...patch };
        if (patch.template_id !== undefined) {
          const tpl = templatesMap.get(patch.template_id);
          if (tpl) {
            next.width_mm = Math.min(
              Math.max(next.width_mm, tpl.min_width_mm),
              tpl.max_width_mm
            );
            next.height_mm = Math.min(
              Math.max(next.height_mm, tpl.min_height_mm),
              tpl.max_height_mm
            );
            next.depth_mm = tpl.allow_depth
              ? next.depth_mm > 0
                ? next.depth_mm
                : 550
              : 0;
          }
        }
        return next;
      })
    );
  };

  const handleAddItem = () => {
    const firstTpl = templates[0];
    if (!firstTpl) return;
    const newItem: DraftQuoteItem = {
      key: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      template_id: firstTpl.id,
      item_label: `${firstTpl.name} #${items.length + 1}`,
      width_mm: Math.max(1200, firstTpl.min_width_mm),
      height_mm: Math.max(2000, firstTpl.min_height_mm),
      depth_mm: firstTpl.allow_depth ? 550 : 0,
      quantity: 1,
    };
    onChange([...items, newItem]);
  };

  const handleRemove = (key: string) => {
    if (items.length <= 1) return;
    onChange(items.filter((item) => item.key !== key));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-obsidian">
            Itens Sob Medida (Milímetros)
          </h2>
          <p className="text-xs text-slate-500">
            {hideCosts
              ? "Informe as medidas exatas em mm para cálculo automático do preço comercial."
              : "Informe as medidas exatas em mm para explosão automática da BOM e custo direto."}
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddItem}
          disabled={templates.length === 0}
          className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3 py-2 text-xs font-semibold text-ice transition hover:bg-graphite disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Adicionar Item
        </button>
      </div>

      {items.map((item, idx) => {
        const tpl = templatesMap.get(item.template_id);
        const simItem = simulatedItems?.[idx];
        const widthError =
          tpl && (item.width_mm < tpl.min_width_mm || item.width_mm > tpl.max_width_mm);
        const heightError =
          tpl && (item.height_mm < tpl.min_height_mm || item.height_mm > tpl.max_height_mm);
        const depthError = tpl?.allow_depth && item.depth_mm <= 0;

        return (
          <div
            key={item.key}
            className="rounded-md border border-slate-200 bg-white p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-sm bg-obsidian font-mono text-xs font-bold text-ice tabular-nums">
                  {idx + 1}
                </span>
                <span className="text-sm font-semibold text-slate-800">
                  {item.item_label || "Item sem nome"}
                </span>
                {tpl && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {getNicheLabel(tpl.niche)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {simItem && (
                  <div className="text-right">
                    <span className="block text-[11px] text-slate-500">
                      Preço Sugerido Linha
                    </span>
                    <span className="font-mono text-sm font-bold text-obsidian tabular-nums">
                      {formatCentsToBRL(simItem.line_total_suggested_cents)}
                    </span>
                  </div>
                )}
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemove(item.key)}
                    className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"
                    title="Remover item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Produto Paramétrico (Template)
                </label>
                <select
                  value={item.template_id}
                  onChange={(e) =>
                    handleUpdate(item.key, {
                      template_id: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({getNicheLabel(t.niche)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Ambiente / Identificação do Item
                </label>
                <input
                  type="text"
                  value={item.item_label}
                  onChange={(e) =>
                    handleUpdate(item.key, { item_label: e.target.value })
                  }
                  placeholder="Ex: Suíte Casal - Box Frontal"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Largura (mm)
                </label>
                <input
                  type="number"
                  step={1}
                  min={tpl?.min_width_mm ?? 50}
                  max={tpl?.max_width_mm ?? 20000}
                  value={item.width_mm}
                  onChange={(e) =>
                    handleUpdate(item.key, {
                      width_mm: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                    })
                  }
                  className={`w-full rounded-md border px-3 py-2 font-mono text-sm tabular-nums focus:outline-none focus:ring-1 ${
                    widthError
                      ? "border-rose-400 bg-rose-50/75 focus:ring-rose-300"
                      : "border-slate-300 focus:border-obsidian focus:ring-obsidian"
                  }`}
                />
                {tpl && (
                  <span className="mt-0.5 block text-[11px] text-slate-400 tabular-nums">
                    {tpl.min_width_mm}–{tpl.max_width_mm} mm
                  </span>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Altura (mm)
                </label>
                <input
                  type="number"
                  step={1}
                  min={tpl?.min_height_mm ?? 50}
                  max={tpl?.max_height_mm ?? 20000}
                  value={item.height_mm}
                  onChange={(e) =>
                    handleUpdate(item.key, {
                      height_mm: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                    })
                  }
                  className={`w-full rounded-md border px-3 py-2 font-mono text-sm tabular-nums focus:outline-none focus:ring-1 ${
                    heightError
                      ? "border-rose-400 bg-rose-50/75 focus:ring-rose-300"
                      : "border-slate-300 focus:border-obsidian focus:ring-obsidian"
                  }`}
                />
                {tpl && (
                  <span className="mt-0.5 block text-[11px] text-slate-400 tabular-nums">
                    {tpl.min_height_mm}–{tpl.max_height_mm} mm
                  </span>
                )}
              </div>

              {tpl?.allow_depth && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Profundidade (mm)
                  </label>
                  <input
                    type="number"
                    step={1}
                    min={100}
                    max={2500}
                    value={item.depth_mm}
                    onChange={(e) =>
                      handleUpdate(item.key, {
                        depth_mm: Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                      })
                    }
                    className={`w-full rounded-md border px-3 py-2 font-mono text-sm tabular-nums focus:outline-none focus:ring-1 ${
                      depthError
                        ? "border-rose-400 bg-rose-50/75 focus:ring-rose-300"
                        : "border-slate-300 focus:border-obsidian focus:ring-obsidian"
                    }`}
                  />
                  <span className="mt-0.5 block text-[11px] text-slate-400">
                    Obrigatória (&gt; 0 mm)
                  </span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Quantidade
                </label>
                <input
                  type="number"
                  step={1}
                  min={1}
                  max={500}
                  value={item.quantity}
                  onChange={(e) =>
                    handleUpdate(item.key, {
                      quantity: Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
                <span className="mt-0.5 block text-[11px] text-slate-400 tabular-nums">
                  {formatDimensionsMm(item.width_mm, item.height_mm, item.depth_mm)}
                </span>
              </div>
            </div>

            {simItem && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-slate-200/80 bg-zinc-100/70 px-3 py-2 font-mono text-xs text-slate-600 tabular-nums">
                {!hideCosts && typeof simItem.unit_direct_cost_cents === "number" && (
                  <span>
                    Custo Direto Unit.:{" "}
                    <strong className="text-slate-800">
                      {formatCentsToBRL(simItem.unit_direct_cost_cents)}
                    </strong>
                  </span>
                )}
                <span>
                  Unit. Sugerido:{" "}
                  <strong className="text-slate-900">
                    {formatCentsToBRL(simItem.unit_suggested_price_cents)}
                  </strong>
                </span>
                {!hideCosts && simItem.bom_lines && (
                  <span>{simItem.bom_lines.length} insumos na BOM</span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
