"use client";

import React, { useEffect, useState } from "react";
import { Layers, RotateCw, Scissors } from "lucide-react";
import { CuttingPlan } from "@/lib/api";
import { formatBpsToPercent } from "@/lib/formatters";

const PIECE_PALETTE = [
  { fill: "#dbeafe", stroke: "#1d4ed8", text: "#1e3a8a" },
  { fill: "#dcfce7", stroke: "#15803d", text: "#14532d" },
  { fill: "#fef3c7", stroke: "#b45309", text: "#78350f" },
  { fill: "#ede9fe", stroke: "#6d28d9", text: "#4c1d95" },
  { fill: "#fce7f3", stroke: "#be185d", text: "#831843" },
  { fill: "#cffafe", stroke: "#0e7490", text: "#164e63" },
];

interface CuttingPlanViewerProps {
  plan: CuttingPlan;
  onParamsChange?: (kerfMm: number, allowRotation: boolean) => void;
  loading?: boolean;
}

export function CuttingPlanViewer({
  plan,
  onParamsChange,
  loading = false,
}: CuttingPlanViewerProps) {
  const [selectedMaterialCode, setSelectedMaterialCode] = useState<string>(
    plan.material_plans[0]?.material_code ?? ""
  );
  const [selectedSheetIdx, setSelectedSheetIdx] = useState<number>(0);

  useEffect(() => {
    if (
      plan.material_plans.length > 0 &&
      !plan.material_plans.some((m) => m.material_code === selectedMaterialCode)
    ) {
      setSelectedMaterialCode(plan.material_plans[0].material_code);
      setSelectedSheetIdx(0);
    }
  }, [plan, selectedMaterialCode]);

  if (plan.material_plans.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Este orçamento não utiliza chapas ou vidros em m² para geração de plano de corte 2D.
      </div>
    );
  }

  const activeMat =
    plan.material_plans.find((m) => m.material_code === selectedMaterialCode) ??
    plan.material_plans[0];
  const safeSheetIdx = Math.min(selectedSheetIdx, activeMat.sheets.length - 1);
  const activeSheet = activeMat.sheets[safeSheetIdx];

  return (
    <div className="space-y-5">
      {/* KPIs Consolidados */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total de Chapas
          </span>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {plan.total_sheets}
          </p>
          <span className="text-xs text-slate-500 tabular-nums">
            {plan.total_pieces} peças alocadas
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Aproveitamento Geral
          </span>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {formatBpsToPercent(plan.overall_utilization_bps)}
          </p>
          <span className="text-xs text-slate-500">Área útil cortada</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Perda / Retalho
          </span>
          <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
            {formatBpsToPercent(plan.overall_waste_bps)}
          </p>
          <span className="text-xs text-slate-500">Sobra após guilhotina</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Parâmetros de Serra
          </span>
          <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
            {plan.kerf_mm} mm
          </p>
          <span className="text-xs text-slate-500">
            {plan.allow_rotation ? "Rotação 90° ativa" : "Sem rotação (veio fixo)"}
          </span>
        </div>
      </div>

      {/* Controles de Serra & Rotação + Seleção de Material */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {plan.material_plans.map((mp) => {
            const active = mp.material_code === activeMat.material_code;
            return (
              <button
                key={mp.material_code}
                type="button"
                onClick={() => {
                  setSelectedMaterialCode(mp.material_code);
                  setSelectedSheetIdx(0);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{mp.material_code}</span>
                <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] tabular-nums">
                  {mp.total_sheets} ch · {formatBpsToPercent(mp.utilization_bps)}
                </span>
              </button>
            );
          })}
        </div>

        {onParamsChange && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Scissors className="h-3.5 w-3.5 text-slate-500" />
              <span>Serra (kerf mm):</span>
              <input
                type="number"
                min={0}
                max={25}
                value={plan.kerf_mm}
                disabled={loading}
                onChange={(e) =>
                  onParamsChange(
                    Math.min(25, Math.max(0, Math.trunc(Number(e.target.value) || 0))),
                    plan.allow_rotation
                  )
                }
                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-right text-xs font-bold tabular-nums"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={plan.allow_rotation}
                disabled={loading}
                onChange={(e) => onParamsChange(plan.kerf_mm, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <RotateCw className="h-3.5 w-3.5 text-slate-500" />
              <span>Permitir Rotação 90°</span>
            </label>
          </div>
        )}
      </div>

      {/* Seletor de Chapas do Material */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {activeMat.material_code} — {activeMat.material_name}
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              Chapa padrão: {activeMat.sheet_width_mm} × {activeMat.sheet_height_mm} mm
              · Aproveitamento do material:{" "}
              <strong className="text-emerald-700">
                {formatBpsToPercent(activeMat.utilization_bps)}
              </strong>{" "}
              · Perda:{" "}
              <strong className="text-amber-700">
                {formatBpsToPercent(activeMat.waste_bps)}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeMat.sheets.map((sh, idx) => (
              <button
                key={sh.sheet_index}
                type="button"
                onClick={() => setSelectedSheetIdx(idx)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold tabular-nums transition ${
                  idx === safeSheetIdx
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Chapa #{sh.sheet_index} ({formatBpsToPercent(sh.utilization_bps)})
              </button>
            ))}
          </div>
        </div>

        {/* Visualizador SVG 2D Proporcional */}
        <div className="overflow-hidden rounded-xl border-2 border-slate-800 bg-slate-100 p-2">
          <svg
            viewBox={`0 0 ${activeSheet.sheet_width_mm} ${activeSheet.sheet_height_mm}`}
            className="h-auto max-h-[460px] w-full bg-white"
            role="img"
            aria-label={`Chapa ${activeSheet.sheet_index} de ${activeMat.material_code}`}
          >
            {/* Fundo da Chapa */}
            <rect
              x={0}
              y={0}
              width={activeSheet.sheet_width_mm}
              height={activeSheet.sheet_height_mm}
              fill="#f8fafc"
              stroke="#0f172a"
              strokeWidth={6}
            />

            {/* Retalhos (Offcuts) */}
            {activeSheet.offcuts.map((off, oIdx) => (
              <g key={`offcut-${oIdx}`}>
                <rect
                  x={off.x_mm}
                  y={off.y_mm}
                  width={off.w_mm}
                  height={off.h_mm}
                  fill="#f1f5f9"
                  stroke="#94a3b8"
                  strokeWidth={3}
                  strokeDasharray="16 10"
                />
                {off.w_mm >= 320 && off.h_mm >= 160 && (
                  <text
                    x={off.x_mm + off.w_mm / 2}
                    y={off.y_mm + off.h_mm / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#64748b"
                    fontSize={Math.max(32, Math.min(54, Math.floor(Math.min(off.w_mm, off.h_mm) / 6)))}
                    fontFamily="monospace"
                  >
                    Retalho {off.w_mm}×{off.h_mm}
                  </text>
                )}
              </g>
            ))}

            {/* Peças Cortadas */}
            {activeSheet.placements.map((pl, pIdx) => {
              const color = PIECE_PALETTE[pIdx % PIECE_PALETTE.length];
              const fontSize = Math.max(
                36,
                Math.min(68, Math.floor(Math.min(pl.w_mm, pl.h_mm) / 7))
              );
              const showText = pl.w_mm >= 220 && pl.h_mm >= 140;
              return (
                <g key={pl.piece_id}>
                  <rect
                    x={pl.x_mm}
                    y={pl.y_mm}
                    width={pl.w_mm}
                    height={pl.h_mm}
                    fill={color.fill}
                    stroke={color.stroke}
                    strokeWidth={5}
                  />
                  {showText && (
                    <>
                      <text
                        x={pl.x_mm + pl.w_mm / 2}
                        y={pl.y_mm + pl.h_mm / 2 - fontSize * 0.55}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={color.text}
                        fontWeight="bold"
                        fontSize={fontSize}
                      >
                        {pl.label}
                        {pl.rotated ? " (90°)" : ""}
                      </text>
                      <text
                        x={pl.x_mm + pl.w_mm / 2}
                        y={pl.y_mm + pl.h_mm / 2 + fontSize * 0.65}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={color.text}
                        fontSize={Math.max(28, Math.floor(fontSize * 0.85))}
                        fontFamily="monospace"
                      >
                        {pl.w_mm} × {pl.h_mm} mm
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Tabela de Peças da Chapa Atual + Retalhos */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="overflow-hidden rounded-lg border border-slate-200 lg:col-span-8">
            <div className="bg-slate-50 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-600">
              Peças na Chapa #{activeSheet.sheet_index} ({activeSheet.placements.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2">Peça</th>
                    <th className="px-3.5 py-2">Item do Pedido</th>
                    <th className="px-3.5 py-2">Corte (mm)</th>
                    <th className="px-3.5 py-2">Posição (X, Y)</th>
                    <th className="px-3.5 py-2">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSheet.placements.map((pl) => (
                    <tr key={pl.piece_id}>
                      <td className="px-3.5 py-2 font-semibold text-slate-900">
                        {pl.label}
                      </td>
                      <td className="px-3.5 py-2 text-slate-600">{pl.item_label}</td>
                      <td className="px-3.5 py-2 font-mono tabular-nums">
                        {pl.w_mm} × {pl.h_mm}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-slate-500 tabular-nums">
                        ({pl.x_mm}, {pl.y_mm})
                      </td>
                      <td className="px-3.5 py-2">
                        <div className="flex flex-wrap gap-1">
                          {pl.rotated && (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                              90°
                            </span>
                          )}
                          {pl.was_split && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Subdividida
                            </span>
                          )}
                          {!pl.rotated && !pl.was_split && (
                            <span className="text-[10px] text-slate-400">Normal</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 lg:col-span-4">
            <div className="bg-slate-50 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-600">
              Retalhos Aproveitáveis ({activeSheet.offcuts.length})
            </div>
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs">
              {activeSheet.offcuts.length === 0 ? (
                <p className="p-3.5 text-slate-400">Sem retalhos relevantes.</p>
              ) : (
                activeSheet.offcuts.map((off, idx) => (
                  <div
                    key={`off-row-${idx}`}
                    className="flex items-center justify-between px-3.5 py-2 tabular-nums"
                  >
                    <span className="font-mono font-semibold text-slate-700">
                      {off.w_mm} × {off.h_mm} mm
                    </span>
                    <span className="text-slate-500">
                      {(off.area_mm2 / 1_000_000).toFixed(2).replace(".", ",")} m²
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
