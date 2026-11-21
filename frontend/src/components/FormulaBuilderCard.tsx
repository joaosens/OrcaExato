"use client";

import React, { useState } from "react";
import { CheckCircle2, FlaskConical, Plus, Trash2, XCircle } from "lucide-react";
import {
  api,
  ApiError,
  Material,
  ProductTemplate,
  TemplateNiche,
  ValidateFormulaResponse,
} from "@/lib/api";
import { parsePercentToBps } from "@/lib/formatters";

interface DraftRule {
  key: string;
  material_id: number;
  quantity_formula: string;
  waste_percent_str: string;
  round_up_unit: boolean;
  testResult?: ValidateFormulaResponse | null;
  testing?: boolean;
}

interface FormulaBuilderCardProps {
  materials: Material[];
  onTemplateCreated: (template: ProductTemplate) => void;
}

export function FormulaBuilderCard({
  materials,
  onTemplateCreated,
}: FormulaBuilderCardProps) {
  const [name, setName] = useState("");
  const [niche, setNiche] = useState<TemplateNiche>("MARCENARIA");
  const [description, setDescription] = useState("");
  const [allowDepth, setAllowDepth] = useState(false);
  const [minWidthMm, setMinWidthMm] = useState(400);
  const [maxWidthMm, setMaxWidthMm] = useState(3000);
  const [minHeightMm, setMinHeightMm] = useState(400);
  const [maxHeightMm, setMaxHeightMm] = useState(2700);

  const [testWidthMm, setTestWidthMm] = useState(1200);
  const [testHeightMm, setTestHeightMm] = useState(2100);
  const [testDepthMm, setTestDepthMm] = useState(550);

  const [rules, setRules] = useState<DraftRule[]>(() => [
    {
      key: "rule-1",
      material_id: materials[0]?.id ?? 1,
      quantity_formula: "(largura_mm * altura_mm) / 1000000",
      waste_percent_str: "10,00",
      round_up_unit: false,
    },
  ]);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const materialsMap = new Map<number, Material>();
  for (const m of materials) {
    materialsMap.set(m.id, m);
  }

  const updateRule = (key: string, patch: Partial<DraftRule>) => {
    setRules((prev) =>
      prev.map((r) =>
        r.key === key ? { ...r, ...patch, testResult: patch.quantity_formula !== undefined ? null : r.testResult } : r
      )
    );
  };

  const addRule = () => {
    const defaultMat = materials[0];
    if (!defaultMat) return;
    setRules((prev) => [
      ...prev,
      {
        key: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        material_id: defaultMat.id,
        quantity_formula:
          defaultMat.unit_type === "UN"
            ? "ceil(altura_mm / 600) * 2"
            : "(largura_mm * altura_mm) / 1000000",
        waste_percent_str: defaultMat.unit_type === "UN" ? "0,00" : "10,00",
        round_up_unit: defaultMat.unit_type === "UN",
      },
    ]);
  };

  const removeRule = (key: string) => {
    if (rules.length <= 1) return;
    setRules((prev) => prev.filter((r) => r.key !== key));
  };

  const handleTestFormula = async (rule: DraftRule) => {
    const material = materialsMap.get(rule.material_id);
    updateRule(rule.key, { testing: true });
    try {
      const result = await api.validateFormula({
        quantity_formula: rule.quantity_formula,
        largura_mm: testWidthMm,
        altura_mm: testHeightMm,
        profundidade_mm: allowDepth ? testDepthMm : 0,
        quantidade: 1,
        waste_bps: parsePercentToBps(rule.waste_percent_str),
        round_up_unit: rule.round_up_unit,
        unit_type: material?.unit_type ?? "M2",
      });
      updateRule(rule.key, { testing: false, testResult: result });
    } catch (err) {
      updateRule(rule.key, {
        testing: false,
        testResult: {
          valid: false,
          net_qty_milli: null,
          gross_qty_milli: null,
          net_qty_formatted: null,
          gross_qty_formatted: null,
          error: err instanceof Error ? err.message : "Erro ao validar fórmula",
        },
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const created = await api.createTemplate({
        name,
        niche,
        description: description || `Produto paramétrico ${name}`,
        allow_depth: allowDepth,
        min_width_mm: minWidthMm,
        max_width_mm: maxWidthMm,
        min_height_mm: minHeightMm,
        max_height_mm: maxHeightMm,
        bom_rules: rules.map((r) => ({
          material_id: r.material_id,
          quantity_formula: r.quantity_formula,
          waste_bps: parsePercentToBps(r.waste_percent_str),
          round_up_unit: r.round_up_unit,
        })),
      });
      onTemplateCreated(created);
      setName("");
      setDescription("");
      setSuccessMsg(`Template "${created.name}" criado com sucesso!`);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Não foi possível criar o template.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-md border border-slate-200 bg-white p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Novo Template Paramétrico (Engenharia AST)
          </h3>
          <p className="text-xs text-slate-500">
            Variáveis disponíveis:{" "}
            <code className="rounded-sm bg-zinc-100 px-1 py-0.5 font-mono text-obsidian">
              largura_mm
            </code>
            ,{" "}
            <code className="rounded-sm bg-zinc-100 px-1 py-0.5 font-mono text-obsidian">
              altura_mm
            </code>
            ,{" "}
            <code className="rounded-sm bg-zinc-100 px-1 py-0.5 font-mono text-obsidian">
              profundidade_mm
            </code>{" "}
            | Funções:{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">
              ceil, floor, min, max, round
            </code>
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-md border border-rose-300/80 bg-rose-50/75 px-3 py-2 text-xs font-medium text-rose-800">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 rounded-md border border-emerald-300/80 bg-emerald-50/75 px-3 py-2 text-xs font-medium text-emerald-800">
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Nome do Produto
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Balcão Pia MDF 18mm 3 Gavetas"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Nicho
          </label>
          <select
            value={niche}
            onChange={(e) => setNiche(e.target.value as TemplateNiche)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
          >
            <option value="MARCENARIA">Marcenaria</option>
            <option value="VIDRACARIA">Vidraçaria</option>
            <option value="SERRALHERIA">Serralheria</option>
            <option value="GERAL">Geral</option>
          </select>
        </div>
      </div>

      <div className="mt-3">
        <label className="mb-1 block text-xs font-semibold text-slate-700">
          Descrição Técnica
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Especificação padrão para orçamento e produção"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Larg. Mín (mm)
          </label>
          <input
            type="number"
            value={minWidthMm}
            onChange={(e) => setMinWidthMm(Math.trunc(Number(e.target.value) || 0))}
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Larg. Máx (mm)
          </label>
          <input
            type="number"
            value={maxWidthMm}
            onChange={(e) => setMaxWidthMm(Math.trunc(Number(e.target.value) || 0))}
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Alt. Mín (mm)
          </label>
          <input
            type="number"
            value={minHeightMm}
            onChange={(e) => setMinHeightMm(Math.trunc(Number(e.target.value) || 0))}
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Alt. Máx (mm)
          </label>
          <input
            type="number"
            value={maxHeightMm}
            onChange={(e) => setMaxHeightMm(Math.trunc(Number(e.target.value) || 0))}
            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
          />
        </div>
        <div className="flex items-end pb-1.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={allowDepth}
              onChange={(e) => setAllowDepth(e.target.checked)}
              className="h-4 w-4 rounded-sm border-slate-300 text-obsidian"
            />
            Exige Profundidade
          </label>
        </div>
      </div>

      {/* Medidas de Bancada de Teste para validação ao vivo */}
      <div className="mt-4 rounded-md border border-slate-300 bg-zinc-100/70 p-3">
        <span className="mb-2 block text-xs font-bold text-obsidian">
          Bancada de Teste ao Vivo (medidas usadas no botão &quot;Testar Fórmula&quot;)
        </span>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-700">
              largura_mm
            </label>
            <input
              type="number"
              value={testWidthMm}
              onChange={(e) => setTestWidthMm(Math.trunc(Number(e.target.value) || 0))}
              className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-700">
              altura_mm
            </label>
            <input
              type="number"
              value={testHeightMm}
              onChange={(e) => setTestHeightMm(Math.trunc(Number(e.target.value) || 0))}
              className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-700">
              profundidade_mm
            </label>
            <input
              type="number"
              value={testDepthMm}
              onChange={(e) => setTestDepthMm(Math.trunc(Number(e.target.value) || 0))}
              className="w-full rounded-sm border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Regras de Consumo de Insumos (BOM)
          </h4>
          <button
            type="button"
            onClick={addRule}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-zinc-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar Insumo
          </button>
        </div>

        {rules.map((rule) => {
          const mat = materialsMap.get(rule.material_id);
          return (
            <div
              key={rule.key}
              className="rounded-md border border-slate-200 bg-zinc-100/60 p-3"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Insumo
                  </label>
                  <select
                    value={rule.material_id}
                    onChange={(e) =>
                      updateRule(rule.key, {
                        material_id: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} — {m.name} ({m.unit_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Fórmula AST ({mat?.unit_type ?? "UN"})
                  </label>
                  <input
                    type="text"
                    required
                    value={rule.quantity_formula}
                    onChange={(e) =>
                      updateRule(rule.key, { quantity_formula: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Perda (%)
                  </label>
                  <input
                    type="text"
                    value={rule.waste_percent_str}
                    onChange={(e) =>
                      updateRule(rule.key, { waste_percent_str: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>

                <div className="flex items-end justify-end gap-1 sm:col-span-1">
                  {rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRule(rule.key)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Remover regra"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={rule.round_up_unit}
                    onChange={(e) =>
                      updateRule(rule.key, { round_up_unit: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded-sm border-slate-300 text-obsidian"
                  />
                  Arredondar para unidade inteira acima (ceil)
                </label>

                <button
                  type="button"
                  onClick={() => handleTestFormula(rule)}
                  disabled={rule.testing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-obsidian hover:bg-zinc-100"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  {rule.testing ? "Testando..." : "Testar Fórmula"}
                </button>
              </div>

              {rule.testResult && (
                <div
                  className={`mt-2 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs ${
                    rule.testResult.valid
                      ? "bg-emerald-50 text-emerald-800"
                      : "bg-rose-50 text-rose-800"
                  }`}
                >
                  {rule.testResult.valid ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span className="tabular-nums">
                        Válida · Líquido: <strong>{rule.testResult.net_qty_formatted}</strong>{" "}
                        · Bruto c/ perda: <strong>{rule.testResult.gross_qty_formatted}</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>{rule.testResult.error}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={saving || materials.length === 0}
          className="rounded-md bg-obsidian px-4 py-2 text-sm font-semibold text-ice transition hover:bg-graphite disabled:opacity-50"
        >
          {saving ? "Salvando Template..." : "Salvar Template Paramétrico"}
        </button>
      </div>
    </form>
  );
}
