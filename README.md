# OrcaExato — Motor Determinístico CPQ & Precificação com Margem Travada

MVP completo de orçamentação paramétrica para **marcenarias, vidraçarias, marmorarias e serralherias**: explode automaticamente a Lista de Materiais (BOM) a partir de medidas em milímetros usando fórmulas AST seguras, aplica fator de perda por corte/retalho, calcula o preço de venda via divisor real de margem, bloqueia descontos abaixo do piso definido pela diretoria e gera em 1 clique a **Proposta Comercial (PDF)**, a **Ordem de Produção da Oficina (PDF)** e o **Link Público de Aprovação Digital**.

---

## Como Subir em 2 Comandos

### Opção 1: Execução Local (SQLite Zero-Config)

> Pré-requisitos: Python 3.11+ e Node.js 20+

```bash
# Terminal 1 — Backend FastAPI (:8000) com auto-seed no startup
cd backend && py -3.12 -m venv .venv && .venv\Scripts\pip install -e . && .venv\Scripts\uvicorn app.main:app --reload --port 8000

# Terminal 2 — Frontend Next.js (:3000)
cd frontend && npm install && npm run dev
```

*(Em Linux/macOS substitua `.venv\Scripts\` por `.venv/bin/` e `py -3.12` por `python3`.)*

### Opção 2: Docker Compose

```bash
docker compose up --build
```

Acesse:
- **Aplicação Web (Dashboard, Simulador CPQ, Catálogo, Configurações):** `http://localhost:3000`
- **API Docs (Swagger/OpenAPI):** `http://localhost:8000/docs`

---

## Arquitetura & Garantias de Engenharia

- **Zero Ponto Flutuante (`float`) para Dinheiro:** Todos os valores monetários são armazenados e trafegados em **centavos inteiros** (`int` / `BIGINT`), medidas em **milímetros inteiros** (`mm`), e percentuais em **basis points inteiros** ($1\% = 100\text{ bps}$).
- **Motor AST Seguro (Sem `eval()`):** [ast_evaluator.py](backend/app/modules/formula_engine/ast_evaluator.py) usa `ast.parse(..., mode="eval")` com whitelist estrita (`+`, `-`, `*`, `/`, `ceil`, `floor`, `min`, `max`, `round` e variáveis `largura_mm`, `altura_mm`, `profundidade_mm`, `quantidade`), bloqueando atributos, imports, lambdas, exponenciação e divisão por zero.
- **Snapshot Congelado de BOM:** Ao salvar um orçamento, as quantidades líquidas/brutas e custos unitários vigentes são congelados em `QuoteItemCost`. Reajustes futuros no catálogo de insumos nunca alteram propostas passadas.
- **Isolamento Público:** O portal `/p/[token]` e o PDF da Proposta Comercial não expõem nenhum custo interno, margem ou lista de insumos.

---

## Fórmulas Matemáticas Implementadas

### 1. Consumo de Insumo com Fator de Perda (`waste_bps`)

Para cada regra na BOM, o motor avalia $Q_{\text{líquida}}$ na unidade do insumo (`M2`, `ML`, `UN`, `HOUR`):

$$Q_{\text{bruta}} = Q_{\text{líquida}} \times \left(1 + \frac{\text{waste\_bps}}{10000}\right)$$

Quando `unit_type == "UN"` e `round_up_unit == True`, aplica-se $Q_{\text{bruta}} = \lceil Q_{\text{bruta}} \rceil$. O custo do insumo em centavos é:

$$C_{\text{insumo}} = \text{round\_half\_up}\left(Q_{\text{bruta}} \times \text{unit\_cost\_cents}\right)$$

### 2. Precificação por Divisor Real de Margem (Markup por Dentro)

Dado o custo direto unitário $C_{\text{direto}} = \sum C_{\text{insumo}}$, imposto ($\tau$), comissão ($\gamma$) e margem líquida alvo ($\mu$) em *basis points* ($\tau + \gamma + \mu < 9500$):

$$P_{\text{sugerido}} = \left\lceil \frac{C_{\text{direto}} \times 10000}{10000 - (\tau + \gamma + \mu)} \right\rceil$$

### 3. Trava de Margem Efetiva (*Margin Guard*)

Com desconto $D$ gerando $P_{\text{final}} = P_{\text{sugerido}} - D$:

$$\mu_{\text{real}} = \left\lfloor \frac{P_{\text{final}} - C_{\text{direto}}}{P_{\text{final}}} \times 10000 \right\rfloor - \tau - \gamma$$

Se $\mu_{\text{real}} < \text{min\_margin\_bps}$, o backend bloqueia a criação com `HTTP 422` informando exatamente o `max_discount_cents` permitido:

$$D_{\max} = \max\left(0,\; \text{Subtotal} - \left\lceil \frac{C_{\text{direto, total}} \times 10000}{10000 - (\tau + \gamma + \text{min\_margin\_bps})} \right\rceil\right)$$

---

## Testes & Qualidade

```bash
# Backend: testes unitários AST, matemática de margem e fluxo E2E (inclui PDFs e segurança pública)
cd backend && .venv\Scripts\pytest -v

# Frontend: checagem estrita TypeScript e build de produção
cd frontend && npm run typecheck && npm run build
```
