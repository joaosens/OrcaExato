"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import {
  api,
  ApiError,
  AuthSession,
  setStoredSession,
  UserRole,
} from "@/lib/api";

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  email: string;
  description: string;
  badgeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: "ADMIN",
    title: "Diretoria / Admin",
    email: "admin@orcaexato.com.br",
    description:
      "Acesso total: custos diretos, margens, catálogo de insumos, fórmulas AST, revisões, oficina e Pix.",
    badgeClass: "border-steel/45 bg-elevated text-ice",
    icon: ShieldCheck,
  },
  {
    role: "VENDEDOR",
    title: "Comercial / Vendedor",
    email: "vendedor@orcaexato.com.br",
    description:
      "Simulador CPQ com trava de margem e revisões. Zero exposição de custos internos ou BOM.",
    badgeClass: "border-emerald-500/35 bg-emerald-950/50 text-emerald-300",
    icon: UserCheck,
  },
  {
    role: "OFICINA",
    title: "Oficina / Produção",
    email: "oficina@orcaexato.com.br",
    description:
      "Painel exclusivo de ordens físicas, separação de insumos e Plano de Corte 2D sem preços.",
    badgeClass: "border-amber-500/35 bg-amber-950/50 text-amber-300",
    icon: Wrench,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@orcaexato.com.br");
  const [password, setPassword] = useState("demo123");
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const finishAuth = (session: AuthSession) => {
    setStoredSession(session);
    if (session.user.role === "OFICINA") {
      router.push("/workshop");
    } else {
      router.push("/");
    }
  };

  const handleFormLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoadingKey("form");
    try {
      const session = await api.login(email, password);
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Falha ao autenticar. Verifique e-mail e senha."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  const handleDemoLogin = async (role: UserRole, tenantSlug: string) => {
    setErrorMsg(null);
    const key = `${tenantSlug}:${role}`;
    setLoadingKey(key);
    try {
      const session = await api.demoLogin(role, tenantSlug);
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Erro ao realizar login rápido de demonstração."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <AuthLayout
      productName="OrcaExato"
      productCode="CPQ-03"
      moduleTag="AUTH GATE // RBAC ENGINE"
      eyebrow="MOTOR PARAMÉTRICO INDUSTRIAL"
      title="OrcaExato Enterprise CPQ"
      subtitle="Plataforma multi-tenant de orçamentação paramétrica com trava de margem, RBAC por perfil, revisões auditáveis, corte 2D guilhotinado e Pix de sinal."
      domain="orcaexato.senslabs.com.br"
      maxWidth="wide"
    >
      <div className="space-y-7">
        {errorMsg && (
          <div className="rounded-md border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-center text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Cards 1-Click Tenant 1 */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-titanium" />
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-silver">
                Acesso Rápido 1-Clique — Atelier Metais, Vidros &amp; Planejados (Tenant 1)
              </h2>
            </div>
            <span className="rounded-sm border border-steel/35 bg-obsidian px-2.5 py-0.5 font-mono text-[11px] font-semibold text-titanium">
              Senha padrão: demo123
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isLoading = loadingKey === `atelier-metais:${card.role}`;
              return (
                <button
                  key={card.role}
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() => void handleDemoLogin(card.role, "atelier-metais")}
                  className="group flex flex-col justify-between rounded-md border border-steel/35 bg-obsidian/90 p-5 text-left transition hover:border-silver/60 hover:bg-elevated disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${card.badgeClass}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {card.role}
                      </span>
                      <span className="font-mono text-xs font-semibold text-silver group-hover:text-ice">
                        {isLoading ? "Entrando..." : "Entrar →"}
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-base font-bold text-ice">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-silver/70">
                      {card.description}
                    </p>
                  </div>
                  <p className="mt-4 border-t border-steel/25 pt-2.5 font-mono text-[11px] text-titanium">
                    {card.email}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tenant 2 + Formulário Tradicional */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-md border border-steel/35 bg-obsidian/75 p-5 lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <Building2 className="h-5 w-5 text-emerald-400/80" />
              <div>
                <h2 className="font-display text-base font-bold text-ice">
                  Tenant 2 — Marcenaria Prime Design Ltda
                </h2>
                <p className="text-xs text-silver/70">
                  Valide o isolamento multi-tenant com catálogo, alíquotas e Pix próprios.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-md border border-steel/25 bg-graphite p-4 text-xs text-silver/80">
              <p>
                <strong className="text-ice">Slug:</strong>{" "}
                <code className="rounded-sm border border-steel/30 bg-obsidian px-1.5 py-0.5 font-mono text-silver">
                  marcenaria-prime
                </code>
              </p>
              <p className="mt-1.5">
                Insumos exclusivos (ex:{" "}
                <code className="font-mono text-ice">MDF-GRAF-18</code>), margem
                mínima 18,00% e chave Pix independente.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(["ADMIN", "VENDEDOR", "OFICINA"] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() => void handleDemoLogin(role, "marcenaria-prime")}
                  className="rounded-md border border-emerald-500/35 bg-emerald-950/40 px-3 py-2.5 font-mono text-xs font-bold text-emerald-300 transition hover:border-emerald-400/60 hover:bg-emerald-950/70 disabled:opacity-50"
                >
                  {loadingKey === `marcenaria-prime:${role}`
                    ? "Entrando..."
                    : `Prime ${role}`}
                </button>
              ))}
            </div>
          </section>

          <form
            onSubmit={handleFormLogin}
            className="rounded-md border border-steel/35 bg-obsidian/75 p-5 lg:col-span-6"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-5 w-5 text-titanium" />
              <div>
                <h2 className="font-display text-base font-bold text-ice">
                  Login com E-mail e Senha
                </h2>
                <p className="text-xs text-silver/70">
                  Autenticação JWT HS256 determinística (PBKDF2-SHA256).
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                  E-mail Corporativo
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice focus:border-silver focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                  Senha
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice focus:border-silver focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingKey !== null}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-md border border-silver/30 bg-ice px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loadingKey === "form" ? "Autenticando..." : "Entrar na Conta"}
            </button>
          </form>
        </div>
      </div>
    </AuthLayout>
  );
}
