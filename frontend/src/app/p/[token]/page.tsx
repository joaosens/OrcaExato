"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Phone,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { api, ApiError, PublicQuote } from "@/lib/api";
import {
  formatBpsToPercent,
  formatCentsToBRL,
  formatDateBR,
  formatDateTimeBR,
  formatDimensionsMm,
} from "@/lib/formatters";

export default function PublicQuotePortalPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [quote, setQuote] = useState<PublicQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [approverName, setApproverName] = useState("");
  const [approverDoc, setApproverDoc] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  useEffect(() => {
    let active = true;
    const loadPublic = async () => {
      setLoading(true);
      try {
        const data = await api.getPublicQuote(token);
        if (active) setQuote(data);
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Proposta não encontrada."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPublic();
    return () => {
      active = false;
    };
  }, [token]);

  const handleCopyPix = async () => {
    if (!quote?.pix_brcode) return;
    try {
      await navigator.clipboard.writeText(quote.pix_brcode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2200);
    } catch {
      window.prompt("Copie o código Pix Copia-e-Cola:", quote.pix_brcode);
    }
  };

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    setApproveError(null);
    setSubmitting(true);
    try {
      const updated = await api.approvePublicQuote(
        token,
        approverName,
        approverDoc
      );
      setQuote(updated);
    } catch (err) {
      setApproveError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível aprovar a proposta."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center text-sm text-slate-500">
        Carregando proposta comercial...
      </div>
    );
  }

  if (loadError || !quote) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-md border border-rose-300/80 bg-white p-6 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-700" />
          <h1 className="mt-3 font-display text-lg font-bold text-obsidian">
            Proposta não localizada
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {loadError ?? "Verifique se o link recebido está completo."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Cabeçalho da Empresa (sem menu admin) */}
      <header className="rounded-md border border-steel/40 bg-obsidian p-5 text-ice shadow-lg sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block rounded-sm border border-silver/25 bg-graphite px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-silver">
                Proposta Comercial Digital
              </span>
              <span className="inline-block rounded-sm border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                Revisão v{quote.revision_number}
              </span>
            </div>
            <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-ice sm:text-2xl">
              {quote.company.company_name}
            </h1>
            <p className="mt-1 text-xs text-slate-300 tabular-nums">
              CNPJ: {quote.company.cnpj}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="block text-xs text-slate-400">Orçamento</span>
            <span className="text-lg font-extrabold text-white tabular-nums">
              {quote.quote_number}
            </span>
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-300 tabular-nums">
              <Calendar className="h-3.5 w-3.5" />
              Válido até {formatDateBR(quote.valid_until)}
            </p>
          </div>
        </div>
      </header>

      <main className="mt-5 space-y-5">
        {/* Dados do Cliente */}
        <section className="rounded-md border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Preparado para
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-obsidian">
            {quote.customer_name}
          </h2>
          <p className="text-xs text-slate-500">
            Contato: {quote.customer_phone}
            {quote.customer_document ? ` · Doc: ${quote.customer_document}` : ""}
          </p>
        </section>

        {/* Itens da Proposta */}
        <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-bold text-slate-900">
              Escopo e Especificações Sob Medida
            </h3>
          </div>

          <div className="divide-y divide-slate-100">
            {quote.items.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div>
                  <span className="font-mono text-xs font-semibold text-obsidian">
                    Item {idx + 1} · {item.template_name}
                  </span>
                  <p className="text-sm font-bold text-slate-900">
                    {item.item_label}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                    Medidas:{" "}
                    {formatDimensionsMm(
                      item.width_mm,
                      item.height_mm,
                      item.depth_mm
                    )}{" "}
                    · Quantidade: {item.quantity}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <span className="block text-xs text-slate-500 tabular-nums">
                    Unitário: {formatCentsToBRL(item.unit_price_cents)}
                  </span>
                  <span className="text-base font-extrabold text-slate-900 tabular-nums">
                    {formatCentsToBRL(item.line_total_cents)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 border-t border-slate-200 bg-slate-50 px-5 py-4">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums">
                {formatCentsToBRL(quote.subtotal_cents)}
              </span>
            </div>
            {quote.discount_cents > 0 && (
              <div className="flex justify-between text-sm text-emerald-700">
                <span>Desconto Especial</span>
                <span className="tabular-nums">
                  - {formatCentsToBRL(quote.discount_cents)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
              <span className="text-base font-bold text-slate-900">
                Valor Total
              </span>
              <span className="font-mono text-2xl font-bold text-obsidian tabular-nums">
                {formatCentsToBRL(quote.total_final_cents)}
              </span>
            </div>
          </div>
        </section>

        {/* Pagamento de Sinal via Pix (EMVCo BRCode + QR Code SVG) */}
        {quote.pix_brcode && quote.pix_qr_svg && quote.status !== "REJECTED" && (
          <section className="rounded-md border border-emerald-300/80 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Pagamento de Sinal via Pix
                  </h3>
                  <p className="text-xs text-slate-500">
                    Entrada de {formatBpsToPercent(quote.down_payment_bps)} para confirmação imediata do pedido
                  </p>
                </div>
              </div>
              <span className="rounded-sm border border-emerald-300/80 bg-emerald-50/75 px-3 py-1.5 font-mono text-base font-bold text-emerald-800 tabular-nums">
                {formatCentsToBRL(quote.down_payment_cents)}
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div
                className="h-44 w-44 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white p-2 shadow-inner [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: quote.pix_qr_svg }}
              />

              <div className="w-full space-y-3">
                <div className="rounded-sm border border-slate-200/80 bg-zinc-100/70 p-3 text-xs text-slate-600">
                  <p>
                    <strong className="text-slate-900">Favorecido:</strong>{" "}
                    {quote.pix_merchant_name}
                  </p>
                  <p className="mt-0.5 font-mono">
                    <strong className="font-sans text-slate-900">Chave Pix:</strong>{" "}
                    {quote.pix_key}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Pix Copia-e-Cola (EMVCo BRCode)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      readOnly
                      value={quote.pix_brcode}
                      className="w-full rounded-md border border-slate-300 bg-zinc-100/70 px-3 py-2 font-mono text-[11px] text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyPix()}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-obsidian px-4 py-2 text-xs font-bold text-ice transition hover:bg-graphite"
                    >
                      {copiedPix ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-400" />
                          <span>Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>Copiar Pix</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {quote.notes && (
          <section className="rounded-md border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Condições Comerciais e Observações
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">
              {quote.notes}
            </p>
          </section>
        )}

        {/* Card de Status / Aprovação em 1 Clique */}
        {quote.status === "APPROVED" ? (
          <section className="rounded-md border border-emerald-300/80 bg-emerald-50/75 p-6 text-emerald-950">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" />
              <div>
                <h3 className="text-lg font-extrabold text-emerald-900">
                  Orçamento Aprovado com Sucesso!
                </h3>
                <p className="mt-1 text-sm text-emerald-800">
                  Aprovação digital registrada para{" "}
                  <strong>{quote.approved_by_name}</strong> (CPF/CNPJ:{" "}
                  <span className="tabular-nums">{quote.approved_by_doc}</span>)
                  em{" "}
                  <strong className="tabular-nums">
                    {formatDateTimeBR(quote.approved_at)}
                  </strong>
                  .
                </p>
              </div>
            </div>
          </section>
        ) : quote.status === "REJECTED" || quote.is_expired ? (
          <section className="rounded-md border border-amber-300/80 bg-amber-50/75 p-5 text-amber-900">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              <div>
                <h3 className="text-base font-bold">
                  {quote.status === "REJECTED"
                    ? "Esta proposta foi encerrada."
                    : "O prazo de validade desta proposta expirou."}
                </h3>
                <p className="mt-1 text-xs">
                  Entre em contato com {quote.company.company_name} pelo WhatsApp{" "}
                  {quote.company.phone_whatsapp} para solicitar atualização.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleApprove}
            className="rounded-md border border-obsidian bg-white p-5 sm:p-6"
          >
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-5 w-5 text-obsidian" />
              <h3 className="text-base font-extrabold text-slate-900">
                Aprovar Orçamento Agora
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Confirme seus dados abaixo para autorizar o início da medição final e produção.
            </p>

            {approveError && (
              <div className="mt-3 rounded-md border border-rose-300/80 bg-rose-50/75 px-3 py-2 text-xs font-semibold text-rose-800">
                {approveError}
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  CPF ou CNPJ *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={approverDoc}
                  onChange={(e) => setApproverDoc(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 font-mono text-sm tabular-nums focus:border-obsidian focus:outline-none focus:ring-1 focus:ring-obsidian"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-emerald-800 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-900 disabled:opacity-50"
            >
              <ShieldCheck className="h-5 w-5" />
              {submitting
                ? "Registrando Aprovação..."
                : `Aprovar Proposta (${formatCentsToBRL(quote.total_final_cents)})`}
            </button>
          </form>
        )}

        <footer className="flex items-center justify-center gap-2 pt-2 text-xs text-slate-400">
          <Phone className="h-3.5 w-3.5" />
          <span>
            Dúvidas? Fale com {quote.company.company_name}:{" "}
            {quote.company.phone_whatsapp}
          </span>
        </footer>
      </main>
    </div>
  );
}
