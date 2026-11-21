/**
 * Formatadores e parsers determinísticos sem aritmética de ponto flutuante para dinheiro.
 * Convenções:
 *  - Dinheiro: inteiros em centavos (R$ 1.450,90 = 145090)
 *  - Taxas/Margens/Perdas: inteiros em basis points (1% = 100 bps)
 *  - Medidas: inteiros em milímetros (1 m = 1000 mm)
 */

const UNIT_LABELS: Record<string, string> = {
  M2: "m²",
  ML: "m",
  UN: "un",
  HOUR: "h",
};

const NICHE_LABELS: Record<string, string> = {
  VIDRACARIA: "Vidraçaria",
  MARCENARIA: "Marcenaria",
  SERRALHERIA: "Serralheria",
  GERAL: "Geral",
};

const CATEGORY_LABELS: Record<string, string> = {
  CHAPA: "Chapa",
  VIDRO: "Vidro",
  PERFIL: "Perfil",
  FERRAGEM: "Ferragem",
  MAO_DE_OBRA: "Mão de Obra",
};

function groupThousandsBR(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatCentsToBRL(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const reais = Math.floor(abs / 100);
  const centavos = abs % 100;
  return `${sign}R$ ${groupThousandsBR(String(reais))},${String(centavos).padStart(2, "0")}`;
}

export function formatCentsToInputValue(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  const reais = Math.floor(safe / 100);
  const centavos = safe % 100;
  return `${reais},${String(centavos).padStart(2, "0")}`;
}

export function parseBRLToCents(raw: string): number {
  const trimmed = raw.trim().replace(/^R\$\s*/i, "");
  if (!trimmed) return 0;

  let integerDigits = "";
  let fractionDigits = "";

  if (trimmed.includes(",")) {
    const idx = trimmed.lastIndexOf(",");
    integerDigits = trimmed.slice(0, idx).replace(/\D/g, "");
    fractionDigits = trimmed.slice(idx + 1).replace(/\D/g, "");
  } else if (trimmed.includes(".")) {
    const idx = trimmed.lastIndexOf(".");
    const after = trimmed.slice(idx + 1).replace(/\D/g, "");
    if (after.length <= 2) {
      integerDigits = trimmed.slice(0, idx).replace(/\D/g, "");
      fractionDigits = after;
    } else {
      integerDigits = trimmed.replace(/\D/g, "");
      fractionDigits = "";
    }
  } else {
    integerDigits = trimmed.replace(/\D/g, "");
  }

  const whole = integerDigits ? parseInt(integerDigits, 10) : 0;
  const fracPadded = (fractionDigits + "00").slice(0, 2);
  const frac = parseInt(fracPadded, 10);
  return whole * 100 + frac;
}

export function formatBpsToPercent(bps: number): string {
  const safe = Number.isFinite(bps) ? Math.trunc(bps) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole},${String(frac).padStart(2, "0")}%`;
}

export function formatBpsToInputValue(bps: number): string {
  const safe = Math.max(0, Math.trunc(bps));
  const whole = Math.floor(safe / 100);
  const frac = safe % 100;
  return `${whole},${String(frac).padStart(2, "0")}`;
}

export function parsePercentToBps(raw: string): number {
  const trimmed = raw.trim().replace(/%/g, "");
  if (!trimmed) return 0;
  const sepIdx = trimmed.includes(",") ? trimmed.lastIndexOf(",") : trimmed.lastIndexOf(".");
  if (sepIdx === -1) {
    const digits = trimmed.replace(/\D/g, "");
    return digits ? parseInt(digits, 10) * 100 : 0;
  }
  const intDigits = trimmed.slice(0, sepIdx).replace(/\D/g, "");
  const fracDigits = trimmed.slice(sepIdx + 1).replace(/\D/g, "");
  const whole = intDigits ? parseInt(intDigits, 10) : 0;
  const frac = parseInt((fracDigits + "00").slice(0, 2), 10);
  return whole * 100 + frac;
}

export function formatMmToMetersLabel(mm: number): string {
  const safe = Math.max(0, Math.trunc(mm));
  const meters = Math.floor(safe / 1000);
  const rem = safe % 1000;
  const cm = Math.floor(rem / 10);
  return `${meters},${String(cm).padStart(2, "0")} m (${safe} mm)`;
}

export function formatDimensionsMm(
  widthMm: number,
  heightMm: number,
  depthMm = 0
): string {
  if (depthMm > 0) {
    return `${widthMm} × ${heightMm} × ${depthMm} mm`;
  }
  return `${widthMm} × ${heightMm} mm`;
}

export function formatMilliQty(milli: number, unitType: string): string {
  const safe = Math.max(0, Math.trunc(milli));
  const whole = Math.floor(safe / 1000);
  const frac = safe % 1000;
  const suffix = UNIT_LABELS[unitType] ?? unitType;
  if (unitType === "UN" && frac === 0) {
    return `${whole} ${suffix}`;
  }
  if (frac % 10 === 0) {
    return `${whole},${String(Math.floor(frac / 10)).padStart(2, "0")} ${suffix}`;
  }
  return `${whole},${String(frac).padStart(3, "0")} ${suffix}`;
}

export function getUnitLabel(unitType: string): string {
  return UNIT_LABELS[unitType] ?? unitType;
}

export function getNicheLabel(niche: string): string {
  return NICHE_LABELS[niche] ?? niche;
}

export function getCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("pt-BR");
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
