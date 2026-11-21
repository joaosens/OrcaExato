"""Construtor determinístico de BRCode Pix (EMVCo QRCPS-MPM + CRC-16/CCITT-FALSE)."""

from __future__ import annotations

import re
import unicodedata

from app.config import settings


def crc16_ccitt_false(payload: bytes | str) -> str:
    """Calcula CRC-16/CCITT-FALSE (poly=0x1021, init=0xFFFF) em 4 dígitos hex maiúsculos."""
    data = payload.encode("utf-8") if isinstance(payload, str) else payload
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def verify_pix_brcode_crc(brcode: str) -> bool:
    """Valida se a string BRCode termina com CRC-16/CCITT-FALSE válido após '6304'."""
    if not brcode or len(brcode) < 12:
        return False
    body = brcode[:-4]
    checksum = brcode[-4:]
    if not body.endswith("6304"):
        return False
    return crc16_ccitt_false(body) == checksum.upper()


def _tlv(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def _normalize_ascii(text: str, *, max_len: int, fallback: str, uppercase: bool = True) -> str:
    decomposed = unicodedata.normalize("NFKD", text or "")
    ascii_chars = "".join(
        ch for ch in decomposed if not unicodedata.combining(ch) and 0x20 <= ord(ch) <= 0x7E
    )
    cleaned = re.sub(r"\s+", " ", ascii_chars).strip()
    if uppercase:
        cleaned = cleaned.upper()
    cleaned = cleaned[:max_len].strip()
    return cleaned or fallback


def _normalize_txid(txid: str) -> str:
    alnum = re.sub(r"[^A-Za-z0-9]", "", txid or "")
    return alnum[:25] or "***"


def format_cents_for_emv(amount_cents: int) -> str:
    """Formata centavos inteiros em string EMV ('1450.90') sem usar float."""
    if isinstance(amount_cents, bool) or not isinstance(amount_cents, int) or amount_cents < 0:
        raise ValueError("Valor em centavos inválido para Pix.")
    reais = amount_cents // 100
    centavos = amount_cents % 100
    return f"{reais}.{centavos:02d}"


def build_pix_brcode(
    *,
    pix_key: str,
    merchant_name: str,
    merchant_city: str = settings.DEFAULT_PIX_MERCHANT_CITY,
    amount_cents: int = 0,
    txid: str = "***",
) -> str:
    """Gera payload completo Pix EMVCo BRCode com CRC-16/CCITT-FALSE."""
    clean_key = (pix_key or "").strip()
    if not clean_key:
        raise ValueError("Chave Pix é obrigatória para gerar BRCode.")
    if len(clean_key) > 77:
        raise ValueError("Chave Pix excede o limite de 77 caracteres EMVCo.")

    name = _normalize_ascii(merchant_name, max_len=25, fallback="EMPRESA", uppercase=True)
    city = _normalize_ascii(
        merchant_city,
        max_len=15,
        fallback=settings.DEFAULT_PIX_MERCHANT_CITY,
        uppercase=True,
    )
    clean_txid = _normalize_txid(txid)

    merchant_account_info = _tlv("00", "br.gov.bcb.pix") + _tlv("01", clean_key)
    additional_data = _tlv("05", clean_txid)

    parts = [
        _tlv("00", "01"),
        _tlv("26", merchant_account_info),
        _tlv("52", "0000"),
        _tlv("53", "986"),
    ]
    if amount_cents > 0:
        parts.append(_tlv("54", format_cents_for_emv(amount_cents)))
    parts.extend(
        [
            _tlv("58", "BR"),
            _tlv("59", name),
            _tlv("60", city),
            _tlv("62", additional_data),
        ]
    )

    payload_without_crc = "".join(parts) + "6304"
    return payload_without_crc + crc16_ccitt_false(payload_without_crc)
