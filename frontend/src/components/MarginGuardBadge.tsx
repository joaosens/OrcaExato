import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { MarginHealth } from "@/lib/api";
import { formatBpsToPercent, formatCentsToBRL } from "@/lib/formatters";

interface MarginGuardBadgeProps {
  effectiveMarginBps?: number;
  minMarginBps?: number;
  targetMarginBps?: number;
  isMarginAllowed: boolean;
  marginHealth?: MarginHealth;
  minAllowedPriceCents?: number;
}

export function MarginGuardBadge({
  effectiveMarginBps,
  minMarginBps,
  targetMarginBps,
  isMarginAllowed,
  marginHealth,
  minAllowedPriceCents,
}: MarginGuardBadgeProps) {
  const hasInternalNumbers =
    typeof effectiveMarginBps === "number" && typeof minMarginBps === "number";

  const derivedHealth: MarginHealth =
    marginHealth ??
    (!isMarginAllowed
      ? "BLOCKED"
      : hasInternalNumbers && effectiveMarginBps < minMarginBps + 300
        ? "WARNING"
        : "HEALTHY");

  let wrapperClass =
    "border-emerald-300/80 bg-emerald-50/75 text-emerald-900";
  let title = "Margem Saudável";
  let Icon = CheckCircle2;

  if (derivedHealth === "BLOCKED") {
    wrapperClass = "border-rose-300/80 bg-rose-50/75 text-rose-900";
    title = "Margem Bloqueada pela Diretoria";
    Icon = ShieldAlert;
  } else if (derivedHealth === "WARNING") {
    wrapperClass = "border-amber-300/80 bg-amber-50/75 text-amber-900";
    title = "Atenção: Margem Próxima do Piso";
    Icon = AlertTriangle;
  }

  return (
    <div className={`rounded-md border p-3.5 ${wrapperClass}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-display text-sm font-bold">{title}</p>
            {hasInternalNumbers ? (
              <p className="font-mono text-xs opacity-85 tabular-nums">
                Piso travado: {formatBpsToPercent(minMarginBps)}
                {typeof targetMarginBps === "number"
                  ? ` · Alvo: ${formatBpsToPercent(targetMarginBps)}`
                  : ""}
              </p>
            ) : typeof minAllowedPriceCents === "number" ? (
              <p className="font-mono text-xs opacity-85 tabular-nums">
                Preço mínimo autorizado: {formatCentsToBRL(minAllowedPriceCents)}
              </p>
            ) : (
              <p className="text-xs opacity-85">
                Validação comercial pela política da empresa
              </p>
            )}
          </div>
        </div>
        {hasInternalNumbers ? (
          <div className="text-right">
            <span className="block font-mono text-[10px] font-medium uppercase tracking-wide opacity-80">
              Margem Líq.
            </span>
            <span className="font-mono text-lg font-extrabold tabular-nums">
              {formatBpsToPercent(effectiveMarginBps)}
            </span>
          </div>
        ) : (
          <span className="rounded-sm border border-current/20 bg-white/80 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider">
            {derivedHealth === "HEALTHY"
              ? "Liberado"
              : derivedHealth === "WARNING"
                ? "Limite"
                : "Bloqueado"}
          </span>
        )}
      </div>
    </div>
  );
}
