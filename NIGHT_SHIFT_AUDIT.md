# NIGHT_SHIFT_AUDIT — OrcaExato (Micro-CPQ) Enterprise Upgrade

## 1. Escopo & Diretrizes Verificadas

Upgrade arquitetural completo executado exclusivamente dentro de `C:\Sens\Projects\Micro-CPQ`, mantendo 100% de aderência às regras de engenharia:

- **Zero `float` para dinheiro:** valores monetários armazenados e trafegados em centavos inteiros (`int` / `BigInteger`), dimensões físicas em milímetros inteiros (`mm`) e alíquotas/perdas/margens em *basis points* inteiros (`bps`).
- **Zero `eval()`:** motor AST restrito em `backend/app/modules/formula_engine/ast_evaluator.py` validado com `ast.parse(..., mode="eval")`, whitelist de nós (`BinOp`, `UnaryOp`, `Constant`, `Name`, `Call`) e cálculo em `Decimal`.
- **Zero pacotes externos adicionados:** apenas Python stdlib + dependências já instaladas no `.venv` (FastAPI, SQLModel, Pydantic, fpdf2, Pillow, pytest, httpx) e Next.js/React/Tailwind/Lucide no frontend.
- **Zero placeholders:** varredura recursiva em `backend/app` e `frontend/src` confirmou ausência de `TODO`, `FIXME`, `pass` vazio ou `eval(`.

---

## 2. Auditoria & Correções Core

1. **`formula_engine/ast_evaluator.py` & `pricing_engine/calculator.py` & `QuoteItemCost`**:
   - Confirmado isolamento AST sem acesso a atributos, imports ou exponenciação, além de congelamento de snapshots em `QuoteItemCost` no momento de emissão e revisão.
   - Adicionado `min_allowed_price_cents` em `QuoteSimulationResult` e helper `compute_margin_health(...)` (`"HEALTHY" | "WARNING" | "BLOCKED"`) em `backend/app/modules/pricing_engine/calculator.py`.
2. **`backend/app/api/routes_public.py`**:
   - Corrigida consulta de `CompanyConfig` para filtrar explicitamente por `CompanyConfig.tenant_id == quote.tenant_id` (e `ProductTemplate.tenant_id == quote.tenant_id`).
   - Normalização segura de timezone via `ensure_utc(quote.valid_until)` (`backend/app/models/entities.py`) antes de comparar com `utc_now()`, prevenindo `TypeError` entre datetimes naive (SQLite) e aware (UTC).
3. **`backend/app/modules/pdf_generator/builder.py`**:
   - Adicionado parâmetro `include_costs: bool = False` em `generate_workshop_bom_pdf(...)`.
   - Quando `include_costs=False` (perfil `OFICINA`), o PDF renderiza apenas dimensões físicas, códigos, insumos e quantidades líquidas/brutas, omitindo integralmente as colunas `"Custo Congelado"`, `"Custo Total"`, valores `"R$"` e o bloco `"Custo Direto Total Congelado (Oficina):"`.
   - Quando `include_costs=True` (perfil `ADMIN`), o PDF exibe os custos unitários e totais congelados.

---

## 3. Multi-Tenancy, Autenticação JWT Stdlib & RBAC 3 Papéis

- **Configuração (`backend/app/config.py`)**: adicionados `jwt_secret_key` e `jwt_expire_minutes = 1440`.
- **Segurança (`backend/app/modules/auth/security.py`)**:
  - `hash_password` / `verify_password` com `hashlib.pbkdf2_hmac("sha256", ..., 200_000)` e `hmac.compare_digest`.
  - `create_access_token` / `decode_access_token` compatíveis com RFC 7519 `HS256` em Python stdlib (`hmac`, `hashlib`, `base64`, `json`, `secrets`, `time`).
  - Dependências FastAPI `get_current_user` (suporta `Authorization: Bearer <token>` e query `?token=<jwt>` para links de PDF em nova aba) e `require_roles(...)`.
- **Entidades & Migração (`backend/app/models/entities.py`, `backend/app/db.py`)**:
  - Criadas tabelas `Tenant` (`tenant`), `User` (`app_user`) e `QuoteRevision` (`quote_revision`).
  - Adicionado `tenant_id` em `CompanyConfig` (único), `Material`, `ProductTemplate`, `Quote` e `QuoteRevision`.
  - Substituídos índices globais `UNIQUE` de `Material.code` e `Quote.quote_number` por `UniqueConstraint("tenant_id", "code")` e `UniqueConstraint("tenant_id", "quote_number")`.
  - Adicionados `sheet_width_mm`/`sheet_height_mm` em `Material`, campos Pix em `CompanyConfig` (`pix_key`, `pix_merchant_name`, `pix_merchant_city`, `down_payment_bps`) e `revision_number` em `Quote`.
  - `create_db_and_tables()` em `backend/app/db.py` detecta bancos v0.1 legados e recria o esquema multi-tenant antes do `create_all`.
- **Seed Idempotente Multi-Tenant (`backend/app/seed.py`)**:
  - Tenant 1 (`atelier-metais`): 3 usuários (`admin@orcaexato.com.br`, `vendedor@orcaexato.com.br`, `oficina@orcaexato.com.br`, senha `demo123`), `CompanyConfig` com Pix, exatamente 12 insumos (com chapas configuradas em `MDF-BR-18`, `MDF-FUNDO-06`, `VID-TEMP-08`, `CHAPA-LAM-20`), 3 templates e 3 orçamentos (`ORC-YYYY-0002` com revisões `v1` e `v2`).
  - Tenant 2 (`marcenaria-prime`): 3 usuários (`admin@prime.com.br`, `vendedor@prime.com.br`, `oficina@prime.com.br`), `CompanyConfig` independente, insumos isolados (incluindo `MDF-BR-18` e `MDF-GRAF-18`), template `"Roupeiro Sob Medida MDF Grafite"` e orçamento `ORC-YYYY-0001`.
- **Matriz RBAC**:
  - `POST /api/auth/login`, `POST /api/auth/demo-login`, `GET /api/auth/me` (`backend/app/api/routes_auth.py`).
  - `ADMIN`: acesso completo ao tenant atual.
  - `VENDEDOR`: acesso apenas comercial via schemas dedicados `Seller*` (`SellerProductTemplateOut`, `SellerQuoteSimulateOut`, `SellerQuoteListResponse`, `SellerQuoteDetailOut`, `SellerQuoteRevisionOut`) com **zero** chaves contendo `"cost"`, `"profit"` ou `"bom"`, mantendo `max_discount_cents`, `min_allowed_price_cents`, `margin_health` e Margin Guard HTTP `422`; recebe `403` em `/api/config`, `/api/materials`, `POST /api/templates`, `/api/templates/validate-formula`, `/api/quotes/{id}/pdf/bom`, `/api/quotes/{id}/cutting-plan` e `/api/workshop/*`.
  - `OFICINA`: acesso exclusivo a `GET /api/workshop/orders`, `GET /api/workshop/orders/{quote_id}`, `GET /api/quotes/{quote_id}/cutting-plan` e `GET /api/quotes/{quote_id}/pdf/bom` (com `include_costs=False`); recebe `403` nas rotas comerciais/administrativas.

---

## 4. Plano de Corte 2D, Revisões & Pix

- **Plano de Corte 2D (`backend/app/modules/cutting_engine/guillotine.py`, `backend/app/api/routes_workshop.py`)**:
  - `extract_sheet_pieces_for_quote(...)` extrai peças em `mm` para insumos `M2`, decompondo armários com `profundidade_mm` em 2× Porta (`width_mm//2 × height_mm`), 2× Lateral (`depth_mm × height_mm`) e 3× Base/Topo/Prat. (`width_mm × depth_mm`), e subdividindo deterministicamente peças maiores que a chapa (`was_split=True`).
  - `pack_guillotine_2d(...)` aplica ordenação determinística, Best Area Fit / Best Short Side Fit com rotação opcional 90°, corte guilhotinado pelo eixo de menor sobra (Shorter Leftover Axis) com desconto de serra (`kerf_mm=4`) e cálculo inteiro de `utilization_bps`, `waste_bps` e retalhos (`offcuts`).
- **Revisões (`GET/POST /api/quotes/{quote_id}/revisions`)**:
  - Emissão inicial grava `v1` em `QuoteRevision`; novas revisões congelam novos `QuoteItem`/`QuoteItemCost`, validam Margin Guard (`422`) e bloqueiam orçamentos já aprovados (`409`).
- **Pix Engine (`backend/app/modules/pix_engine/brcode.py`, `qrcode_svg.py`)**:
  - Construtor EMVCo QRCPS-MPM BRCode com formatação inteira de centavos e CRC-16/CCITT-FALSE (`0x1021`, `0xFFFF`).
  - Codificador QR Code ISO/IEC 18004 puro em Python (Modo Byte, ECC Level L, versões 1..12, GF(256) Reed-Solomon, máscaras 0..7 e renderização SVG `shape-rendering="crispEdges"`).
  - Exposto em `PublicQuoteOut` sem nenhuma chave sensível (`cost`, `margin`, `bom`, `tax`, `commission`, `profit`).

---

## 5. Frontend Next.js (`C:\Sens\Projects\Micro-CPQ\frontend/src/`)

- `src/lib/api.ts`: persistência JWT em `localStorage` (`orcaexato_auth`), injeção de `Authorization: Bearer`, `?token=` para PDFs, redirecionamento automático para `/login` em `401` e clientes tipados de auth/oficina/corte/revisões.
- `src/app/login/page.tsx`: cards de login rápido 1-clique (`ADMIN`, `VENDEDOR`, `OFICINA` no Tenant 1 e Tenant 2 `marcenaria-prime`) + formulário e-mail/senha.
- `src/components/AppShell.tsx`: barra superior com tenant ativo, badge de papel RBAC, navegação filtrada por papel e bypass em `/p/*` e `/login`.
- `src/components/CuttingPlanViewer.tsx`, `src/app/workshop/page.tsx`, `src/app/workshop/[id]/page.tsx`: painel dedicado da oficina e visualizador SVG interativo do plano de corte 2D.
- `src/app/quotes/new/page.tsx`, `src/components/ParametricConfigurator.tsx`, `src/components/MarginGuardBadge.tsx`: ocultação de custos/lucros/BOM para `VENDEDOR` mantendo trava e alçada ao vivo.
- `src/app/quotes/[id]/page.tsx`: abas por papel (`Visão Comercial`, `Revisões` com editor inline de nova revisão, `Raio-X Custos / BOM` e `Plano de Corte 2D (SVG)` para `ADMIN`), com redirecionamento de `OFICINA` para `/workshop/[id]`.
- `src/app/settings/page.tsx` & `src/app/catalog/page.tsx`: configuração de Pix/Sinal e dimensões de chapa padrão.
- `src/app/p/[token]/page.tsx`: badge `Revisão v{revision_number}` e card **Pagamento de Sinal via Pix** com QR Code SVG e cópia 1-clique do Pix Copia-e-Cola.

---

## 6. Evidências de Verificação & Builds

- **Backend Test Suite (`cd C:\Sens\Projects\Micro-CPQ\backend && .\.venv\Scripts\pytest.exe -v`)**:
  - **43 passed, 0 failed** (34 testes existentes em `test_ast_evaluator.py`, `test_pricing_calculator.py` e `test_e2e_quote_flow.py` + 9 novos testes em `test_rbac_tenancy_cutting_pix_revisions.py`).
- **Startup Limpo (`orcaexato.db` recriado do zero via FastAPI `lifespan`)**:
  - Verificado via `TestClient(app)`: `t1_materials=12`, `t1_templates=3`, `t1_quotes=3`, `t2_quotes=1`, `armario_rev=2`, `armario_sheets=6`, `armario_util_bps=5539`, `pix_len=145`, `pix_svg_ok=True`.
- **Frontend Typecheck & Production Build (`cd C:\Sens\Projects\Micro-CPQ\frontend && npx tsc --noEmit && npm run build`)**:
  - `npx tsc --noEmit`: saída limpa com código `0`.
  - `npm run build` (Next.js 14.2.25): compilado com sucesso, 0 erros de lint/tipagem, todas as rotas geradas (`/`, `/login`, `/catalog`, `/settings`, `/quotes/new`, `/quotes/[id]`, `/workshop`, `/workshop/[id]`, `/p/[token]`).
