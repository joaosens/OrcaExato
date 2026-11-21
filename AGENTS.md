# AGENTS.md — OrcaExato (Micro-CPQ & Parametric Quoting Blueprint)

## 0. Diretriz de Execução Autônoma (One-Shot Build)

Você é um Staff Software Engineer autônomo responsável por construir o MVP completo e funcional do **OrcaExato** (Motor Determinístico de Orçamentação Paramétrica, Precificação com Margem Travada e Aprovação de Propostas para Marcenarias, Vidraçarias e Serralherias) de ponta a ponta, sem parar para pedir confirmações triviais.

### Regras Inegociáveis de Engenharia:

1. **Zero Ponto Flutuante (`float`) para Dinheiro:** Todos os valores monetários no backend, banco de dados e frontend DEVEM ser armazenados e trafegados como inteiros em **centavos** (`int` / `BIGINT`, ex: R\$ 1.450,90 = `145090`) ou `Decimal` com arredondamento explícito (`ROUND_HALF_UP`).
2. **Medidas Inteira em Milímetros (`mm`) e Taxas em Basis Points (`bps`):** Todas as dimensões físicas de entrada devem ser inteiros em milímetros ($1\text{ m} = 1000\text{ mm}$) e todos os percentuais (perda, impostos, comissão, margem) inteiros em *basis points* ($1\% = 100\text{ bps}$, $100\% = 10000\text{ bps}$).
3. **Avaliação Matemática 100% Segura (Proibido `eval()`):** O motor de fórmulas paramétricas DEVE usar árvore sintática abstrata (`ast` do Python) restrita apenas a operadores aritméticos básicos e funções matemáticas na *whitelist* (`ceil`, `floor`, `min`, `max`, `round`). Qualquer tentativa de acesso a atributos ou execução arbitrária deve lançar erro imediato.
4. **Zero Dependências Nativas Frágeis para PDF:** Utilize exclusivamente `fpdf2` (pure Python) para geração de PDFs no backend, garantindo build imediato em Linux, macOS ou Windows sem depender de bibliotecas C externas (como Cairo/Pango/GTK).
5. **Execução Offline-Ready (Zero Bloqueio de Credenciais):** Configure o banco padrão para rodar imediatamente via **SQLite local** (`sqlite:///./orcaexato.db`) na ausência de `DATABASE_URL`, mantendo compatibilidade total com PostgreSQL/Supabase via SQLModel.
6. **Zero Placeholders:** É proibido deixar `TODO`, `FIXME`, `pass`, funções vazias ou rotas mockadas. Rode os testes e o build ao final de cada fase antes de avançar.
7. **Identidade Visual & Design System Híbrido Sens Labs (Proibido Template Genérico):** É estritamente proibido desfazer, sobrescrever ou substituir o Design System da **Sens Labs** por estética genérica de template Tailwind/MUI (`rounded-xl`, `rounded-2xl`, `rounded-full` ou paleta `indigo`/`blue` padrão). Qualquer manutenção ou refatoração de frontend DEVE preservar os tokens de `tailwind.config.js` / `tailwind.config.ts` e `globals.css`, o monograma hexagonal oficial `SL` e a estratégia híbrida:
   * **Portão de Entrada (`AuthLayout.tsx`, `/login` e cabeçalho dark do portal público `/p/[token]`):** 100% Dark Mode Sens Labs (`obsidian #121214`, `graphite #18181b`, `elevated #1e1e22`, `steel #71717a`, `titanium #a1a1aa`, `silver #e4e4e7`, `ice #fafafa`, fundo `bg-blueprint-grid`, hairline metálico superior e corner brackets técnicos).
   * **Chão de Fábrica (`DashboardLayout.tsx`, Painéis Internos e Oficina `/workshop`):** Light Mode B2B de alta legibilidade (`bg-slate-50`, superfícies frias `bg-zinc-100`, cards `bg-white border-slate-200`, ações primárias em `bg-obsidian text-ice hover:bg-graphite`), geometria seca e afiada (`rounded-md` e `rounded-sm`), tipografia técnica (`font-display` *Space Grotesk* em títulos, `font-sans` *Inter* em tabelas/corpo, `font-mono tabular-nums` *JetBrains Mono* em dimensões `mm`, fórmulas AST, margem `bps` e valores em centavos/BRL) e badges de status/margem corporativos dessaturados (`emerald-50/75 border-emerald-300/80 text-emerald-800`, `amber-50/75 border-amber-300/80 text-amber-800`, `rose-50/75 border-rose-300/80 text-rose-800`).

---

## 1. Visão do Produto & Core Loop

Marcenarias, vidraçarias, marmorarias e serralherias perdem dinheiro diariamente calculando orçamentos em planilhas quebradas: esquecem o fator de perda de corte/retalho, omitem ferragens/mão de obra, confundem *markup* com margem real sobre a venda e demoram horas para formatar um PDF profissional.

**Fluxo Ponta a Ponta:**

1. A empresa configura seus **Parâmetros Financeiros Globais** (imposto sobre nota, comissão de venda, margem líquida alvo e margem mínima travada) e seu **Catálogo de Insumos** (chapas por $\text{m}^2$, perfis por metro linear, ferragens por unidade, hora-homem de fabricação/instalação).
2. A empresa cria (ou usa os templates pré-carregados) **Produtos Paramétricos** (ex: *Box de Vidro Temperado 8mm*, *Armário Sob Medida MDF 18mm*, *Portão Basculante Metalon*), definindo variáveis de entrada (`largura_mm`, `altura_mm`, `profundidade_mm`) e fórmulas determinísticas de consumo de cada insumo + fator de perda (%).
3. O vendedor abre o **Simulador de Orçamento**, seleciona o cliente, adiciona itens informando apenas as medidas em milímetros e vê instantaneamente o preço final sugerido, com trava automática contra descontos que violem a margem mínima da empresa.
4. Com 1 clique, o sistema gera:
   * **Proposta Comercial em PDF** (visão limpa para o cliente, ocultando custos internos e lista de insumos).
   * **Link Público de Aprovação (`/p/[public_token]`)** onde o cliente visualiza o escopo no celular e aprova digitalmente (registrando nome, CPF/CNPJ e data/hora).
   * **Ordem de Produção / Lista de Materiais (BOM PDF/View)** exclusiva para a oficina com quantidades exatas de insumos e cortes calculados.

---

## 2. Stack Técnica & Estrutura do Monorepo

* **Backend:** Python 3.11+, FastAPI, SQLModel (SQLAlchemy + Pydantic v2), `fpdf2` (geração determinística de PDF em memória), Pytest.
* **Frontend:** Next.js 14+ (App Router), TypeScript estrito, Tailwind CSS, Lucide React.
* **Banco de Dados:** SQLite local por padrão (`DATABASE_URL=sqlite:///./orcaexato.db`), pronto para PostgreSQL.

### Árvore de Diretórios Obrigatória

```
orca-exato/
├── AGENTS.md
├── Makefile
├── docker-compose.yml
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py                     # Entrypoint FastAPI + CORS + Healthcheck
│   │   ├── config.py                   # Pydantic Settings (DATABASE_URL, CORS_ORIGINS)
│   │   ├── db.py                       # Engine SQLModel + Session dependency
│   │   ├── seed.py                     # Seed rico com 3 nichos reais (Vidraçaria, Marcenaria, Serralheria)
│   │   ├── models/
│   │   │   └── entities.py             # Tabelas: CompanyConfig, Material, ProductTemplate, BomRule, Quote, QuoteItem, QuoteItemCost
│   │   ├── schemas/
│   │   │   └── api.py                  # Contratos Pydantic v2 estritos
│   │   ├── modules/
│   │   │   ├── formula_engine/         # Avaliador AST seguro sem eval() + validação de variáveis
│   │   │   │   └── ast_evaluator.py
│   │   │   ├── pricing_engine/         # Explosão de BOM, perda de corte, divisor de margem e trava de desconto
│   │   │   │   └── calculator.py
│   │   │   └── pdf_generator/          # Gerador fpdf2: PDF Comercial (Cliente) e Ordem de Produção (Oficina)
│   │   │       └── builder.py
│   │   └── api/
│   │       ├── routes_config.py        # Configuração de impostos, comissões e travas de margem + Seed
│   │       ├── routes_materials.py     # CRUD de insumos (M2, ML, UN, HORA) e atualização rápida de preços
│   │       ├── routes_templates.py     # CRUD de templates paramétricos + preview/teste de fórmula em tempo real
│   │       ├── routes_quotes.py        # Criação de orçamentos, simulação instantânea, desconto e download PDFs
│   │       └── routes_public.py        # Consulta e aprovação de proposta via public_token sem expor custos internos
│   └── tests/
│       ├── test_ast_evaluator.py
│       ├── test_pricing_calculator.py
│       └── test_e2e_quote_flow.py
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── next.config.mjs
    ├── tailwind.config.js
    ├── tailwind.config.ts
    └── src/
        ├── app/
        │   ├── globals.css
        │   ├── layout.tsx
        │   ├── login/page.tsx          # Portão de Entrada (AuthLayout Dark Mode Sens Labs)
        │   ├── page.tsx                # Dashboard Comercial: Pipeline R$, Taxa de Aprovação, Margem Média e Atalhos
        │   ├── quotes/new/page.tsx     # Simulador CPQ interativo em tempo real + Semáforo de Margem
        │   ├── quotes/[id]/page.tsx    # Detalhe do Orçamento: PDF Cliente, BOM Oficina e Link WhatsApp
        │   ├── catalog/page.tsx        # Gestão de Insumos (preços/unidades) e Templates de Fórmulas
        │   ├── settings/page.tsx       # Regras Financeiras Globais (Impostos, Comissão, Margem Mínima Travada)
        │   └── p/[token]/page.tsx      # Portal Público do Cliente (Mobile-First) com Aprovação em 1 Clique
        ├── components/
        │   ├── AuthLayout.tsx          # Shell Dark Mode Sens Labs para Login/Portão de Entrada
        │   ├── DashboardLayout.tsx     # Shell Light Mode "Chão de Fábrica" com monograma SL, cantos secos e superfícies zinc/slate
        │   ├── ParametricConfigurator.tsx
        │   ├── MarginGuardBadge.tsx
        │   ├── FormulaBuilderCard.tsx
        │   └── QuoteStatusPill.tsx
        └── lib/
            ├── api.ts                  # Cliente HTTP tipado
            └── formatters.ts           # Formatadores determinísticos: centavos -> BRL, bps -> %, mm -> m/cm
```

---

## 3. Modelagem Matemática & Contratos Canônicos

### 3.1 Convenções de Unidades e Fórmulas de Engenharia

1. **Unidades de Insumo (`unit_type`):**
   * `"M2"` (Metro quadrado — custo por $1\text{ m}^2$)
   * `"ML"` (Metro linear — custo por $1\text{ m}$)
   * `"UN"` (Unidade inteira — ex: dobradiças, puxadores, kits de roldana, onde a fórmula usa `ceil(...)`)
   * `"HOUR"` (Hora técnica — fabricação ou instalação)

2. **Cálculo de Consumo com Fator de Perda (Waste/Scrap):**
   Para cada regra na Lista de Materiais (*Bill of Materials* — `BomRule`), a fórmula AST avalia a quantidade líquida $Q_{\text{líquida}}$ na unidade do insumo (ex: `(largura_mm * altura_mm) / 1000000` para área em $\text{m}^2$). Aplicando o percentual de perda $\text{waste\_bps}$:

   $$Q_{\text{bruta}} = Q_{\text{líquida}} \times \left(1 + \frac{\text{waste\_bps}}{10000}\right)$$

   *(Se `unit_type == "UN"` e a flag `round_up_unit == True`, aplicar $Q_{\text{bruta}} = \lceil Q_{\text{bruta}} \rceil$ antes de multiplicar pelo custo unitário).*

   O custo total daquele insumo em centavos para o item é:

   $$C_{\text{insumo}} = \text{round}\left(Q_{\text{bruta}} \times \text{unit\_cost\_cents}\right)$$

3. **Precificação por Divisor de Margem Real (Markup por Dentro):**
   Seja $C_{\text{direto}} = \sum C_{\text{insumo}}$ a soma dos custos diretos de todos os insumos e mão de obra do item. Dados os parâmetros da empresa em *basis points*: imposto ($\tau$), comissão ($\gamma$) e margem líquida alvo ($\mu$). A soma das deduções sobre a receita bruta deve satisfazer $\tau + \gamma + \mu < 9500\text{ bps}$ ($95\%$). O preço de venda sugerido em centavos é:

   $$P_{\text{sugerido}} = \left\lceil \frac{C_{\text{direto}} \times 10000}{10000 - (\tau + \gamma + \mu)} \right\rceil$$

4. **Validação de Desconto e Margem Líquida Efetiva (Margin Guard):**
   Quando o vendedor aplica um desconto em centavos $D$ gerando $P_{\text{final}} = P_{\text{sugerido}} - D$, a margem líquida real obtida em `bps` é:

   $$\mu_{\text{real}} = \left\lfloor \frac{P_{\text{final}} - C_{\text{direto}}}{P_{\text{final}}} \times 10000 \right\rfloor - \tau - \gamma$$

   * Se $\mu_{\text{real}} < \text{min\_margin\_bps}$ (margem mínima travada pela diretoria), o motor DEVE bloquear o salvamento/envio como proposta válida (`HTTP 422 Unprocessable Entity` com detalhe exato do desconto máximo permitido em centavos).

### 3.2 Entidades do Banco (`entities.py`)

1. **`CompanyConfig`**: `id`, `company_name`, `cnpj`, `phone_whatsapp`, `tax_bps` (ex: `600` = $6\%$), `commission_bps` (ex: `500` = $5\%$), `target_margin_bps` (ex: `2500` = $25\%$), `min_margin_bps` (ex: `1500` = $15\%$), `quote_validity_days` (default `7`).
2. **`Material`**: `id`, `code` (único, ex: `"MDF-BR-18"`), `name`, `category` (`"CHAPA"`, `"VIDRO"`, `"PERFIL"`, `"FERRAGEM"`, `"MAO_DE_OBRA"`), `unit_type` (`"M2"`, `"ML"`, `"UN"`, `"HOUR"`), `unit_cost_cents`, `active` (`bool`), `updated_at`.
3. **`ProductTemplate`**: `id`, `name`, `niche` (`"VIDRACARIA"`, `"MARCENARIA"`, `"SERRALHERIA"`, `"GERAL"`), `description`, `allow_depth` (`bool`), `min_width_mm`, `max_width_mm`, `min_height_mm`, `max_height_mm`.
4. **`BomRule`**: `id`, `template_id`, `material_id`, `quantity_formula` (string AST, ex: `"(largura_mm * altura_mm) / 1000000"` ou `"ceil(altura_mm / 600) * 2"`), `waste_bps` (ex: `1500` para $15\%$ de retalho), `round_up_unit` (`bool`).
5. **`Quote`**:
   * `id`, `quote_number` (sequencial amigável, ex: `ORC-2026-0001`), `public_token` (`UUID4` único indexado), `customer_name`, `customer_phone`, `customer_document` (opcional), `status` (`"DRAFT"`, `"SENT"`, `"APPROVED"`, `"REJECTED"`), `subtotal_suggested_cents`, `discount_cents`, `total_final_cents`, `total_direct_cost_cents`, `effective_margin_bps`, `notes`, `valid_until`, `approved_at`, `approved_by_name`, `approved_by_doc`, `created_at`.
6. **`QuoteItem`**:
   * `id`, `quote_id`, `template_id`, `item_label` (ex: `"Suíte Casal - Box Frontal"`), `width_mm`, `height_mm`, `depth_mm`, `quantity`, `unit_direct_cost_cents`, `unit_suggested_price_cents`, `line_total_suggested_cents`.
7. **`QuoteItemCost`** (Snapshot Congelado da BOM):
   * `id`, `quote_item_id`, `material_code`, `material_name`, `unit_type`, `net_qty_milli` (quantidade líquida $\times 1000$ como inteiro para auditoria), `gross_qty_milli`, `unit_cost_snapshot_cents`, `total_cost_cents`.
   * *Regra Crítica de Domínio:* Congelar o custo dos insumos no momento do cálculo para que reajustes futuros na tabela de `Material` não alterem retroativamente propostas já enviadas ou aprovadas.

---

## 4. Especificação dos Módulos Core

### Módulo A: `formula_engine/ast_evaluator.py`

1. Parsear a expressão usando `ast.parse(expr, mode="eval")`.
2. Permitir estritamente nós: `ast.Expression`, `ast.BinOp` (`Add`, `Sub`, `Mult`, `Div`), `ast.UnaryOp` (`USub`, `UAdd`), `ast.Constant` (int/float), `ast.Name` e `ast.Call`.
3. Variáveis permitidas no contexto: `largura_mm`, `altura_mm`, `profundidade_mm`, `quantidade`.
4. Funções permitidas em `ast.Call`: `ceil`, `floor`, `min`, `max`, `round`.
5. Bloquear divisão por zero, resultados negativos ($\le 0$ onde exigido consumo positivo), expressões com mais de 300 caracteres ou qualquer nó `ast.Attribute`, `ast.Import`, `ast.Subscript` ou `ast.Lambda`, levantando `FormulaValidationError` amigável.

### Módulo B: `pricing_engine/calculator.py`

1. Receber dimensões do item e validar limites físicos do `ProductTemplate` (`min_width_mm <= width_mm <= max_width_mm`, etc.).
2. Iterar por todas as `BomRule` do template, calcular $Q_{\text{líquida}}$ e $Q_{\text{bruta}}$ usando `Decimal` de alta precisão e converter custos para centavos inteiros com `ROUND_HALF_UP`.
3. Consolidar custo direto total, calcular preço sugerido via divisor de margem real, validar `discount_cents` contra `min_margin_bps` e retornar tanto a visão executiva (margem em R\$ e `%`) quanto a explosão detalhada da BOM.
4. Fornecer função `simulate_quote_preview(...)` stateless para que o frontend atualize o preço em tempo real conforme o vendedor digita as medidas ou arrasta o controle de desconto.

### Módulo C: `pdf_generator/builder.py` (`fpdf2`)

Gerar dois documentos PDF distintos em memória (`bytes`) com layout corporativo limpo (tabelas alinhadas, cabeçalho com dados da empresa e rodapé paginado):

1. **PDF Proposta Comercial (`generate_client_proposal_pdf`):**
   * Contém: Cabeçalho da empresa, número do orçamento, validade, dados do cliente, tabela de ambientes/itens com medidas em metros/milímetros (ex: $1800 \times 2100\text{ mm}$), quantidades, subtotal, desconto concedido, **Valor Total Final (R\$)** e condições comerciais.
   * **Segurança de Negócio:** NUNCA exibir `total_direct_cost_cents`, `effective_margin_bps` ou lista interna de chapas/insumos neste PDF.
2. **PDF Ordem de Produção & Corte (`generate_workshop_bom_pdf`):**
   * Exclusivo para uso interno da oficina/compras: lista cada item vendido com medidas exatas e consolida o **Mapa de Compra/Separação de Insumos** somando todas as quantidades brutas por `material_code` (ex: total de $\text{m}^2$ de MDF, total de metros de perfil, total de kits de ferragem).

---

## 5. Contratos de API REST (FastAPI)

* `GET /api/health` -> `{"status": "ok"}`
* `POST /api/demo/seed` -> Popula empresa, 12 insumos realistas e 3 templates completos (*Box Vidro Temperado 8mm*, *Armário Planejado MDF 18mm 2 Portas*, *Portão Serralheria Metalon*) + 3 orçamentos de exemplo. Idempotente (executar automaticamente no startup se o banco estiver vazio!).
* `GET /api/config` & `PUT /api/config` -> Lê e atualiza `CompanyConfig`.
* `GET /api/materials`, `POST /api/materials`, `PATCH /api/materials/{id}` -> Gestão do catálogo de insumos e reajuste rápido de custo unitário.
* `GET /api/templates`, `POST /api/templates`, `POST /api/templates/validate-formula` -> Gestão de templates paramétricos e endpoint para testar uma fórmula AST ao vivo passando medidas de exemplo.
* `POST /api/quotes/simulate` -> Recebe lista de itens com medidas e `discount_cents`, retorna instantaneamente preços sugeridos, explosão de custos internos, margem líquida efetiva e flag `is_margin_allowed` + `max_discount_cents`.
* `GET /api/quotes`, `POST /api/quotes`, `GET /api/quotes/{id}`, `PATCH /api/quotes/{id}/status` -> Criação e listagem de orçamentos + métricas do dashboard.
* `GET /api/quotes/{id}/pdf/proposal` -> Download binário `application/pdf` da Proposta do Cliente.
* `GET /api/quotes/{id}/pdf/bom` -> Download binário `application/pdf` da Ordem de Produção / Lista de Insumos.
* `GET /api/public/quotes/{public_token}` -> Retorna **apenas dados públicos** da proposta (zero vazamento de custos ou margens no JSON!).
* `POST /api/public/quotes/{public_token}/approve` -> Recebe `{ "approved_by_name": "...", "approved_by_document": "..." }`, muda status para `"APPROVED"` (bloqueando reaprovação duplicada ou orçamento vencido) e registra timestamp.

---

## 6. Experiência de Usuário (Frontend Next.js)

Design System Híbrido **Sens Labs** (estritamente preservado nas refatorações): **Portão de Entrada (`AuthLayout.tsx`, `/login` e cabeçalho dark de `/p/[token]`)** em Dark Mode metálico (`obsidian`/`graphite`, `blueprint-grid`, hairline e corner brackets) e **Chão de Fábrica (`DashboardLayout.tsx` + painéis comerciais/oficina)** em Light Mode industrial de precisão (`bg-slate-50`, superfícies `bg-zinc-100`, cards `bg-white border-slate-200`, ações primárias em `bg-obsidian text-ice`, geometria seca `rounded-md`/`rounded-sm` sem `rounded-xl`/`rounded-2xl`/`rounded-full`, verde esmeralda/âmbar/vermelho dessaturados para margem saudável/piso/bloqueio e tipografia `Space Grotesk` + `Inter` + `JetBrains Mono tabular-nums` em todas as medidas e valores em Reais).

1. **Dashboard Comercial (`/`):**
   * 4 KPIs no topo: **Pipeline em Aberto (R\$)**, **Total Aprovado (R\$)**, **Taxa de Conversão (%)** e **Margem Líquida Média (%)**.
   * Lista recente de orçamentos com acesso rápido ao PDF, Ordem de Produção e cópia do link público de aprovação.
2. **Simulador CPQ Interativo (`/quotes/new`):**
   * Formulário dividido em 2 colunas no desktop:
     * **Esquerda:** Dados do cliente + construtor de itens (escolhe Template, define nome do ambiente ex: *"Cozinha - Balcão Pia"*, digita Largura, Altura, Profundidade em `mm` e Quantidade).
     * **Direita (Sticky Summary):** Resumo Financeiro em tempo real com **Semáforo da Trava de Margem (`MarginGuardBadge`)**. Mostra Custo Direto (visível apenas internamente), Impostos/Comissão, Margem Líquida em R\$ e `%`, campo de Desconto com alerta imediato do teto máximo permitido e botão **"Gerar Proposta & Link"**.
3. **Detalhe do Orçamento (`/quotes/[id]`):**
   * Botões de ação clara: **"Baixar PDF Cliente"**, **"Baixar Ordem de Produção (Oficina)"**, **"Copiar Link de Aprovação"** e **"Enviar no WhatsApp"** (`https://wa.me/...` com mensagem cordial pré-formatada incluindo resumo e link público).
   * Aba alternável entre *Visão Comercial* e *Raio-X de Custos / Lista de Materiais (BOM)*.
4. **Catálogo & Engenharias (`/catalog`) e Configurações (`/settings`):**
   * Edição inline rápida de preços de chapas/vidros/perfis em `/catalog` + criador de Templates com botão de testar fórmula.
   * Ajuste de alíquotas de imposto, comissão e trava de margem mínima em `/settings`.
5. **Portal Público do Cliente (`/p/[token]`):**
   * Layout limpo, sem menu administrativo interno, focado em leitura mobile. Lista itens, medidas, valor final, validade e exibe card de **"Aprovar Orçamento Agora"** (pede Nome Completo e CPF/CNPJ). Após aprovado, exibe selo verde de confirmação com data/hora.

---

## 7. Sequência de Execução Passo a Passo (Checklist do Agente)

Execute rigorosamente nesta ordem sem pular etapas:

### Fase 1: Bootstrap, Motor AST Seguro & Calculadora de Margem

* \[ \] Criar estrutura completa do monorepo (`backend/`, `frontend/`).
* \[ \] Configurar `backend/pyproject.toml` (ou `requirements.txt` + `.venv`) com `fastapi`, `uvicorn`, `sqlmodel`, `fpdf2`, `pytest`, `httpx`.
* \[ \] Implementar `app/modules/formula_engine/ast_evaluator.py` bloqueando qualquer execução insegura.
* \[ \] Implementar `app/modules/pricing_engine/calculator.py` com aritmética estrita em centavos, perda de corte e divisor de margem real.
* \[ \] Escrever e rodar `tests/test_ast_evaluator.py` (incluindo tentativas maliciosas como `__import__('os').system('ls')` que devem falhar com segurança) e `tests/test_pricing_calculator.py`.

### Fase 2: Persistência, Seed Realista, PDFs & API FastAPI

* \[ \] Implementar `app/models/entities.py`, `app/db.py` e `app/seed.py` (populando automaticamente no startup caso o banco esteja vazio com exemplos ricos de Vidraçaria, Marcenaria e Serralheria).
* \[ \] Implementar `app/modules/pdf_generator/builder.py` gerando ambos os PDFs (`proposal` e `bom`) via `fpdf2` sem erros de acentuação PT-BR.
* \[ \] Implementar todas as rotas REST (`routes_config`, `routes_materials`, `routes_templates`, `routes_quotes`, `routes_public`).
* \[ \] Escrever `tests/test_e2e_quote_flow.py` validando:
  1. Simulação e criação de orçamento válido.
  2. Bloqueio HTTP 422 ao tentar salvar desconto que deixe a margem abaixo de `min_margin_bps`.
  3. Garantia de segurança/privacidade: rota pública `/api/public/quotes/{token}` NÃO contém chaves `cost`, `margin` ou `bom` no JSON retornado.
  4. Aprovação pública mudando status para `"APPROVED"` e geração válida de bytes `%PDF` nos dois endpoints de download.
* \[ \] Executar `pytest -v` e garantir **100% de aprovação**.

### Fase 3: Frontend Next.js Completo

* \[ \] Inicializar `frontend/` com Next.js App Router, TypeScript e Tailwind CSS.
* \[ \] Criar utilitários em `src/lib/formatters.ts` e cliente de API em `src/lib/api.ts` (`NEXT_PUBLIC_API_URL=http://localhost:8000`).
* \[ \] Construir todas as telas (`/`, `/quotes/new`, `/quotes/[id]`, `/catalog`, `/settings` e `/p/[token]`).
* \[ \] Rodar `npm run build` (e `tsc --noEmit`) garantindo **zero erros de compilação ou tipagem**.

### Fase 4: Orquestração Local & Smoke Test Ponta a Ponta

* \[ \] Criar `Makefile` e `docker-compose.yml` na raiz para subir backend (`:8000`) e frontend (`:3000`) facilmente.
* \[ \] Subir o backend em background, testar chamadas reais em `/api/health`, `/api/quotes`, `/api/quotes/1/pdf/proposal`, `/api/quotes/1/pdf/bom` e `/api/public/quotes/{token}`, validando HTTP 200 e cabeçalho `%PDF-`.
* \[ \] Gerar `README.md` direto ao ponto explicando como subir o projeto em 2 comandos e detalhando as fórmulas matemáticas utilizadas.

---

## 8. Critérios de Aceite Final (Definition of Done)

O trabalho só estará concluído quando TODOS os itens abaixo forem verdadeiros:

1. `pytest` passa 100% dos testes unitários, de segurança AST e E2E no `backend/`.
2. `npm run build` compila sem erros no `frontend/`.
3. Zero uso de `eval()` nativo do Python e zero uso de `float` para persistência monetária.
4. O endpoint público `/api/public/quotes/{token}` e o PDF Comercial do Cliente não vazam nenhum centavo de custo interno ou margem da empresa.
5. Um desconto acima do teto permitido é bloqueado tanto visualmente no simulador quanto com erro HTTP 422 no backend.
6. Os dois PDFs (Proposta Comercial e Ordem de Produção/BOM) baixam e abrem perfeitamente com caracteres em português legíveis.
7. O frontend preserva integralmente o **Design System Híbrido Sens Labs** (`AuthLayout.tsx` Dark Mode + `DashboardLayout.tsx` Light Mode, `tailwind.config.js` com tokens Sens Labs, geometria seca `rounded-md`/`rounded-sm`, tipografia `Space Grotesk` + `Inter` + `JetBrains Mono` e badges dessaturados, com zero `rounded-xl`, `rounded-2xl`, `rounded-full` ou regressão para estética Tailwind genérica).