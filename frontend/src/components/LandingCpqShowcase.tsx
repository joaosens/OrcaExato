"use client";

import React, { useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileCheck2,
  Layers,
  Lock,
  Minus,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  DocumentsSvgIcon,
  PricingSvgIcon,
  RulesSvgIcon,
} from "@/components/CpqSectionIcons";
import { formatBpsToPercent, formatCentsToBRL } from "@/lib/formatters";

type SetupKey = "FAST_TRACK" | "ENGENHARIA_AST" | "INDUSTRIAL_FULL";
type ErpKey = "PIX_STANDALONE" | "API_WEBHOOKS" | "ERP_BIDIRECIONAL";

interface SetupTier {
  index: number;
  key: SetupKey;
  sku: string;
  label: string;
  shortLabel: string;
  slaLabel: string;
  setupCents: number;
  summary: string;
}

interface ErpTier {
  index: number;
  key: ErpKey;
  sku: string;
  label: string;
  shortLabel: string;
  monthlyCents: number;
  summary: string;
}

const SETUP_TIERS: SetupTier[] = [
  {
    index: 0,
    key: "FAST_TRACK",
    sku: "CPQ-STP-FAST",
    label: "Setup Fast-Track (Catálogo Base)",
    shortLabel: "Fast-Track",
    slaLabel: "Go-live em 48h",
    setupCents: 120000,
    summary: "Importação inicial de insumos + 3 templates paramétricos prontos.",
  },
  {
    index: 1,
    key: "ENGENHARIA_AST",
    sku: "CPQ-STP-AST",
    label: "Implantação Assistida (Fórmulas AST)",
    shortLabel: "Engenharia AST",
    slaLabel: "Go-live em 5 dias",
    setupCents: 290000,
    summary: "Conversão das suas planilhas Excel para fórmulas AST + trava de margem.",
  },
  {
    index: 2,
    key: "INDUSTRIAL_FULL",
    sku: "CPQ-STP-2D",
    label: "Enterprise Chão de Fábrica (Corte 2D)",
    shortLabel: "Industrial 2D",
    slaLabel: "Go-live em 10 dias",
    setupCents: 540000,
    summary: "Plano de corte guilhotinado 2D, kerf configurável, BOM e RBAC oficina.",
  },
];

const ERP_TIERS: ErpTier[] = [
  {
    index: 0,
    key: "PIX_STANDALONE",
    sku: "CPQ-ERP-PIX",
    label: "Standalone + Motor Pix EMVCo",
    shortLabel: "Pix Nativo",
    monthlyCents: 0,
    summary: "Aprovação em 1 clique com QR Code Pix estático/dinâmico embutido.",
  },
  {
    index: 1,
    key: "API_WEBHOOKS",
    sku: "CPQ-ERP-HOOK",
    label: "Hub API REST + Webhooks (Omie / Bling)",
    shortLabel: "API / Webhooks",
    monthlyCents: 49000,
    summary: "Disparo automático de pedidos aprovados para faturamento e CRM.",
  },
  {
    index: 2,
    key: "ERP_BIDIRECIONAL",
    sku: "CPQ-ERP-ENT",
    label: "Conector Bidirecional (TOTVS / SAP B1)",
    shortLabel: "TOTVS / SAP",
    monthlyCents: 119000,
    summary: "Sincronia de custo de chapa/insumo e abertura de OP industrial.",
  },
];

const LICENSE_PRESETS = [5, 12, 25, 50];
const DISCOUNT_PRESETS_BPS = [
  { label: "0%", bps: 0 },
  { label: "10%", bps: 1000 },
  { label: "18% (Limite)", bps: 1800 },
  { label: "23% (Testar Trava)", bps: 2300 },
];

const TAX_BPS = 600;
const COMMISSION_BPS = 500;
const TARGET_MARGIN_BPS = 3000;
const MIN_MARGIN_BPS = 1500;

function SensLabsHexMark() {
  const uid = useId().replace(/:/g, "");
  const lightId = `sl-landing-light-${uid}`;
  const shadeId = `sl-landing-shade-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      className="h-6 w-6 shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={lightId}
          x1="12"
          y1="8"
          x2="88"
          y2="92"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fafafa" />
          <stop offset="35%" stopColor="#e4e4e7" />
          <stop offset="65%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#e4e4e7" />
        </linearGradient>
        <linearGradient
          id={shadeId}
          x1="88"
          y1="12"
          x2="14"
          y2="88"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#e4e4e7" />
          <stop offset="50%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#d4d4d8" />
        </linearGradient>
      </defs>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M49 8L13 28.8V45.4L44.2 63.4V74.8L13 56.8V71.2L50 92.6L87 71.2V42.8L76.6 48.8V65.2L55.8 77.2V68.6L49 72.5V60.2L23.4 45.4V34.8L41.8 24.2V45.4L49 49.5V8ZM25.2 35.8L34.6 41.2V30.4L25.2 35.8Z"
        fill={`url(#${lightId})`}
      />
      <path
        d="M55.8 11.9L66.2 17.9V62.4L55.8 68.4V11.9Z"
        fill={`url(#${shadeId})`}
      />
    </svg>
  );
}

export function LandingCpqShowcase() {
  const [licenses, setLicenses] = useState<number>(12);
  const [setupIdx, setSetupIdx] = useState<number>(1);
  const [erpIdx, setErpIdx] = useState<number>(1);
  const [discountBps, setDiscountBps] = useState<number>(0);

  const setup = SETUP_TIERS[setupIdx] ?? SETUP_TIERS[1];
  const erp = ERP_TIERS[erpIdx] ?? ERP_TIERS[1];

  const quoteMath = useMemo(() => {
    // Precificação 100% em centavos inteiros (zero ponto flutuante monetário)
    const unitLicenseCents =
      licenses >= 15 ? 13900 : licenses >= 5 ? 16900 : 19900;
    const tierLabel =
      licenses >= 15
        ? "Enterprise (-30% vol.)"
        : licenses >= 5
          ? "Growth (-15% vol.)"
          : "Essencial";

    const licensesMonthlyCents = licenses * unitLicenseCents;
    const mrrSuggestedCents = licensesMonthlyCents + erp.monthlyCents;
    const cycleSuggestedCents = mrrSuggestedCents + setup.setupCents;

    // Custo direto calculado pelo divisor de margem alvo (6% imp + 5% com + 30% margem = 41% dedução => 59% custo)
    const directCostNumerator =
      cycleSuggestedCents * (10000 - (TAX_BPS + COMMISSION_BPS + TARGET_MARGIN_BPS));
    const directCostCents = Math.floor(directCostNumerator / 10000);

    // Desconto em centavos inteiros (arredondamento HALF_UP equivalente inteiro)
    const discountCents = Math.floor((cycleSuggestedCents * discountBps + 5000) / 10000);
    const totalFinalCents = Math.max(100, cycleSuggestedCents - discountCents);

    // Divisor mínimo permitido: 10000 - (600 + 500 + 1500) = 7400 bps
    const minDivisorBps = 10000 - (TAX_BPS + COMMISSION_BPS + MIN_MARGIN_BPS);
    const minAllowedPriceCents = Math.ceil((directCostCents * 10000) / minDivisorBps);
    const maxDiscountCents = Math.max(0, cycleSuggestedCents - minAllowedPriceCents);
    const maxDiscountBps = Math.floor((maxDiscountCents * 10000) / cycleSuggestedCents);

    // Margem líquida real em bps (truncada igual ao backend Python)
    const grossMarginBps = Math.floor(
      ((totalFinalCents - directCostCents) * 10000) / totalFinalCents
    );
    const effectiveMarginBps = grossMarginBps - TAX_BPS - COMMISSION_BPS;

    const isMarginAllowed = effectiveMarginBps >= MIN_MARGIN_BPS;
    const marginHealth: "HEALTHY" | "WARNING" | "BLOCKED" = !isMarginAllowed
      ? "BLOCKED"
      : effectiveMarginBps < MIN_MARGIN_BPS + 300
        ? "WARNING"
        : "HEALTHY";

    const excessDiscountCents = Math.max(0, discountCents - maxDiscountCents);

    // Impacto anual estimado evitando erros de planilha (R$ 480/mês por vendedor em retalho/desconto sem trava)
    const annualExcelLeakAvoidedCents = licenses * 48000 * 12;
    const minutesSavedPerMonth = licenses * 38 * 18;
    const hoursSavedPerMonth = Math.round(minutesSavedPerMonth / 60);

    return {
      unitLicenseCents,
      tierLabel,
      licensesMonthlyCents,
      mrrSuggestedCents,
      cycleSuggestedCents,
      discountCents,
      totalFinalCents,
      minAllowedPriceCents,
      maxDiscountCents,
      maxDiscountBps,
      effectiveMarginBps,
      isMarginAllowed,
      marginHealth,
      excessDiscountCents,
      annualExcelLeakAvoidedCents,
      hoursSavedPerMonth,
    };
  }, [discountBps, erp.monthlyCents, licenses, setup.setupCents]);

  const registerHref = `/login?tab=register&licenses=${licenses}&setup=${setup.key}&erp=${erp.key}`;

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden bg-obsidian text-ice">
      {/* Blueprint Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-blueprint-grid bg-[length:36px_36px] opacity-95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(228,228,231,0.09),transparent_62%)]"
      />

      {/* Topbar B2B Sens Labs */}
      <header className="sticky top-0 z-40 border-b border-steel/25 bg-obsidian/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-steel/40 bg-graphite shadow-inner">
              <SensLabsHexMark />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold tracking-[0.14em] text-ice">
                  SENS LABS
                </span>
                <span className="font-mono text-xs text-steel">{'//'}</span>
                <span className="font-display text-sm font-bold text-silver">
                  OrcaExato CPQ
                </span>
                <span className="hidden rounded-sm border border-steel/35 bg-graphite px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-titanium md:inline-block">
                  CPQ-03
                </span>
              </div>
              <p className="hidden font-mono text-[10px] uppercase tracking-wider text-steel sm:block">
                orcaexato.senslabs.com.br • CONFIGURE, PRICE &amp; QUOTE
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-5 font-mono text-xs uppercase tracking-wider text-titanium lg:flex">
            <a href="#calculadora-cpq" className="transition hover:text-ice">
              Calculadora CPQ
            </a>
            <a href="#arquitetura" className="transition hover:text-ice">
              Precificação &amp; Regras
            </a>
            <a href="#comparativo-excel" className="transition hover:text-ice">
              Excel vs. OrcaExato
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login?tab=login"
              className="rounded-md border border-steel/45 bg-graphite px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-silver transition hover:border-silver hover:text-ice"
            >
              Entrar
            </Link>
            <Link
              href={registerHref}
              className="inline-flex items-center gap-1.5 rounded-md border border-silver/30 bg-ice px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver"
            >
              <span>Novo Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION: Calculadora CPQ Dinâmica + Preview Instantâneo de Proposta em PDF */}
      <section
        id="calculadora-cpq"
        className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:pt-14"
      >
        <div className="mb-8 max-w-4xl">
          <span className="inline-flex items-center gap-2 rounded-sm border border-steel/40 bg-graphite px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-silver">
            <span className="inline-block h-2 w-2 rounded-sm bg-emerald-400" />
            SOFTWARE CPQ PARA PMES &amp; INDÚSTRIA // ZERO PLANILHAS DE EXCEL
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold leading-tight tracking-tight text-ice sm:text-5xl">
            Configure, precifique com margem travada e gere a proposta em PDF em
            tempo real.
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-silver/80 sm:text-lg">
            Teste agora o motor determinístico da{" "}
            <strong className="text-ice">Sens Labs</strong>. Ajuste licenças,
            setup de engenharia AST e integração ERP abaixo — o preço em{" "}
            <span className="font-mono text-ice">centavos inteiros</span> e o
            preview da proposta comercial se recalculam instantaneamente sem
            fórmulas quebradas.
          </p>
        </div>

        {/* Grid 2 Colunas: Configurador Interativo (Esq) + Preview PDF A4 (Dir) */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* COLUNA ESQUERDA: Configurador CPQ */}
          <div className="relative space-y-6 rounded-md border border-steel/40 bg-graphite/95 p-5 shadow-2xl sm:p-6 lg:col-span-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-titanium/70 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2 border-titanium/60"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r-2 border-t-2 border-titanium/60"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-steel/25 pb-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-base font-bold uppercase tracking-wide text-ice">
                  Calculadora CPQ Dinâmica
                </h2>
              </div>
              <span className="rounded-sm border border-steel/35 bg-obsidian px-2 py-0.5 font-mono text-[11px] font-semibold text-titanium tabular-nums">
                LATÊNCIA: 0,00 ms // AST LOCK
              </span>
            </div>

            {/* Variável 1: Número de Licenças */}
            <div className="space-y-3 rounded-md border border-steel/30 bg-obsidian/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-titanium">
                    VARIÁVEL 01 // FORÇA DE VENDAS
                  </span>
                  <label
                    htmlFor="cpq-licenses-slider"
                    className="block font-display text-sm font-bold text-ice"
                  >
                    Número de Licenças (Vendedores &amp; Orçamentistas)
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Diminuir licenças"
                    onClick={() => setLicenses((v) => Math.max(1, v - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-sm border border-steel/45 bg-graphite text-silver transition hover:border-silver hover:text-ice"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[88px] rounded-sm border border-steel/45 bg-elevated px-2.5 py-1 text-center font-mono text-sm font-bold text-ice tabular-nums">
                    {licenses} {licenses === 1 ? "seat" : "seats"}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar licenças"
                    onClick={() => setLicenses((v) => Math.min(50, v + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-sm border border-steel/45 bg-graphite text-silver transition hover:border-silver hover:text-ice"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <input
                id="cpq-licenses-slider"
                type="range"
                min={1}
                max={50}
                step={1}
                value={licenses}
                aria-valuetext={`${licenses} licenças`}
                onChange={(e) => setLicenses(Number(e.target.value))}
                className="sl-slider"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {LICENSE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLicenses(preset)}
                      className={`rounded-sm border px-2 py-0.5 font-mono text-[11px] font-semibold transition tabular-nums ${
                        licenses === preset
                          ? "border-ice bg-ice text-obsidian"
                          : "border-steel/40 bg-graphite text-titanium hover:border-silver hover:text-ice"
                      }`}
                    >
                      {preset} lic.
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                  {quoteMath.tierLabel}:{" "}
                  {formatCentsToBRL(quoteMath.unitLicenseCents)}/mês
                </span>
              </div>
            </div>

            {/* Variável 2: Tipo de Setup */}
            <div className="space-y-3 rounded-md border border-steel/30 bg-obsidian/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-titanium">
                    VARIÁVEL 02 // ENGENHARIA &amp; IMPLANTAÇÃO
                  </span>
                  <label
                    htmlFor="cpq-setup-slider"
                    className="block font-display text-sm font-bold text-ice"
                  >
                    Tipo de Setup &amp; Modelagem Paramétrica
                  </label>
                </div>
                <span className="rounded-sm border border-steel/40 bg-elevated px-2 py-0.5 font-mono text-xs font-bold text-silver tabular-nums">
                  {formatCentsToBRL(setup.setupCents)} único
                </span>
              </div>

              <input
                id="cpq-setup-slider"
                type="range"
                min={0}
                max={2}
                step={1}
                value={setupIdx}
                onChange={(e) => setSetupIdx(Number(e.target.value))}
                className="sl-slider"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {SETUP_TIERS.map((tier) => {
                  const active = tier.index === setupIdx;
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() => setSetupIdx(tier.index)}
                      className={`rounded-sm border p-2.5 text-left transition ${
                        active
                          ? "border-ice bg-elevated text-ice"
                          : "border-steel/35 bg-graphite/60 text-titanium hover:border-steel hover:text-silver"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-bold">
                          {tier.shortLabel}
                        </span>
                        <span className="font-mono text-[10px] text-emerald-400">
                          {tier.slaLabel}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs font-bold tabular-nums">
                        {formatCentsToBRL(tier.setupCents)}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-silver/75">{setup.summary}</p>
            </div>

            {/* Variável 3: Integração ERP */}
            <div className="space-y-3 rounded-md border border-steel/30 bg-obsidian/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-titanium">
                    VARIÁVEL 03 // CONECTIVIDADE &amp; FINANCEIRO
                  </span>
                  <label
                    htmlFor="cpq-erp-slider"
                    className="block font-display text-sm font-bold text-ice"
                  >
                    Integração ERP &amp; Motor Financeiro
                  </label>
                </div>
                <span className="rounded-sm border border-steel/40 bg-elevated px-2 py-0.5 font-mono text-xs font-bold text-silver tabular-nums">
                  {erp.monthlyCents === 0
                    ? "Incluso (R$ 0,00)"
                    : `+${formatCentsToBRL(erp.monthlyCents)}/mês`}
                </span>
              </div>

              <input
                id="cpq-erp-slider"
                type="range"
                min={0}
                max={2}
                step={1}
                value={erpIdx}
                onChange={(e) => setErpIdx(Number(e.target.value))}
                className="sl-slider"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {ERP_TIERS.map((tier) => {
                  const active = tier.index === erpIdx;
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() => setErpIdx(tier.index)}
                      className={`rounded-sm border p-2.5 text-left transition ${
                        active
                          ? "border-ice bg-elevated text-ice"
                          : "border-steel/35 bg-graphite/60 text-titanium hover:border-steel hover:text-silver"
                      }`}
                    >
                      <span className="block font-mono text-[11px] font-bold">
                        {tier.shortLabel}
                      </span>
                      <p className="mt-1 font-mono text-xs font-bold tabular-nums">
                        {tier.monthlyCents === 0
                          ? "Incluso"
                          : `${formatCentsToBRL(tier.monthlyCents)}/mês`}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-silver/75">{erp.summary}</p>
            </div>

            {/* Simulador de Trava de Margem (Stress Test Comercial) */}
            <div
              className={`space-y-3 rounded-md border p-4 transition ${
                quoteMath.marginHealth === "BLOCKED"
                  ? "border-rose-500/60 bg-rose-950/35"
                  : quoteMath.marginHealth === "WARNING"
                    ? "border-amber-500/50 bg-amber-950/25"
                    : "border-emerald-500/40 bg-emerald-950/20"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {quoteMath.marginHealth === "BLOCKED" ? (
                    <ShieldAlert className="h-4 w-4 text-rose-400" />
                  ) : quoteMath.marginHealth === "WARNING" ? (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  )}
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-silver/80">
                      TESTE A TRAVA DE MARGEM (MARGIN GUARD)
                    </span>
                    <label
                      htmlFor="cpq-discount-slider"
                      className="block font-display text-sm font-bold text-ice"
                    >
                      Simular Desconto do Vendedor:{" "}
                      <span className="font-mono tabular-nums">
                        {formatBpsToPercent(discountBps)}
                      </span>{" "}
                      ({formatCentsToBRL(quoteMath.discountCents)})
                    </label>
                  </div>
                </div>
                <div className="text-right">
                  <span className="block font-mono text-[10px] uppercase tracking-wider text-titanium">
                    MARGEM LÍQ. REAL
                  </span>
                  <span
                    className={`font-mono text-base font-extrabold tabular-nums ${
                      quoteMath.marginHealth === "BLOCKED"
                        ? "text-rose-300"
                        : quoteMath.marginHealth === "WARNING"
                          ? "text-amber-300"
                          : "text-emerald-300"
                    }`}
                  >
                    {formatBpsToPercent(quoteMath.effectiveMarginBps)}
                  </span>
                </div>
              </div>

              <input
                id="cpq-discount-slider"
                type="range"
                min={0}
                max={2500}
                step={1}
                value={discountBps}
                aria-valuetext={formatBpsToPercent(discountBps)}
                onChange={(e) => setDiscountBps(Number(e.target.value))}
                className={`sl-slider ${
                  quoteMath.marginHealth === "BLOCKED" ? "sl-slider-danger" : ""
                }`}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {DISCOUNT_PRESETS_BPS.map((item) => (
                    <button
                      key={item.bps}
                      type="button"
                      onClick={() => setDiscountBps(item.bps)}
                      className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        discountBps === item.bps
                          ? "border-ice bg-ice text-obsidian"
                          : "border-steel/40 bg-obsidian/80 text-silver hover:border-silver"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-silver/80 tabular-nums">
                  Piso travado: {formatBpsToPercent(MIN_MARGIN_BPS)}
                </span>
              </div>

              {!quoteMath.isMarginAllowed && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-rose-500/50 bg-obsidian/90 px-3 py-2 text-xs text-rose-200">
                  <span>
                    <strong className="font-mono text-rose-300">
                      HTTP 422 BLOCK:
                    </strong>{" "}
                    Excedeu o teto em{" "}
                    <strong className="font-mono tabular-nums">
                      {formatCentsToBRL(quoteMath.excessDiscountCents)}
                    </strong>
                    . No Excel isso passaria gerando prejuízo.
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiscountBps(quoteMath.maxDiscountBps)}
                    className="rounded-sm border border-rose-400/60 bg-rose-950 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-100 transition hover:bg-rose-900"
                  >
                    Ajustar p/ Teto ({formatCentsToBRL(quoteMath.maxDiscountCents)})
                  </button>
                </div>
              )}
            </div>

            {/* Indicadores de ROI vs Planilha */}
            <div className="grid grid-cols-2 gap-3 border-t border-steel/25 pt-4">
              <div className="rounded-sm border border-steel/30 bg-obsidian p-3">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-titanium">
                  PREJUÍZO EVITADO / ANO
                </span>
                <span className="mt-1 block font-mono text-lg font-bold text-emerald-400 tabular-nums">
                  {formatCentsToBRL(quoteMath.annualExcelLeakAvoidedCents)}
                </span>
                <span className="text-[11px] text-steel">
                  Retalho + desconto sem alçada
                </span>
              </div>
              <div className="rounded-sm border border-steel/30 bg-obsidian p-3">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-titanium">
                  TEMPO DE COTAÇÃO ECONOMIZADO
                </span>
                <span className="mt-1 block font-mono text-lg font-bold text-ice tabular-nums">
                  {quoteMath.hoursSavedPerMonth}h / mês
                </span>
                <span className="text-[11px] text-steel">
                  De 42 min no Excel p/ 0,04s
                </span>
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA: Preview Instantâneo de Proposta Comercial em PDF */}
          <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-steel/40 bg-graphite px-4 py-2.5">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-emerald-400" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-ice">
                  Preview Ao Vivo — Proposta Comercial PDF (Visão Cliente)
                </span>
              </div>
              <span className="font-mono text-[11px] text-titanium">
                Zero custos internos expostos
              </span>
            </div>

            {/* Folha A4 da Proposta Comercial */}
            <article className="relative overflow-hidden rounded-md border border-silver/30 bg-white text-slate-900 shadow-2xl">
              {/* Top Steel Strip */}
              <div
                className={`h-1.5 w-full ${
                  quoteMath.isMarginAllowed ? "bg-obsidian" : "bg-rose-700"
                }`}
              />

              {/* Cabeçalho do PDF */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-zinc-100/80 px-6 py-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-sm bg-obsidian px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ice">
                      SENS LABS // ORCAEXATO
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      PROP-2026-0842 • v1
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-obsidian">
                    Proposta Comercial — Automação CPQ Enterprise
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    Emissão instantânea · Validade: 7 dias · Moeda: BRL (Centavos)
                  </p>
                </div>

                <div className="text-right">
                  {quoteMath.isMarginAllowed ? (
                    <span className="inline-flex items-center gap-1 rounded-sm border border-emerald-300/80 bg-emerald-50/90 px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Pronta p/ Envio
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-sm border border-rose-300/80 bg-rose-50/90 px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-rose-800">
                      <Lock className="h-3.5 w-3.5" />
                      Bloqueada (Margem)
                    </span>
                  )}
                  <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                    Piso Diretoria: {formatBpsToPercent(MIN_MARGIN_BPS)}
                  </p>
                </div>
              </div>

              {/* Aviso de Bloqueio na folha se margem violada */}
              {!quoteMath.isMarginAllowed && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-6 py-2.5 text-xs text-rose-900">
                  <span className="font-semibold">
                    PDF travado pelo Margin Guard: o desconto de{" "}
                    <span className="font-mono">
                      {formatBpsToPercent(discountBps)}
                    </span>{" "}
                    reduz a margem para{" "}
                    <span className="font-mono">
                      {formatBpsToPercent(quoteMath.effectiveMarginBps)}
                    </span>
                    .
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiscountBps(quoteMath.maxDiscountBps)}
                    className="rounded-sm bg-rose-800 px-2.5 py-1 font-mono text-[11px] font-bold text-white transition hover:bg-rose-900"
                  >
                    Destravar no Teto
                  </button>
                </div>
              )}

              {/* Tabela de Escopo Comercial (Brutalista B2B) */}
              <div className="px-6 py-5">
                <div className="overflow-x-auto rounded-sm border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-zinc-100 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5">SKU / Item Paramétrico</th>
                        <th className="px-3.5 py-2.5 text-center">Qtd</th>
                        <th className="px-3.5 py-2.5 text-right">Unitário</th>
                        <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-sans">
                      <tr>
                        <td className="px-3.5 py-3">
                          <span className="block font-semibold text-obsidian">
                            Licenças OrcaExato CPQ (SaaS Mensal)
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            SKU: CPQ-LIC-ENT · {quoteMath.tierLabel}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold tabular-nums">
                          {licenses}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCentsToBRL(quoteMath.unitLicenseCents)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-obsidian">
                          {formatCentsToBRL(quoteMath.licensesMonthlyCents)}
                        </td>
                      </tr>

                      <tr>
                        <td className="px-3.5 py-3">
                          <span className="block font-semibold text-obsidian">
                            {setup.label}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            SKU: {setup.sku} · {setup.slaLabel} (Único)
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold tabular-nums">
                          1
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCentsToBRL(setup.setupCents)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-obsidian">
                          {formatCentsToBRL(setup.setupCents)}
                        </td>
                      </tr>

                      <tr>
                        <td className="px-3.5 py-3">
                          <span className="block font-semibold text-obsidian">
                            {erp.label}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            SKU: {erp.sku} · Mensalidade do Conector
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono font-semibold tabular-nums">
                          1
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCentsToBRL(erp.monthlyCents)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-obsidian">
                          {formatCentsToBRL(erp.monthlyCents)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Fechamento Financeiro do PDF */}
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
                  <div className="space-y-2 rounded-sm border border-slate-200 bg-slate-50 p-3.5 sm:col-span-6">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-obsidian" />
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        APROVAÇÃO 1-CLIQUE &amp; PIX EMVCO
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Seu cliente recebe link público seguro sem login, aprova
                      com Nome + CPF/CNPJ e paga o sinal via Pix automático.
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="rounded-sm border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        Recorrência: {formatCentsToBRL(quoteMath.mrrSuggestedCents)}/mês
                      </span>
                      <span className="rounded-sm border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        Setup: {formatCentsToBRL(setup.setupCents)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-sm border border-slate-300 bg-zinc-100 p-4 sm:col-span-6">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Subtotal Sugerido (Ciclo 1)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCentsToBRL(quoteMath.cycleSuggestedCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>
                        Desconto Comercial ({formatBpsToPercent(discountBps)})
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          quoteMath.discountCents > 0
                            ? "text-rose-700"
                            : "text-slate-600"
                        }`}
                      >
                        - {formatCentsToBRL(quoteMath.discountCents)}
                      </span>
                    </div>
                    <div className="border-t border-slate-300 pt-2">
                      <div className="flex items-baseline justify-between">
                        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          Total Ciclo 1
                        </span>
                        <span className="font-mono text-2xl font-extrabold text-obsidian tabular-nums">
                          {formatCentsToBRL(quoteMath.totalFinalCents)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-right font-mono text-[10px] text-slate-500 tabular-nums">
                        Preço mínimo travado:{" "}
                        {formatCentsToBRL(quoteMath.minAllowedPriceCents)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* CTAs de Conversão B2B */}
                <div className="mt-5 flex flex-col gap-2.5 border-t border-slate-200 pt-4 sm:flex-row">
                  <Link
                    href={registerHref}
                    className="flex flex-1 items-center justify-center gap-2 rounded-md bg-obsidian px-4 py-3 text-xs font-bold uppercase tracking-wider text-ice transition hover:bg-graphite"
                  >
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <span>Criar Workspace com Esta Configuração</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/login?tab=login"
                    className="flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-3 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-zinc-100"
                  >
                    <span>Entrar no Workspace</span>
                  </Link>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* SEÇÃO ARQUITETURA: Precificação, Regras e Documentos (SVG Puros) */}
      <section
        id="arquitetura"
        className="border-t border-steel/25 bg-graphite/55 py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-10 max-w-3xl">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
              ARQUITETURA DETERMINÍSTICA // ZERO FLOAT &amp; ZERO EVAL()
            </span>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ice sm:text-3xl">
              Por que diretores comerciais e industriais substituem planilhas
              pelo OrcaExato CPQ
            </h2>
            <p className="mt-2 text-sm text-silver/75 sm:text-base">
              Cada orçamento passa por três motores isolados e auditáveis antes
              de chegar ao cliente final.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* Pilar 1: Precificação */}
            <div className="relative rounded-md border border-steel/35 bg-obsidian/90 p-6">
              <div className="flex items-start justify-between gap-4">
                <PricingSvgIcon className="h-14 w-14 shrink-0" />
                <span className="rounded-sm border border-steel/35 bg-graphite px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-titanium">
                  01 // PRECIFICAÇÃO
                </span>
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-ice">
                Centavos Inteiros &amp; Markup por Dentro
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-silver/75">
                Esqueça erro de arredondamento em ponto flutuante e confusão entre
                markup e margem. O motor opera em{" "}
                <code className="font-mono text-ice">centavos</code>,{" "}
                <code className="font-mono text-ice">milímetros</code> e{" "}
                <code className="font-mono text-ice">basis points</code>,
                aplicando o divisor real de impostos, comissão e margem líquida.
              </p>
              <div className="mt-4 border-t border-steel/25 pt-3 font-mono text-[11px] text-emerald-400">
                P = ceil((C_direto × 10000) / (10000 − (τ + γ + μ)))
              </div>
            </div>

            {/* Pilar 2: Regras */}
            <div className="relative rounded-md border border-steel/35 bg-obsidian/90 p-6">
              <div className="flex items-start justify-between gap-4">
                <RulesSvgIcon className="h-14 w-14 shrink-0" />
                <span className="rounded-sm border border-steel/35 bg-graphite px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-titanium">
                  02 // REGRAS
                </span>
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-ice">
                Fórmulas AST Seguras &amp; Margin Guard
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-silver/75">
                Transforme engenharia de produto em regras paramétricas auditáveis
                via <code className="font-mono text-ice">ast.parse()</code> com
                fator de perda/retalho automático. Qualquer desconto abaixo da
                margem mínima da diretoria é barrado com{" "}
                <code className="font-mono text-amber-300">HTTP 422</code>.
              </p>
              <div className="mt-4 border-t border-steel/25 pt-3 font-mono text-[11px] text-amber-300">
                ceil(altura_mm / 550) * 2 // RBAC + Alçada
              </div>
            </div>

            {/* Pilar 3: Documentos */}
            <div className="relative rounded-md border border-steel/35 bg-obsidian/90 p-6">
              <div className="flex items-start justify-between gap-4">
                <DocumentsSvgIcon className="h-14 w-14 shrink-0" />
                <span className="rounded-sm border border-steel/35 bg-graphite px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-titanium">
                  03 // DOCUMENTOS
                </span>
              </div>
              <h3 className="mt-5 font-display text-lg font-bold text-ice">
                PDF Comercial, Ordem de Corte 2D &amp; Pix
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-silver/75">
                Gere em 1 clique a Proposta Comercial limpa (sem vazar custos ou
                BOM), a Ordem de Produção com Plano de Corte 2D guilhotinado para
                a oficina e o link público de aprovação com QR Code Pix EMVCo.
              </p>
              <div className="mt-4 border-t border-steel/25 pt-3 font-mono text-[11px] text-silver">
                %PDF-1.4 Determinístico + Revisões v1..vN
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO COMPARATIVA: Planilha Excel vs OrcaExato CPQ */}
      <section
        id="comparativo-excel"
        className="border-t border-steel/25 py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-titanium">
                AUDITORIA COMERCIAL B2B
              </span>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ice sm:text-3xl">
                Planilhas de Excel vs. Motor Determinístico OrcaExato
              </h2>
            </div>
            <Link
              href={registerHref}
              className="inline-flex items-center gap-2 rounded-md border border-silver/30 bg-ice px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver"
            >
              <span>Migrar Operação Agora</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="overflow-x-auto rounded-md border border-steel/35 bg-graphite/90">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-steel/35 bg-obsidian font-mono text-xs uppercase tracking-wider text-titanium">
                <tr>
                  <th className="px-5 py-3.5">Critério Operacional</th>
                  <th className="px-5 py-3.5 text-rose-300">
                    Planilhas Excel / Word Manuais
                  </th>
                  <th className="px-5 py-3.5 text-emerald-300">
                    OrcaExato Micro-CPQ (Sens Labs)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-steel/25 text-xs sm:text-sm">
                <tr>
                  <td className="px-5 py-4 font-semibold text-ice">
                    Proteção de Margem Líquida
                  </td>
                  <td className="px-5 py-4 text-silver/70">
                    <span className="inline-flex items-center gap-1.5 text-rose-300">
                      <XCircle className="h-4 w-4 shrink-0" />
                      Vendedor digita desconto livre e corrói o lucro
                    </span>
                  </td>
                  <td className="px-5 py-4 text-ice">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <Check className="h-4 w-4 shrink-0" />
                      Trava matemática no frontend + bloqueio HTTP 422
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-4 font-semibold text-ice">
                    Tempo para Emitir Proposta PDF
                  </td>
                  <td className="px-5 py-4 text-silver/70">
                    <span className="inline-flex items-center gap-1.5 text-rose-300">
                      <XCircle className="h-4 w-4 shrink-0" />
                      35 a 60 minutos copiando células e ajustando margens
                    </span>
                  </td>
                  <td className="px-5 py-4 text-ice">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <Check className="h-4 w-4 shrink-0" />
                      Menos de 15 segundos com link público e QR Code Pix
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-4 font-semibold text-ice">
                    Segurança de Custos &amp; BOM (RBAC)
                  </td>
                  <td className="px-5 py-4 text-silver/70">
                    <span className="inline-flex items-center gap-1.5 text-rose-300">
                      <XCircle className="h-4 w-4 shrink-0" />
                      Aba de custo visível ou risco de envio acidental ao cliente
                    </span>
                  </td>
                  <td className="px-5 py-4 text-ice">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <Check className="h-4 w-4 shrink-0" />
                      3 perfis isolados (ADMIN, VENDEDOR, OFICINA) + PDF limpo
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-4 font-semibold text-ice">
                    Histórico &amp; Congelamento de Custos
                  </td>
                  <td className="px-5 py-4 text-silver/70">
                    <span className="inline-flex items-center gap-1.5 text-rose-300">
                      <XCircle className="h-4 w-4 shrink-0" />
                      Reajuste de chapa altera orçamentos antigos retroativamente
                    </span>
                  </td>
                  <td className="px-5 py-4 text-ice">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <Check className="h-4 w-4 shrink-0" />
                      Snapshot imutável de BOM e revisões auditáveis v1..vN
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Banner Final CTA */}
          <div className="mt-10 flex flex-col items-start justify-between gap-6 rounded-md border border-steel/40 bg-graphite p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald-400">
                <Terminal className="h-4 w-4" />
                <span>PRONTO PARA PRODUÇÃO // MULTI-TENANT</span>
              </div>
              <h3 className="mt-2 font-display text-2xl font-bold text-ice">
                Crie o workspace da sua empresa ou acesse sua conta corporativa.
              </h3>
              <p className="mt-1 text-sm text-silver/75">
                Portão de entrada em Dark Mode Sens Labs; painel operacional
                interno em Light Mode de alta legibilidade para vendas e oficina.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/login?tab=login"
                className="inline-flex items-center gap-2 rounded-md border border-steel/45 bg-obsidian px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-silver transition hover:border-silver hover:text-ice"
              >
                <Layers className="h-4 w-4" />
                <span>Entrar no Workspace</span>
              </Link>
              <Link
                href={registerHref}
                className="inline-flex items-center gap-2 rounded-md border border-silver/30 bg-ice px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver"
              >
                <span>Criar Novo Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-steel/25 bg-obsidian/95 py-6">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 font-mono text-[11px] text-steel sm:flex-row sm:items-center sm:px-6">
          <span>
            SENS LABS SOFTWARE HOUSE // ORCAEXATO MICRO-CPQ
            (orcaexato.senslabs.com.br)
          </span>
          <span className="text-titanium">
            PRECIFICAÇÃO EM CENTAVOS • MEDIDAS EM MILÍMETROS • MARGEM TRAVADA
          </span>
        </div>
      </footer>
    </div>
  );
}
