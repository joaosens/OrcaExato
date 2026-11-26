"""Configurações da aplicação OrcaExato via variáveis de ambiente (Contrato Sens Labs)."""

from __future__ import annotations

import json
from functools import lru_cache

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_SECRET_KEY = "orcaexato-dev-secret-key-64-chars-minimum-for-local-exec-2026"
DEFAULT_JWT_SECRET = "night-shift-deterministic-jwt-secret-2026"
LOCAL_HOSTS = {"localhost", "127.0.0.1", ""}


def _extract_host(domain_or_url: str) -> str:
    raw = (domain_or_url or "").strip().lower()
    if "://" in raw:
        raw = raw.split("://", 1)[1]
    raw = raw.split("/", 1)[0]
    return raw.split(":", 1)[0]


def _build_origin_url(domain_or_url: str, default_host: str, env: str) -> str:
    raw = (domain_or_url or "").strip().rstrip("/")
    if not raw:
        raw = default_host
    lower = raw.lower()
    if lower.startswith("http://") or lower.startswith("https://"):
        return raw
    host = _extract_host(raw)
    scheme = "http" if (env.strip().lower() == "development" or host in LOCAL_HOSTS) else "https"
    return f"{scheme}://{raw}"


class Settings(BaseSettings):
    """Configurações globais do backend OrcaExato alinhadas ao contrato Sens Labs."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    # Tipo de Execução
    ENV: str = "development"
    DEBUG: bool = False

    # Domínios Públicos
    APP_DOMAIN: str = "localhost:3000"
    API_DOMAIN: str = "localhost:8000"
    ACME_EMAIL: str = "contato@senslabs.com.br"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Banco de Dados (PostgreSQL em produção / SQLite local fallback)
    POSTGRES_USER: str = "orcaexato"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = "orcaexato"
    DATABASE_URL: str = Field(
        default="sqlite:///./orcaexato.db",
        validation_alias=AliasChoices("DATABASE_URL", "database_url"),
    )

    # Segurança & Autenticação
    SECRET_KEY: str = DEFAULT_SECRET_KEY
    JWT_SECRET: str = Field(
        default=DEFAULT_JWT_SECRET,
        validation_alias=AliasChoices(
            "JWT_SECRET",
            "JWT_SECRET_KEY",
            "jwt_secret",
            "jwt_secret_key",
        ),
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(
        default=1440,
        validation_alias=AliasChoices(
            "ACCESS_TOKEN_EXPIRE_MINUTES",
            "JWT_EXPIRE_MINUTES",
            "access_token_expire_minutes",
            "jwt_expire_minutes",
        ),
    )

    # Payments (Mercado Pago — opcionais enquanto não acionados)
    MERCADOPAGO_ACCESS_TOKEN: str | None = None
    MERCADOPAGO_PUBLIC_KEY: str | None = None
    MERCADOPAGO_WEBHOOK_SECRET: str | None = None
    WEBHOOK_SECRET: str = "whsec_orcaexato_mercadopago_pix_hmac_2026"

    # E-mails automáticos transacionais (Brevo SMTP — opcionais enquanto não acionados)
    SMTP_HOST: str = "smtp-relay.brevo.com"
    SMTP_PORT: int = 587
    SMTP_TLS: bool = True
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAIL_FROM_NAME: str = "Sens Labs"
    EMAIL_FROM: str = "contato@senslabs.com.br"

    # Regras de Negócio & Parâmetros Específicos (OrcaExato)
    AUTO_SEED_ON_STARTUP: bool = True
    DEMO_DEFAULT_PASSWORD: str = "demo123"
    PBKDF2_ITERATIONS: int = 200000
    MAX_FORMULA_LENGTH: int = 300
    MAX_TOTAL_DEDUCTION_BPS: int = 9500
    MARGIN_WARNING_BUFFER_BPS: int = 300
    DEFAULT_SHEET_WIDTH_MM: int = 2750
    DEFAULT_SHEET_HEIGHT_MM: int = 1850
    DEFAULT_CUTTING_KERF_MM: int = 4
    DEFAULT_PIX_MERCHANT_CITY: str = "SAO PAULO"
    PRO_PLAN_PRICE_CENTS: int = 29700
    SAAS_PIX_KEY: str = "financeiro@orcaexato.com.br"
    SAAS_PIX_MERCHANT_NAME: str = "SENS LABS ORCAEXATO"

    @model_validator(mode="after")
    def _validate_and_sync_settings(self) -> "Settings":
        if not self.DATABASE_URL.strip():
            raise ValueError("DATABASE_URL não pode estar vazia.")
        if self.JWT_ALGORITHM != "HS256":
            raise ValueError("JWT_ALGORITHM suportado atualmente é apenas HS256.")
        if self.ACCESS_TOKEN_EXPIRE_MINUTES <= 0:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES deve ser maior que zero.")
        if self.SMTP_PORT <= 0:
            raise ValueError("SMTP_PORT deve ser maior que zero.")
        if self.PBKDF2_ITERATIONS < 1000:
            raise ValueError("PBKDF2_ITERATIONS deve ser >= 1000.")
        if self.MAX_FORMULA_LENGTH <= 0:
            raise ValueError("MAX_FORMULA_LENGTH deve ser maior que zero.")
        if not (0 < self.MAX_TOTAL_DEDUCTION_BPS <= 10000):
            raise ValueError("MAX_TOTAL_DEDUCTION_BPS deve estar entre 1 e 10000.")
        if self.MARGIN_WARNING_BUFFER_BPS < 0:
            raise ValueError("MARGIN_WARNING_BUFFER_BPS deve ser >= 0.")
        if self.DEFAULT_SHEET_WIDTH_MM <= 0 or self.DEFAULT_SHEET_HEIGHT_MM <= 0:
            raise ValueError("Dimensões padrão da chapa devem ser maiores que zero.")
        if not (0 <= self.DEFAULT_CUTTING_KERF_MM <= 25):
            raise ValueError("DEFAULT_CUTTING_KERF_MM deve estar entre 0 e 25.")
        if self.PRO_PLAN_PRICE_CENTS < 0:
            raise ValueError("PRO_PLAN_PRICE_CENTS não pode ser negativo.")
        if not self.DEFAULT_PIX_MERCHANT_CITY.strip():
            self.DEFAULT_PIX_MERCHANT_CITY = "SAO PAULO"
        else:
            self.DEFAULT_PIX_MERCHANT_CITY = self.DEFAULT_PIX_MERCHANT_CITY.strip()

        for opt_field in (
            "MERCADOPAGO_ACCESS_TOKEN",
            "MERCADOPAGO_PUBLIC_KEY",
            "MERCADOPAGO_WEBHOOK_SECRET",
            "SMTP_USER",
            "SMTP_PASSWORD",
        ):
            val = getattr(self, opt_field)
            if isinstance(val, str) and not val.strip():
                setattr(self, opt_field, None)

        mp_wh = (self.MERCADOPAGO_WEBHOOK_SECRET or "").strip()
        if mp_wh and self.WEBHOOK_SECRET == "whsec_orcaexato_mercadopago_pix_hmac_2026":
            self.WEBHOOK_SECRET = mp_wh

        return self

    @property
    def is_production(self) -> bool:
        return self.ENV.strip().lower() == "production"

    @property
    def frontend_url(self) -> str:
        return _build_origin_url(self.APP_DOMAIN, "localhost:3000", self.ENV)

    @property
    def backend_url(self) -> str:
        return _build_origin_url(self.API_DOMAIN, "localhost:8000", self.ENV)

    @property
    def cors_origins_list(self) -> list[str]:
        raw = self.CORS_ORIGINS.strip()
        origins: list[str] = []
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    origins = [
                        str(item).strip().rstrip("/")
                        for item in parsed
                        if str(item).strip()
                    ]
            except json.JSONDecodeError:
                origins = []
        if not origins and raw:
            origins = [
                origin.strip().rstrip("/")
                for origin in raw.split(",")
                if origin.strip()
            ]
        frontend = self.frontend_url.strip().rstrip("/")
        if frontend and frontend not in origins:
            origins.append(frontend)
        return origins

    # Propriedades de retrocompatibilidade
    @property
    def database_url(self) -> str:
        return self.DATABASE_URL

    @property
    def cors_origins(self) -> list[str]:
        return self.cors_origins_list

    @property
    def jwt_secret_key(self) -> str:
        return self.JWT_SECRET

    @property
    def jwt_expire_minutes(self) -> int:
        return self.ACCESS_TOKEN_EXPIRE_MINUTES


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
