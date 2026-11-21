"""Autenticação PBKDF2-HMAC-SHA256, JWT HS256 (RFC 7519) e dependências RBAC."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from collections.abc import Callable
from typing import Any

from fastapi import Depends, Header, HTTPException, Query, status
from sqlmodel import Session

from app.config import settings
from app.db import get_session
from app.models.entities import Tenant, User

PBKDF2_SCHEME = "pbkdf2_sha256"
PBKDF2_ITERATIONS = settings.PBKDF2_ITERATIONS
PBKDF2_SALT_BYTES = 16


class TokenValidationError(ValueError):
    """Erro lançado quando o token JWT é inválido, adulterado ou expirado."""


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    if not segment or not isinstance(segment, str):
        raise TokenValidationError("Segmento JWT vazio.")
    padding = "=" * (-len(segment) % 4)
    try:
        return base64.urlsafe_b64decode((segment + padding).encode("ascii"))
    except Exception as exc:
        raise TokenValidationError("Codificação Base64URL inválida no token.") from exc


def hash_password(password: str) -> str:
    """Gera hash seguro usando PBKDF2-HMAC-SHA256 com 200.000 iterações."""
    if not password:
        raise ValueError("A senha não pode estar vazia.")
    salt = secrets.token_bytes(PBKDF2_SALT_BYTES)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    return f"{PBKDF2_SCHEME}${PBKDF2_ITERATIONS}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verifica senha contra hash PBKDF2-HMAC-SHA256 em tempo constante."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4:
        return False
    scheme, iter_str, salt_hex, expected_hex = parts
    if scheme != PBKDF2_SCHEME:
        return False
    try:
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        bytes.fromhex(expected_hex)
    except ValueError:
        return False
    if iterations < 1:
        return False

    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(derived.hex(), expected_hex)


def create_access_token(
    payload: dict[str, Any],
    *,
    secret_key: str | None = None,
    expires_minutes: int | None = None,
) -> str:
    """Assina um token JWT HS256 conforme RFC 7519 usando apenas stdlib."""
    key = (secret_key or settings.JWT_SECRET).encode("utf-8")
    ttl_minutes = (
        expires_minutes
        if expires_minutes is not None
        else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    now = int(time.time())

    header = {"alg": settings.JWT_ALGORITHM, "typ": "JWT"}
    claims = dict(payload)
    claims["iat"] = now
    claims["exp"] = now + (ttl_minutes * 60)

    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(claims, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(key, signing_input, hashlib.sha256).digest()
    sig_b64 = _b64url_encode(signature)
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def decode_access_token(
    token: str,
    *,
    secret_key: str | None = None,
) -> dict[str, Any]:
    """Valida assinatura HS256, cabeçalho e expiração do token JWT."""
    parts = token.split(".")
    if len(parts) != 3:
        raise TokenValidationError("Formato JWT inválido.")
    header_b64, payload_b64, sig_b64 = parts

    key = (secret_key or settings.JWT_SECRET).encode("utf-8")
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(key, signing_input, hashlib.sha256).digest()
    actual_sig = _b64url_decode(sig_b64)
    if not hmac.compare_digest(actual_sig, expected_sig):
        raise TokenValidationError("Assinatura JWT inválida.")

    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise TokenValidationError("Conteúdo JSON inválido no JWT.") from exc

    if not isinstance(header, dict) or header.get("alg") != settings.JWT_ALGORITHM:
        raise TokenValidationError("Algoritmo JWT não suportado.")
    if header.get("typ") not in (None, "JWT"):
        raise TokenValidationError("Tipo JWT inválido.")
    if not isinstance(claims, dict):
        raise TokenValidationError("Claims JWT inválidas.")

    exp = claims.get("exp")
    if isinstance(exp, bool) or not isinstance(exp, (int, float)):
        raise TokenValidationError("Token JWT sem claim de expiração válida.")
    if int(time.time()) >= int(exp):
        raise TokenValidationError("Token JWT expirado.")

    return claims


def _extract_raw_token(
    authorization: str | None,
    token_query: str | None,
) -> str:
    if authorization:
        scheme, _, creds = authorization.partition(" ")
        if scheme.lower() == "bearer" and creds.strip():
            return creds.strip()
    if token_query and token_query.strip():
        return token_query.strip()
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Autenticação necessária. Envie Authorization: Bearer <token>.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    session: Session = Depends(get_session),
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> User:
    """Dependência FastAPI que valida JWT (Header ou ?token=) e retorna o User ativo."""
    raw_token = _extract_raw_token(authorization, token)
    try:
        claims = decode_access_token(raw_token)
    except TokenValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    sub = claims.get("sub")
    tenant_id = claims.get("tenant_id")
    if sub is None or tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Claims de usuário ausentes no token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = int(sub)
        claim_tenant_id = int(tenant_id)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identificadores inválidos no token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = session.get(User, user_id)
    if user is None or not user.active or user.tenant_id != claim_tenant_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário inativo ou não encontrado.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    tenant = session.get(Tenant, user.tenant_id)
    if tenant is None or not tenant.active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Organização inativa ou não encontrada.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def require_roles(*allowed_roles: str) -> Callable[[User], User]:
    """Cria dependência FastAPI que exige que o usuário tenha um dos papéis permitidos."""

    allowed_set = frozenset(allowed_roles)

    def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Perfil sem permissão para acessar este recurso.",
            )
        return current_user

    return _role_guard
