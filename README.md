# OrcaExato CPQ — Precificação Paramétrica, Margem Travada & Produção 2D

> **Sens Labs // CPQ-03** — Motor Determinístico *Configure, Price & Quote* em centavos e milímetros inteiros com Trava de Margem (*Margin Guard*), Plano de Corte 2D Guilhotinado e Aprovação Digital via Pix.

---

## 🎯 Resumo do Escopo

O **OrcaExato** substitui planilhas de Excel quebradas por um motor paramétrico determinístico que calcula automaticamente o consumo de chapas, vidros, perfis, ferragens e mão de obra a partir de medidas em milímetros (`mm`) com fator de perda por retalho. O sistema bloqueia descontos abaixo da margem líquida mínima definida pela diretoria e gera em 1 clique a **Proposta Comercial (PDF)**, a **Ordem de Produção com Plano de Corte 2D** e o **Link Público de Aprovação com Pix de Sinal**.

---

## 👤 Perfil do Usuário

* **Para quem é:** Donos, diretores comerciais e orçamentistas de **marcenarias, vidraçarias, marmorarias, serralherias e indústrias de produtos sob medida**.
* **Qual dor resolve:**
  * **Prejuízo oculto em orçamentos manuais:** Esquecer o percentual de perda de corte/retalho, confundir *markup* multiplicador com margem real sobre a venda ou deixar o vendedor conceder desconto livre que corrói o lucro líquido.
  * **Lentidão na resposta ao cliente:** Demorar de 30 a 60 minutos montando planilhas e formatando propostas enquanto o cliente fecha com o concorrente mais rápido.
  * **Vazamento de custos internos:** Enviar para o cliente ou para o chão de fábrica planilhas contendo custo de chapa, impostos e margem de lucro.
  * **Reajustes retroativos:** Quando o preço do MDF ou vidro sobe no mês seguinte, planilhas antigas acabam alterando orçamentos já enviados (o OrcaExato congela o *snapshot* de custos por revisão `v1..vN`).

---

## 🚀 Passo a Passo de Uso

### 1. Simulador Público e Acesso Rápido em 1 Clique (`/landing` e `/login`)
* Na página inicial pública (`/` ou `/landing`), experimente a **Calculadora CPQ Dinâmica** e o **Teste de Trava de Margem (*Margin Guard*)** com preview ao vivo da Proposta Comercial em PDF.
* Em `/login`, utilize os **botões de teste em 1 clique** (*Diretoria ADMIN*, *Testar Paywall FREE*, *Comercial VENDEDOR* ou *Produção OFICINA*) ou crie um novo workspace isolado na aba **Novo Workspace (Registrar)** informando seu segmento (*Marcenaria*, *Vidraçaria*, *Serralheria* ou *Geral*).

### 2. Regras Financeiras, Impostos & Pix de Sinal (`/settings`)
* Configure **Imposto sobre Nota (%)**, **Comissão de Venda (%)**, **Margem Líquida Alvo (%)** e a **Margem Mínima Travada (%)** — o OrcaExato utiliza o **divisor real de margem (*markup* por dentro)** para garantir o lucro líquido após impostos e comissões.
* Defina a **Chave Pix** da empresa e o **% de Sinal de Aprovação** (ex: `50%`) para que o portal público do cliente já exiba o QR Code Pix EMVCo pronto para pagamento.

### 3. Catálogo de Insumos & Fórmulas Paramétricas AST (`/catalog`)
* Cadastre insumos (`M2`, `ML`, `UN`, `HOUR`) com custo unitário em Reais e dimensões padrão da chapa para o Plano de Corte 2D (ex: `2750 × 1850 mm`).
* Monte ou personalize **Templates Paramétricos** utilizando fórmulas matemáticas seguras validadas via AST (ex: `(largura_mm * altura_mm) / 1000000` com `15%` de perda/retalho), testando o consumo líquido e bruto ao vivo antes de salvar.

### 4. Simulador de Orçamento CPQ & Trava de Margem (`/quotes/new`)
* Preencha os dados do cliente (ou clique em **"Preencher Cliente de Exemplo"**), escolha o template do ambiente e informe `Largura (mm)`, `Altura (mm)`, `Profundidade (mm)` e `Quantidade`.
* Acompanhe no painel lateral em tempo real o **Custo Direto**, **Lucro Líquido Estimado**, **Teto Máximo de Desconto (R$)** e o **Semáforo da Trava de Margem**. Caso o desconto ultrapasse o piso da diretoria, o sistema bloqueia o salvamento (`HTTP 422`).
* Clique em **"Gerar Proposta & Link"**.

### 5. Aprovação Digital do Cliente, Revisões e Chão de Fábrica (`/quotes/[id]`, `/p/[token]` e `/workshop`)
* Envie o **Link Público (`/p/[token]`)** pelo botão **Enviar no WhatsApp**: o cliente visualiza medidas, valor final e **QR Code Pix de Sinal** (com zero exposição de custos ou margens internas) e aprova digitalmente com Nome + CPF/CNPJ.
* Caso o cliente solicite alteração de medidas antes da aprovação, gere uma **Nova Revisão (`v2`, `v3`...)** preservando o histórico imutável de cada versão.
* Após aprovação, o perfil **OFICINA** acessa `/workshop` com a lista de separação bruta de materiais e o **Plano de Corte 2D Guilhotinado (SVG)** ajustando espessura de serra (*kerf* em `mm`) e rotação automática de chapas — sem visualizar preços comerciais.

---

## 💳 Fluxo de Pagamento

O **OrcaExato** utiliza o modelo **Free-to-Quote / Pay-to-Export** para que marcenarias e indústrias validem a engenharia e a trava de margem antes de assinar:

* **Trial Gratuito (Workspaces recém-criados em `FREE`):**
  * Acesso completo ao cadastro de insumos, fórmulas AST, simulador CPQ em tempo real, geração de propostas, revisões `v1..vN`, portal público `/p/[token]` e visualização do Plano de Corte 2D.
* **Plano OrcaExato PRO Industrial — `R$ 297,00 / mês`:**
  * Desbloqueia a exportação oficial dos arquivos em PDF (**Proposta Comercial em PDF para o Cliente** e **Ordem de Produção / Lista de Corte BOM em PDF**).
  * Ao clicar para baixar qualquer PDF estando no plano `FREE` (ou ao clicar em **"Assinar PRO • R$ 297,00/mês"** no cabeçalho), o backend bloqueia a exportação com `HTTP 402` e aciona o **Checkout Mercado Pago** (`POST /api/billing/checkout`):
    1. **Pix Transparente (Mercado Pago / EMVCo):** Gera QR Code SVG + código **Pix Copia e Cola** com liberação instantânea via webhook (`POST /api/billing/webhooks/mercadopago` ou `/api/billing/webhooks/pix`).
    2. **Mercado Pago Checkout Pro (Cartão / Boleto):** Redireciona para o link exclusivo do **Checkout Pro Mercado Pago** (`pref_id` do workspace) permitindo pagamento no cartão corporativo em até 12x com desbloqueio automático após confirmação.

---

## 💡 Dicas de Otimização

1. **Nunca zere o Fator de Perda (`waste_bps`) das chapas:** Configure entre `10%` e `15%` (`1000`–`1500 bps`) para MDF e vidros temperados, garantindo que retalhos de esquadro sejam absorvidos pelo orçamento e não pelo caixa da empresa.
2. **Separe os papéis da equipe (RBAC):** Crie contas com papel `VENDEDOR` para a equipe comercial (que vê apenas preço final, teto máximo de desconto e link do cliente) e `OFICINA` para a produção (que vê apenas medidas, quantidade bruta e plano de corte 2D sem preços).
3. **Ajuste o `kerf` da serra no Plano de Corte 2D:** Em `/workshop/[id]`, informe a espessura exata do disco da sua seccionadora (padrão `4 mm`) para obter o aproveitamento real das chapas antes de enviar o corte para a serra.
4. **Use o Pix de Sinal no Portal Público:** Configurar `50%` de sinal em `/settings` transforma a aprovação do orçamento em confirmação financeira imediata direto no celular do cliente.

---

## Anexo Técnico — Comandos & Endpoints de Checkout

### Como Subir em Desenvolvimento (SQLite Local)
1. **Backend FastAPI (`http://localhost:8000`):**
   ```powershell
   cd backend
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
2. **Frontend Next.js (`http://localhost:3000`):**
   ```powershell
   cd frontend
   npm run dev
   ```

### Endpoints de Checkout & Assinatura
* `POST /api/billing/checkout` — Gera preferência do **Mercado Pago Checkout Pro** (`checkout_url`, `mercadopago_preference_id`) e **Pix Transparente EMVCo** (`pix_brcode`, `pix_qr_svg`).
* `GET /api/billing/status` — Consulta status da assinatura do tenant atual.
* `POST /api/billing/webhooks/mercadopago` — Webhook HMAC-SHA256 para ativação automática do plano `PRO`.
* `POST /api/billing/webhooks/pix` — Webhook HMAC-SHA256 de liquidação Pix.

### Comandos de Validação (QA)
* **Backend (`pytest`):** `backend\.venv\Scripts\pytest.exe backend\tests -v`
* **Frontend (`TypeScript` & `Build`):** `cd frontend && npx tsc --noEmit && npm run build`
