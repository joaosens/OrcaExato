"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  KeyRound,
  Lock,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import {
  api,
  ApiError,
  AuthSession,
  setStoredSession,
  TemplateNiche,
  UserRole,
} from "@/lib/api";

type AuthTab = "login" | "register";

const NICHE_OPTIONS: Array<{ value: TemplateNiche; label: string }> = [
  { value: "MARCENARIA", label: "Marcenaria & Planejados (MDF)" },
  { value: "VIDRACARIA", label: "Vidraçaria & Esquadrias" },
  { value: "SERRALHERIA", label: "Serralheria & Estruturas Metálicas" },
  { value: "GERAL", label: "Indústria / Sob Medida Geral" },
];

export default function LoginPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AuthTab>("login");
  const [simulatedPlanNote, setSimulatedPlanNote] = useState<string | null>(
    null
  );

  // Login State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Register Workspace State
  const [companyName, setCompanyName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [phoneWhatsapp, setPhoneWhatsapp] = useState("");
  const [niche, setNiche] = useState<TemplateNiche>("MARCENARIA");
  const [regFullName, setRegFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (tabParam === "register") {
      setActiveTab("register");
    } else if (tabParam === "login") {
      setActiveTab("login");
    }

    const licenses = params.get("licenses");
    const setup = params.get("setup");
    const erp = params.get("erp");
    if (licenses && setup && erp) {
      setSimulatedPlanNote(
        `Configuração da Calculadora CPQ: ${licenses} licenças · Setup ${setup} · ERP ${erp}`
      );
    }
  }, []);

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

  const handleDemoLogin = async (
    role: UserRole,
    resetToFree: boolean,
    key: string
  ) => {
    setErrorMsg(null);
    setLoadingKey(key);
    try {
      const session = await api.demoLogin(role, "atelier-metais", resetToFree);
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível iniciar a sessão de demonstração."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  const handleRegisterWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoadingKey("register");
    try {
      const session = await api.registerWorkspace({
        company_name: companyName.trim(),
        cnpj: cnpj.trim() || "00.000.000/0001-00",
        phone_whatsapp: phoneWhatsapp.trim() || "5511999999999",
        niche,
        full_name: regFullName.trim(),
        email: regEmail.trim(),
        password: regPassword,
      });
      finishAuth(session);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível criar o workspace. Confira os dados informados."
      );
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <AuthLayout
      productName="OrcaExato"
      productCode="CPQ-03"
      moduleTag="AUTH GATE // WORKSPACE & RBAC"
      eyebrow="PORTÃO DE ENTRADA SENS LABS"
      title="OrcaExato Enterprise CPQ"
      subtitle="Entre no workspace da sua empresa ou provisione um novo ambiente isolado com trava de margem, fórmulas AST e geração automática de propostas."
      domain="orcaexato.senslabs.com.br"
      maxWidth="wide"
    >
      <div className="space-y-6">
        {/* Barra Superior de Navegação + Abas Claras (Entrar vs Novo Workspace) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-steel/30 pb-4">
          <div
            role="tablist"
            aria-label="Modo de acesso ao workspace"
            className="inline-flex rounded-md border border-steel/40 bg-obsidian p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "login"}
              onClick={() => {
                setErrorMsg(null);
                setActiveTab("login");
              }}
              className={`inline-flex items-center gap-2 rounded-sm px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "login"
                  ? "bg-ice text-obsidian"
                  : "text-silver/75 hover:text-ice"
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Entrar</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "register"}
              onClick={() => {
                setErrorMsg(null);
                setActiveTab("register");
              }}
              className={`inline-flex items-center gap-2 rounded-sm px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "register"
                  ? "bg-ice text-obsidian"
                  : "text-silver/75 hover:text-ice"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Novo Workspace (Registrar)</span>
            </button>
          </div>

          <Link
            href="/landing"
            className="inline-flex items-center gap-1.5 rounded-sm border border-steel/40 bg-obsidian/80 px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-silver transition hover:border-silver hover:text-ice"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Calculadora CPQ &amp; Preview PDF</span>
          </Link>
        </div>

        {errorMsg && (
          <div className="rounded-md border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-center text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        {activeTab === "register" ? (
          /* ABA 2: NOVO WORKSPACE (REGISTRAR) */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-md border border-steel/35 bg-obsidian/80 p-5 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-base font-bold text-ice">
                  Provisionamento Multi-Tenant Instantâneo
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-silver/75">
                Ao criar um novo workspace, o OrcaExato gera um{" "}
                <strong className="text-ice">tenant isolado</strong> com
                parâmetros fiscais, trava de margem mínima padrão (15,00%),
                insumos iniciais e seu primeiro template paramétrico AST pronto
                para simular e gerar PDFs.
              </p>

              {simulatedPlanNote && (
                <div className="rounded-sm border border-emerald-500/40 bg-emerald-950/35 p-3 font-mono text-[11px] text-emerald-200">
                  <span className="block font-bold uppercase text-emerald-300">
                    ESCOPO PRÉ-SELECIONADO
                  </span>
                  <span className="mt-1 block">{simulatedPlanNote}</span>
                </div>
              )}

              <ul className="space-y-2 border-t border-steel/25 pt-4 font-mono text-[11px] text-silver/80">
                <li>• Dinheiro em centavos inteiros (zero float)</li>
                <li>• Fórmulas AST auditáveis (zero eval)</li>
                <li>• Área logada em Light Mode B2B de alta legibilidade</li>
                <li>• Exportação imediata de PDF Comercial e Ordem 2D</li>
              </ul>
            </div>

            <form
              onSubmit={handleRegisterWorkspace}
              className="rounded-md border border-steel/35 bg-obsidian/80 p-5 lg:col-span-7"
            >
              <div className="flex items-center gap-2.5 border-b border-steel/25 pb-3">
                <Building2 className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="font-display text-base font-bold text-ice">
                    Novo Workspace (Registrar Empresa)
                  </h2>
                  <p className="text-xs text-silver/70">
                    Você entrará automaticamente como Diretoria / ADMIN do novo
                    workspace.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    Razão Social / Nome da Empresa
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Ex: Esquadrias Alvorada Ltda"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    CNPJ (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="00.000.000/0001-00"
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 font-mono text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    WhatsApp Comercial (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="5511999999999"
                    value={phoneWhatsapp}
                    onChange={(e) => setPhoneWhatsapp(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 font-mono text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    Segmento Principal (Template Inicial)
                  </label>
                  <select
                    value={niche}
                    onChange={(e) => setNiche(e.target.value as TemplateNiche)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice focus:border-silver focus:outline-none"
                  >
                    {NICHE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    Seu Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Ex: Fernanda Almeida"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    E-mail Corporativo (Admin)
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="voce@suaempresa.com.br"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    Senha de Acesso (mín. 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loadingKey !== null}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-md border border-silver/30 bg-ice px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver disabled:opacity-50"
              >
                <PlusCircle className="h-4 w-4" />
                {loadingKey === "register"
                  ? "Provisionando Workspace..."
                  : "Criar Workspace & Acessar Painel"}
              </button>
            </form>
          </div>
        ) : (
          /* ABA 1: ENTRAR NO WORKSPACE */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col justify-between space-y-5 rounded-md border border-steel/35 bg-obsidian/80 p-5 lg:col-span-5">
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h2 className="font-display text-base font-bold text-ice">
                    Acesso Corporativo Isolado (RBAC)
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-silver/75">
                  Cada conta é vinculada a um único workspace e papel de
                  segurança (<code className="font-mono text-ice">ADMIN</code>,{" "}
                  <code className="font-mono text-ice">VENDEDOR</code> ou{" "}
                  <code className="font-mono text-ice">OFICINA</code>), garantindo
                  que custos diretos e regras industriais nunca vazem para fora
                  da diretoria.
                </p>

                <ul className="space-y-2 border-t border-steel/25 pt-4 font-mono text-[11px] text-silver/80">
                  <li>• Autenticação JWT HS256 &amp; PBKDF2-SHA256</li>
                  <li>• Painel interno Light Mode de alta legibilidade</li>
                  <li>• Trava matemática contra descontos abaixo do piso</li>
                </ul>
              </div>

              <div className="rounded-sm border border-steel/30 bg-graphite p-4">
                <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  TESTE EM 1 CLIQUE (SEM DIGITAR SENHA)
                </span>
                <p className="mt-1 text-xs text-silver/80">
                  Simule a jornada completa nos 3 perfis ou teste o Checkout Mercado Pago:
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={loadingKey !== null}
                    onClick={() => void handleDemoLogin("ADMIN", false, "demo-admin")}
                    className="rounded-sm border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-2 text-left font-mono text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-950/60 disabled:opacity-50"
                  >
                    Diretoria (ADMIN • PRO)
                  </button>
                  <button
                    type="button"
                    disabled={loadingKey !== null}
                    onClick={() => void handleDemoLogin("ADMIN", true, "demo-free")}
                    className="rounded-sm border border-amber-500/40 bg-amber-950/35 px-2.5 py-2 text-left font-mono text-[11px] font-semibold text-amber-200 transition hover:bg-amber-950/60 disabled:opacity-50"
                  >
                    Testar Paywall (Plano FREE)
                  </button>
                  <button
                    type="button"
                    disabled={loadingKey !== null}
                    onClick={() => void handleDemoLogin("VENDEDOR", false, "demo-seller")}
                    className="rounded-sm border border-steel/40 bg-obsidian px-2.5 py-2 text-left font-mono text-[11px] font-semibold text-silver transition hover:border-silver hover:text-ice disabled:opacity-50"
                  >
                    Comercial (VENDEDOR)
                  </button>
                  <button
                    type="button"
                    disabled={loadingKey !== null}
                    onClick={() => void handleDemoLogin("OFICINA", false, "demo-shop")}
                    className="rounded-sm border border-steel/40 bg-obsidian px-2.5 py-2 text-left font-mono text-[11px] font-semibold text-silver transition hover:border-silver hover:text-ice disabled:opacity-50"
                  >
                    Produção (OFICINA 2D)
                  </button>
                </div>
              </div>

              <div className="rounded-sm border border-steel/30 bg-graphite p-4">
                <p className="text-xs text-silver/80">
                  Ainda não possui workspace?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setActiveTab("register");
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-emerald-400 transition hover:text-emerald-300"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Criar Novo Workspace agora →</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleFormLogin}
              className="rounded-md border border-steel/35 bg-obsidian/80 p-5 lg:col-span-7"
            >
              <div className="flex items-center gap-2.5 border-b border-steel/25 pb-3">
                <KeyRound className="h-5 w-5 text-titanium" />
                <div>
                  <h2 className="font-display text-base font-bold text-ice">
                    Entrar com E-mail e Senha
                  </h2>
                  <p className="text-xs text-silver/70">
                    Informe suas credenciais corporativas para acessar o painel
                    comercial ou da oficina.
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    E-mail Corporativo
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="voce@suaempresa.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2.5 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold uppercase tracking-wider text-titanium">
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-md border border-steel/45 bg-graphite px-3 py-2.5 text-sm text-ice placeholder:text-steel focus:border-silver focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loadingKey !== null}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-md border border-silver/30 bg-ice px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-obsidian transition hover:bg-silver disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {loadingKey === "form"
                  ? "Autenticando..."
                  : "Entrar no Workspace"}
              </button>
            </form>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
