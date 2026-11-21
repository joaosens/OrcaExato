"use client";

import React, { useEffect, useState } from "react";
import { Check, Layers, PackagePlus, Save } from "lucide-react";
import { FormulaBuilderCard } from "@/components/FormulaBuilderCard";
import {
  api,
  ApiError,
  Material,
  MaterialCategory,
  ProductTemplate,
  UnitType,
} from "@/lib/api";
import {
  formatBpsToPercent,
  formatCentsToBRL,
  formatCentsToInputValue,
  getCategoryLabel,
  getNicheLabel,
  getUnitLabel,
  parseBRLToCents,
} from "@/lib/formatters";

export default function CatalogPage() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [templates, setTemplates] = useState<ProductTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"materials" | "templates">("materials");

  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const [savingMatId, setSavingMatId] = useState<number | null>(null);
  const [savedMatId, setSavedMatId] = useState<number | null>(null);
  const [matError, setMatError] = useState<string | null>(null);

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<MaterialCategory>("CHAPA");
  const [newUnit, setNewUnit] = useState<UnitType>("M2");
  const [newCostInput, setNewCostInput] = useState("100,00");
  const [newSheetWidth, setNewSheetWidth] = useState("2750");
  const [newSheetHeight, setNewSheetHeight] = useState("1850");
  const [creatingMat, setCreatingMat] = useState(false);

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      try {
        const [mats, tpls] = await Promise.all([
          api.listMaterials(),
          api.listTemplates(),
        ]);
        if (!active) return;
        setMaterials(mats);
        setTemplates(tpls);
        const drafts: Record<number, string> = {};
        for (const m of mats) {
          drafts[m.id] = formatCentsToInputValue(m.unit_cost_cents);
        }
        setPriceDrafts(drafts);
      } catch (err) {
        if (active) {
          setMatError(
            err instanceof Error ? err.message : "Erro ao carregar catálogo."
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
  }, []);

  const handleSaveMaterialPrice = async (material: Material) => {
    const raw = priceDrafts[material.id] ?? "";
    const cents = parseBRLToCents(raw);
    setSavingMatId(material.id);
    setMatError(null);
    try {
      const updated = await api.updateMaterial(material.id, {
        unit_cost_cents: cents,
      });
      setMaterials((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      setPriceDrafts((prev) => ({
        ...prev,
        [updated.id]: formatCentsToInputValue(updated.unit_cost_cents),
      }));
      setSavedMatId(updated.id);
      setTimeout(() => setSavedMatId(null), 1800);
    } catch (err) {
      setMatError(
        err instanceof Error ? err.message : "Erro ao atualizar insumo."
      );
    } finally {
      setSavingMatId(null);
    }
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setMatError(null);
    setCreatingMat(true);
    try {
      const sheetW = newUnit === "M2" ? Math.trunc(Number(newSheetWidth) || 2750) : null;
      const sheetH = newUnit === "M2" ? Math.trunc(Number(newSheetHeight) || 1850) : null;
      const created = await api.createMaterial({
        code: newCode.trim().toUpperCase(),
        name: newName.trim(),
        category: newCategory,
        unit_type: newUnit,
        unit_cost_cents: parseBRLToCents(newCostInput),
        sheet_width_mm: sheetW,
        sheet_height_mm: sheetH,
      });
      setMaterials((prev) => [...prev, created]);
      setPriceDrafts((prev) => ({
        ...prev,
        [created.id]: formatCentsToInputValue(created.unit_cost_cents),
      }));
      setNewCode("");
      setNewName("");
      setNewCostInput("100,00");
    } catch (err) {
      setMatError(
        err instanceof ApiError ? err.message : "Erro ao cadastrar insumo."
      );
    } finally {
      setCreatingMat(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Carregando catálogo de insumos e templates...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Catálogo de Insumos & Engenharias
          </h1>
          <p className="text-sm text-slate-500">
            Atualize custos, dimensões de chapa padrão e configure fórmulas paramétricas AST.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setTab("materials")}
            className={`rounded-md px-4 py-1.5 text-xs font-bold transition ${
              tab === "materials"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Insumos ({materials.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("templates")}
            className={`rounded-md px-4 py-1.5 text-xs font-bold transition ${
              tab === "templates"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Templates & Fórmulas ({templates.length})
          </button>
        </div>
      </div>

      {matError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {matError}
        </div>
      )}

      {tab === "materials" ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateMaterial}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="mb-3 flex items-center gap-2">
              <PackagePlus className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Cadastrar Novo Insumo
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Código
                </label>
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="MDF-CARV-18"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Descrição do Insumo
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Chapa MDF Carvalho Hannover 18mm"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Categoria
                </label>
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as MaterialCategory)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="CHAPA">Chapa</option>
                  <option value="VIDRO">Vidro</option>
                  <option value="PERFIL">Perfil</option>
                  <option value="FERRAGEM">Ferragem</option>
                  <option value="MAO_DE_OBRA">Mão de Obra</option>
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Unid.
                </label>
                <select
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as UnitType)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="M2">m²</option>
                  <option value="ML">m</option>
                  <option value="UN">un</option>
                  <option value="HOUR">h</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Custo (R$)
                </label>
                <input
                  type="text"
                  required
                  value={newCostInput}
                  onChange={(e) => setNewCostInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-xs font-bold tabular-nums"
                />
              </div>
              <div className="flex items-end sm:col-span-1">
                <button
                  type="submit"
                  disabled={creatingMat}
                  className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {creatingMat ? "..." : "Criar"}
                </button>
              </div>
            </div>

            {newUnit === "M2" && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                <span className="font-semibold text-slate-600">
                  Dimensões padrão da chapa para Corte 2D:
                </span>
                <label className="flex items-center gap-1.5">
                  <span>Largura (mm):</span>
                  <input
                    type="number"
                    min={100}
                    max={20000}
                    value={newSheetWidth}
                    onChange={(e) => setNewSheetWidth(e.target.value)}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono tabular-nums"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span>Altura (mm):</span>
                  <input
                    type="number"
                    min={100}
                    max={20000}
                    value={newSheetHeight}
                    onChange={(e) => setNewSheetHeight(e.target.value)}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono tabular-nums"
                  />
                </label>
              </div>
            )}
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Código</th>
                    <th className="px-5 py-3">Insumo</th>
                    <th className="px-5 py-3">Categoria</th>
                    <th className="px-5 py-3">Chapa (mm)</th>
                    <th className="px-5 py-3">Unidade</th>
                    <th className="px-5 py-3 text-right">Custo Unitário (R$)</th>
                    <th className="px-5 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materials.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-bold text-slate-700">
                        {m.code}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {m.name}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {getCategoryLabel(m.category)}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                        {m.sheet_width_mm && m.sheet_height_mm
                          ? `${m.sheet_width_mm} × ${m.sheet_height_mm}`
                          : "-"}
                      </td>
                      <td className="px-5 py-3 text-xs font-semibold text-slate-700">
                        {getUnitLabel(m.unit_type)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <input
                          type="text"
                          value={priceDrafts[m.id] ?? ""}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          aria-label={`Custo de ${m.name}`}
                          className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                        />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleSaveMaterialPrice(m)}
                          disabled={savingMatId === m.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          {savedMatId === m.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Salvo</span>
                            </>
                          ) : (
                            <>
                              <Save className="h-3.5 w-3.5" />
                              <span>
                                {savingMatId === m.id ? "Salvando" : "Salvar"}
                              </span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <FormulaBuilderCard
            materials={materials}
            onTemplateCreated={(created) =>
              setTemplates((prev) => [...prev, created])
            }
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-600" />
                      <h3 className="text-base font-bold text-slate-900">
                        {tpl.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {tpl.description}
                    </p>
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                    {getNicheLabel(tpl.niche)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 tabular-nums">
                  <span>
                    Largura: {tpl.min_width_mm}–{tpl.max_width_mm} mm
                  </span>
                  <span>
                    Altura: {tpl.min_height_mm}–{tpl.max_height_mm} mm
                  </span>
                  <span>
                    Profundidade: {tpl.allow_depth ? "Obrigatória" : "Não usa"}
                  </span>
                </div>

                <div className="mt-3 space-y-2">
                  {(tpl.bom_rules ?? []).map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-lg border border-slate-100 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          {rule.material_code} — {rule.material_name}
                        </span>
                        <span className="font-semibold text-slate-600 tabular-nums">
                          {formatCentsToBRL(rule.unit_cost_cents)}/
                          {getUnitLabel(rule.unit_type)}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-indigo-700">
                        {rule.quantity_formula}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        Perda: {formatBpsToPercent(rule.waste_bps)}
                        {rule.round_up_unit ? " · Arredondar p/ cima (ceil)" : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
