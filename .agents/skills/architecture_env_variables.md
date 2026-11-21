---
name: senslabs-env-architecture
description: Padroniza a criação e refatoração de backends, frontends, docker-compose.prod.yml e Caddyfile dos SaaS da Sens Labs a partir do contrato oficial de variáveis de ambiente (.env / .env.prod), exigindo a sugestão explícita de novas variáveis sempre que houver valores alteráveis ou regras de negócio configuráveis.
---

# Skill: Sens Labs — Arquitetura de Variáveis de Ambiente

## Objetivo

Garantir que todos os projetos SaaS da **Sens Labs** sigam exatamente o mesmo contrato de configuração via variáveis de ambiente, evitando divergências de nomes entre código, Docker Compose e Caddy, eliminando valores sensíveis ou de negócio *hardcoded* e facilitando o deploy padronizado na VPS.

## Quando Aplicar

Aplique esta skill sempre que for solicitado:
- Criar um novo projeto SaaS, API, frontend ou serviço da Sens Labs.
- Criar ou editar arquivos de configuração (`config.py`, `settings.py`, `env.ts`, `docker-compose*.yml`, `Caddyfile`, `.env.example`, `.env.prod`).
- Refatorar código existente para preparação de deploy em produção.
- Adicionar novas regras de negócio, integrações, preços, limites ou parâmetros operacionais.

---

## 1. Contrato Base Oficial (`.env.prod`)

Todo código gerado deve respeitar **exatamente** a grafia e a estrutura abaixo. Nunca renomeie estas chaves sem autorização explícita do usuário.

```env
# Tipo de Execução
ENV=production
DEBUG=false

# Domínios Públicos
APP_DOMAIN=<app>.senslabs.com.br
API_DOMAIN=api-<app>.senslabs.com.br
ACME_EMAIL=contato@senslabs.com.br
CORS_ORIGINS=https://<app>.senslabs.com.br

# Banco de Dados (POSTGRESQL)
POSTGRES_USER=postgres
POSTGRES_PASSWORD=TROQUE_POR_SENHA_ALFANUMERICA
POSTGRES_DB=<nome_do_banco>
DATABASE_URL=postgresql+psycopg://postgres:TROQUE_POR_SENHA_ALFANUMERICA@postgres:5432/<nome_do_banco>

# Segurança & Autenticação
SECRET_KEY=TROQUE_POR_CHAVE_HEX_64_CHARS
JWT_SECRET=TROQUE_POR_OUTRA_CHAVE_HEX_64_CHARS
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60

# Payments (Mercado Pago — Produção)
MERCADOPAGO_ACCESS_TOKEN=APP_USR-SEU_TOKEN_DE_PRODUCAO
MERCADOPAGO_PUBLIC_KEY=APP_USR-SUA_PUBLIC_KEY_DE_PRODUCAO
MERCADOPAGO_WEBHOOK_SECRET=SUA_ASSINATURA_SECRETA_DO_WEBHOOK

# E-mails automáticos transacionais (BREVO SMTP)
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_TLS=true
SMTP_USER=SEU_LOGIN@smtp-brevo.com
SMTP_PASSWORD=xsmtpsib-SUA_CHAVE_SMTP_DO_BREVO
EMAIL_FROM_NAME=Sens Labs
EMAIL_FROM=contato@senslabs.com.br
```

---

## 2. Regras Obrigatórias de Implementação

### 2.1. Aderência Estrita aos Nomes
- Use exatamente `DEBUG` (nunca `DEBGUG`), `POSTGRES_*` (sempre com `S`, nunca `POSTGRE_*`), `JWT_SECRET`, `JWT_ALGORITHM` e `ACCESS_TOKEN_EXPIRE_MINUTES`.
- Sempre que precisar da URL completa do frontend ou da API no backend, derive automaticamente a partir de `APP_DOMAIN` e `API_DOMAIN` (ex.: `f"https://{settings.APP_DOMAIN}"` e `f"https://{settings.API_DOMAIN}"`) em vez de exigir variáveis redundantes.
- Aceite `CORS_ORIGINS` como string separada por vírgulas (ex.: `https://app.senslabs.com.br,http://localhost:5173`) e faça o *parse* limpo para lista no carregamento das configurações.

### 2.2. Regras de Segurança e Estabilidade no Docker & Postgres
- **Zero interpolação dentro do `.env`:** Nunca escreva `${POSTGRES_PASSWORD}` dentro de `DATABASE_URL` em arquivos `.env` carregados via `env_file`, pois o Docker passa o texto literal para o container e quebra a autenticação.
- **Senhas seguras para URL:** Ao orientar preenchimento de `POSTGRES_PASSWORD`, instrua o uso de caracteres **estritamente alfanuméricos** (ex.: `openssl rand -hex 16`), sem aspas e sem símbolos (`@`, `$`, `#`, `:`, `/`, `%`).
- **Sem valores hardcoded:** Nunca deixe credenciais, chaves de API, domínios fixos ou segredos diretamente no código-fonte ou no `docker-compose.prod.yml`.
- **Módulos opcionais:** Se um projeto específico ainda não utilizar Mercado Pago ou SMTP/Brevo, declare essas variáveis como opcionais (`str | None = None`) na classe de configuração para não impedir a inicialização da aplicação, validando-as apenas quando o respectivo serviço for acionado.

### 2.3. Alinhamento com `docker-compose.prod.yml` e `Caddyfile`
- No serviço `postgres`, mapeie sempre com `S`:
  ```yaml
  environment:
    POSTGRES_USER: ${POSTGRES_USER}
    POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    POSTGRES_DB: ${POSTGRES_DB}
  ```
- No serviço `caddy`, utilize `${APP_DOMAIN}`, `${API_DOMAIN}` e `${ACME_EMAIL}`.
- No serviço `backend`, carregue via `env_file: .env.prod` (ou variáveis explícitas) e exponha um endpoint `/health` compatível com o `healthcheck`.
- Sempre mantenha `.env.prod` e `.env` no `.gitignore` e atualize o `.env.example` mantendo o mesmo esqueleto.

---

## 3. Protocolo Obrigatório para Valores Alteráveis (Regras de Negócio e Parâmetros)

**Regra crítica:** Sempre que o código precisar de qualquer valor que possa mudar entre ambientes, clientes ou decisões comerciais — como:
- Preços, taxas, percentuais ou planos (ex.: `UNLOCK_PRICE_CENTS`, `DEFAULT_MARGIN_PERCENT`);
- Limites de upload, tamanho de arquivos ou quotas (ex.: `MAX_ZIP_UNCOMPRESSED_MB`, `MAX_ZIP_FILES`, `MAX_UPLOAD_MB`);
- Regras fiscais, competências, prazos ou janelas de expiração (ex.: `REFERENCE_COMPETENCY`, `LINK_EXPIRE_HOURS`);
- Feature flags, limites de rate-limit ou novas integrações externas (chaves de API de terceiros).

**Você DEVE obrigatoriamente:**
1. **Não deixar o valor fixo (hardcoded) no meio da lógica.** Leia o valor pela camada de configuração (`Settings` / `process.env`), atribuindo um valor padrão seguro quando fizer sentido.
2. **Avisar explicitamente o usuário ao final da resposta**, entregando uma seção destacada pronta para copiar e colar no `.env` e `.env.prod`.

### Formato Obrigatório da Sugestão ao Usuário

Sempre que houver 1 ou mais valores alteráveis fora do contrato base, inclua exatamente esta estrutura na resposta:

> ### Sugestão de Novas Variáveis para o `.env` / `.env.prod`
>
> O código criado utiliza parâmetros alteráveis fora do template padrão. Adicione o bloco abaixo ao final do seu `.env` e `.env.prod`:
>
> ```env
> # Regras de Negócio & Limites (<Nome do Projeto>)
> NOME_DA_VARIAVEL=valor_sugerido
> OUTRA_VARIAVEL=valor_sugerido
> ```
>
> **Motivo de cada variável:**
> - `NOME_DA_VARIAVEL`: explicação objetiva do que controla e quando vale alterar.
> - `OUTRA_VARIAVEL`: explicação objetiva do que controla e quando vale alterar.

---

## 4. Referência de Implementação (FastAPI / Pydantic Settings)

Use este padrão como base ao estruturar backends Python na Sens Labs:

```python
from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Tipo de Execução
    ENV: str = "production"
    DEBUG: bool = False

    # Domínios Públicos
    APP_DOMAIN: str
    API_DOMAIN: str
    ACME_EMAIL: str = "contato@senslabs.com.br"
    CORS_ORIGINS: str = ""

    # Banco de Dados (PostgreSQL)
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    DATABASE_URL: str

    # Segurança & Autenticação
    SECRET_KEY: str
    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # Payments (Mercado Pago — opcional se o projeto não cobrar via MP)
    MERCADOPAGO_ACCESS_TOKEN: str | None = None
    MERCADOPAGO_PUBLIC_KEY: str | None = None
    MERCADOPAGO_WEBHOOK_SECRET: str | None = None

    # E-mails transacionais (Brevo SMTP — opcional se não disparar e-mails)
    SMTP_HOST: str = "smtp-relay.brevo.com"
    SMTP_PORT: int = 587
    SMTP_TLS: bool = True
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAIL_FROM_NAME: str = "Sens Labs"
    EMAIL_FROM: str = "contato@senslabs.com.br"

    @property
    def frontend_url(self) -> str:
        scheme = "http" if self.ENV == "development" else "https"
        return f"{scheme}://{self.APP_DOMAIN}"

    @property
    def backend_url(self) -> str:
        scheme = "http" if self.ENV == "development" else "https"
        return f"{scheme}://{self.API_DOMAIN}"

    @property
    def cors_origins_list(self) -> list[str]:
        if not self.CORS_ORIGINS:
            return [self.frontend_url]
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
```

---

## 5. Checklist de Validação Antes de Entregar Código

Antes de finalizar qualquer geração de código ou infra, confirme:
- [ ] Todos os nomes de variáveis batem 100% com o Contrato Base da Seção 1.
- [ ] Não há nenhum segredo, senha, preço ou limite crítico *hardcoded* na lógica.
- [ ] No `docker-compose.prod.yml`, `POSTGRES_*` está escrito com `S` e sem `==` duplicado.
- [ ] Todas as novas variáveis alteráveis introduzidas pelo projeto foram listadas no bloco **"Sugestão de Novas Variáveis para o `.env` / `.env.prod`"** com explicação clara.