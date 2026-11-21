"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, QrCode, Save, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import {
  formatBpsToInputValue,
  formatBpsToPercent,
  formatCentsToBRL,
  parsePercentToBps,
} from "@/lib/formatters";

export default function SettingsPage() {
  const [companyName, setCompanyName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [phoneWhatsapp, setPhoneWhatsapp] = useState("");
  const [taxPercent, setTaxPercent] = useState("6,00");
  const [commissionPercent, setCommissionPercent] = useState("5,00");
  const [targetMarginPercent, setTargetMarginPercent] = useState("25,00");
  const [minMarginPercent, setMinMarginPercent] = useState("15,00");
  const [validityDays, setValidityDays] = useState(7);

  const [pixKey, setPixKey] = useState("");
  const [pixMerchantName, setPixMerchantName] = useState("");
  const [pixMerchantCity, setPixMerchantCity] = useState("SAO PAULO");
  const [downPaymentPercent, setDownPaymentPercent] = useState("50,00");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  useEffect(() => {
    let active = true;
    const loadConfig = async () => {
      try {
        const cfg = await api.getConfig();
        if (!active) return;
        setCompanyName(cfg.company_name);
        setCnpj(cfg.cnpj);
        setPhoneWhatsapp(cfg.phone_whatsapp);
        setTaxPercent(formatBpsToInputValue(cfg.tax_bps));
        setCommissionPercent(formatBpsToInputValue(cfg.commission_bps));
        setTargetMarginPercent(formatBpsToInputValue(cfg.target_margin_bps));
        setMinMarginPercent(formatBpsToInputValue(cfg.min_margin_bps));
        setValidityDays(cfg.quote_validity_days);
        setPixKey(cfg.pix_key ?? "");
        setPixMerchantName(cfg.pix_merchant_name ?? "");
        setPixMerchantCity(cfg.pix_merchant_city ?? "SAO PAULO");
        setDownPaymentPercent(
          formatBpsToInputValue(cfg.down_payment_bps ?? 5000)
        );
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Erro ao carregar configurações."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadConfig();
    return () => {
      active = false;
    };
  }, []);

  const taxBps = parsePercentToBps(taxPercent);
  const commissionBps = parsePercentToBps(commissionPercent);
  const targetMarginBps = parsePercentToBps(targetMarginPercent);
  const minMarginBps = parsePercentToBps(minMarginPercent);
  const downPaymentBps = Math.min(10000, parsePercentToBps(downPaymentPercent));
  const totalDeductionBps = taxBps + commissionBps + targetMarginBps;
  const divisorBps = 10000 - totalDeductionBps;
  const isFormulaValid =
    minMarginBps <= targetMarginBps && totalDeductionBps < 9500;

  // Simulação determinística em inteiros para custo base de R$ 1.000,00 (100000 cents)
  const sampleDirectCostCents = 100000;
  const sampleSuggestedCents =
    divisorBps > 0
      ? Math.floor((sampleDirectCostCents * 10000 + divisorBps - 1) / divisorBps)
      : 0;
  const sampleDownPaymentCents = Math.floor(
    (sampleSuggestedCents * downPaymentBps + 5000) / 10000
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedOk(false);
    setSaving(true);
    try {
      const updated = await api.updateConfig({
        company_name: companyName,
        cnpj,
        phone_whatsapp: phoneWhatsapp,
        tax_bps: taxBps,
        commission_bps: commissionBps,
        target_margin_bps: targetMarginBps,
        min_margin_bps: minMarginBps,
        quote_validity_days: validityDays,
        pix_key: pixKey,
        pix_merchant_name: pixMerchantName,
        pix_merchant_city: pixMerchantCity,
        down_payment_bps: downPaymentBps,
      });
      setTaxPercent(formatBpsToInputValue(updated.tax_bps));
      setCommissionPercent(formatBpsToInputValue(updated.commission_bps));
      setTargetMarginPercent(formatBpsToInputValue(updated.target_margin_bps));
      setMinMarginPercent(formatBpsToInputValue(updated.min_margin_bps));
      setValidityDays(updated.quote_validity_days);
      setPixKey(updated.pix_key);
      setPixMerchantName(updated.pix_merchant_name);
      setPixMerchantCity(updated.pix_merchant_city);
      setDownPaymentPercent(formatBpsToInputValue(updated.down_payment_bps));
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Erro ao salvar parâmetros financeiros."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Carregando parâmetros financeiros...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-obsidian">
          Regras Financeiras Globais & Pix
        </h1>
        <p className="text-sm text-slate-500">
          Configure impostos sobre nota, comissão, trava de margem e cobrança automática de sinal via Pix.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-md border border-slate-200 bg-white p-6 lg:col-span-7"
        >
          {errorMsg && (
            <div className="rounded-md border border-rose-300/80 bg-rose-50/75 px-3 py-2 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}
          {savedOk && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-300/80 bg-emerald-50/75 px-3 py-2 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              <span>Parâmetros financeiros e Pix atualizados com sucesso!</span>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-600">
              Identificação da Empresa (Cabeçalho de PDFs e Portal)
            </h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Razão Social / Nome Fantasia
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  CNPJ
                </label>
                <input
                  type="text"
                  required
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  WhatsApp Comercial
                </label>
                <input
                  type="text"
                  required
                  value={phoneWhatsapp}
                  onChange={(e) => setPhoneWhatsapp(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-600">
              Alíquotas & Trava de Margem (Markup por Dentro)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Imposto sobre Nota (%)
                </label>
                <input
                  type="text"
                  required
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Comissão de Venda (%)
                </label>
                <input
                  type="text"
                  required
                  value={commissionPercent}
                  onChange={(e) => setCommissionPercent(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Margem Líquida Alvo (%)
                </label>
                <input
                  type="text"
                  required
                  value={targetMarginPercent}
                  onChange={(e) => setTargetMarginPercent(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm font-bold text-obsidian tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Margem Mínima Travada (%)
                </label>
                <input
                  type="text"
                  required
                  value={minMarginPercent}
                  onChange={(e) => setMinMarginPercent(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm font-bold text-emerald-700 tabular-nums"
                />
              </div>
            </div>

            <div className="max-w-xs">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Validade Padrão da Proposta (dias)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={validityDays}
                onChange={(e) =>
                  setValidityDays(
                    Math.max(1, Math.trunc(Number(e.target.value) || 7))
                  )
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Configurações Pix */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-emerald-600" />
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-600">
                Recebimento de Sinal via Pix (Portal do Cliente)
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Chave Pix (CNPJ, E-mail, Celular ou EVP)
                </label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="27419830000154"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sinal de Aprovação (%)
                </label>
                <input
                  type="text"
                  required
                  value={downPaymentPercent}
                  onChange={(e) => setDownPaymentPercent(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm font-bold text-emerald-700 tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nome do Recebedor (até 25 chars)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={pixMerchantName}
                  onChange={(e) => setPixMerchantName(e.target.value)}
                  placeholder="ATELIER METAIS E VIDROS"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Cidade do Recebedor (até 15 chars)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={pixMerchantCity}
                  onChange={(e) => setPixMerchantCity(e.target.value)}
                  placeholder="SAO PAULO"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving || !isFormulaValid}
              className="inline-flex items-center gap-2 rounded-md bg-obsidian px-5 py-2.5 text-sm font-semibold text-ice transition hover:bg-graphite disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Salvando..." : "Salvar Regras & Pix"}
            </button>
          </div>
        </form>

        {/* Painel Preview do Divisor de Margem Real */}
        <div className="space-y-4 rounded-md border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-obsidian" />
            <h2 className="font-display text-base font-bold text-obsidian">
              Simulação do Divisor de Margem
            </h2>
          </div>

          <p className="text-xs text-slate-500">
            Diferente de multiplicar por um markup simples, o OrcaExato usa o{" "}
            <strong>divisor real sobre o preço de venda</strong> para garantir sua margem líquida após impostos e comissões.
          </p>

          <div className="space-y-2 rounded-sm border border-slate-200/80 bg-zinc-100/70 p-4 text-sm tabular-nums">
            <div className="flex justify-between text-slate-600">
              <span>Imposto + Comissão + Margem Alvo:</span>
              <strong className="text-slate-900">
                {formatBpsToPercent(totalDeductionBps)}
              </strong>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Divisor de Precificação:</span>
              <strong className="font-mono text-obsidian">
                {formatBpsToPercent(divisorBps)}
              </strong>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-slate-700">
              <span>Para cada R$ 1.000,00 de custo direto:</span>
              <strong className="text-base text-slate-900">
                {isFormulaValid ? formatCentsToBRL(sampleSuggestedCents) : "Inválido"}
              </strong>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-xs text-emerald-800">
              <span>Sinal Pix ({formatBpsToPercent(downPaymentBps)}):</span>
              <strong>
                {isFormulaValid
                  ? formatCentsToBRL(sampleDownPaymentCents)
                  : "-"}
              </strong>
            </div>
          </div>

          {!isFormulaValid && (
            <div className="rounded-md border border-rose-300/80 bg-rose-50/75 p-3 text-xs font-semibold text-rose-800">
              Atenção: a margem mínima deve ser menor ou igual à margem alvo, e a soma das deduções deve ser inferior a 95,00%.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
