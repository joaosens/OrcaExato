"""Gerador determinístico de QR Code SVG puro em Python (ISO/IEC 18004, ECC Level L, V1..V12)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class _QrVersionSpec:
    version: int
    total_data_cw: int
    ec_cw_per_block: int
    g1_blocks: int
    g1_data_cw: int
    g2_blocks: int
    g2_data_cw: int
    remainder_bits: int
    alignment_coords: tuple[int, ...]

    @property
    def size(self) -> int:
        return 17 + (4 * self.version)

    @property
    def char_count_bits(self) -> int:
        return 8 if self.version <= 9 else 16

    @property
    def max_byte_capacity(self) -> int:
        # 4 bits modo Byte + char_count_bits no início dos bits de dados
        total_bits = self.total_data_cw * 8
        return (total_bits - 4 - self.char_count_bits) // 8


# Tabela ISO/IEC 18004 — Versões 1..12, Nível de Correção L
_VERSION_SPECS: tuple[_QrVersionSpec, ...] = (
    _QrVersionSpec(1, 19, 7, 1, 19, 0, 0, 0, ()),
    _QrVersionSpec(2, 34, 10, 1, 34, 0, 0, 7, (6, 18)),
    _QrVersionSpec(3, 55, 15, 1, 55, 0, 0, 7, (6, 22)),
    _QrVersionSpec(4, 80, 20, 1, 80, 0, 0, 7, (6, 26)),
    _QrVersionSpec(5, 108, 26, 1, 108, 0, 0, 7, (6, 30)),
    _QrVersionSpec(6, 136, 18, 2, 68, 0, 0, 7, (6, 34)),
    _QrVersionSpec(7, 156, 20, 2, 78, 0, 0, 0, (6, 22, 38)),
    _QrVersionSpec(8, 194, 24, 2, 97, 0, 0, 0, (6, 24, 42)),
    _QrVersionSpec(9, 232, 30, 2, 116, 0, 0, 0, (6, 26, 46)),
    _QrVersionSpec(10, 274, 18, 2, 68, 2, 69, 0, (6, 28, 50)),
    _QrVersionSpec(11, 324, 20, 4, 81, 0, 0, 0, (6, 30, 54)),
    _QrVersionSpec(12, 370, 24, 2, 92, 2, 93, 0, (6, 32, 58)),
)


def _build_gf256_tables() -> tuple[list[int], list[int]]:
    exp = [0] * 512
    log = [0] * 256
    val = 1
    for i in range(255):
        exp[i] = val
        log[val] = i
        val <<= 1
        if val & 0x100:
            val ^= 0x11D
    for i in range(255, 512):
        exp[i] = exp[i - 255]
    return exp, log


_GF_EXP, _GF_LOG = _build_gf256_tables()


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator_poly(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        factor = [1, _GF_EXP[i]]
        next_poly = [0] * (len(poly) + 1)
        for p_idx, p_val in enumerate(poly):
            for f_idx, f_val in enumerate(factor):
                next_poly[p_idx + f_idx] ^= _gf_mul(p_val, f_val)
        poly = next_poly
    return poly


def _rs_compute_ec(data: list[int], ec_count: int) -> list[int]:
    gen = _rs_generator_poly(ec_count)
    remainder = list(data) + ([0] * ec_count)
    for i in range(len(data)):
        coef = remainder[i]
        if coef != 0:
            for j in range(1, len(gen)):
                remainder[i + j] ^= _gf_mul(gen[j], coef)
    return remainder[len(data) :]


def _select_version(payload_len: int) -> _QrVersionSpec:
    for spec in _VERSION_SPECS:
        if payload_len <= spec.max_byte_capacity:
            return spec
    raise ValueError(
        f"Payload excede capacidade máxima suportada pelo QR Code V12 ({payload_len} bytes)."
    )


def _encode_byte_codewords(data_bytes: bytes, spec: _QrVersionSpec) -> list[int]:
    bits: list[int] = []

    def _push_bits(val: int, width: int) -> None:
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    # Modo Byte (0100) + contagem de bytes
    _push_bits(0b0100, 4)
    _push_bits(len(data_bytes), spec.char_count_bits)
    for b in data_bytes:
        _push_bits(b, 8)

    total_data_bits = spec.total_data_cw * 8
    terminator_len = min(4, total_data_bits - len(bits))
    bits.extend([0] * terminator_len)

    while len(bits) % 8 != 0:
        bits.append(0)

    codewords: list[int] = []
    for i in range(0, len(bits), 8):
        byte_val = 0
        for j in range(8):
            byte_val = (byte_val << 1) | bits[i + j]
        codewords.append(byte_val)

    pad_bytes = (0xEC, 0x11)
    pad_idx = 0
    while len(codewords) < spec.total_data_cw:
        codewords.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    return codewords


def _interleave_blocks(data_cw: list[int], spec: _QrVersionSpec) -> list[int]:
    data_blocks: list[list[int]] = []
    ec_blocks: list[list[int]] = []
    offset = 0

    for _ in range(spec.g1_blocks):
        block = data_cw[offset : offset + spec.g1_data_cw]
        offset += spec.g1_data_cw
        data_blocks.append(block)
        ec_blocks.append(_rs_compute_ec(block, spec.ec_cw_per_block))

    for _ in range(spec.g2_blocks):
        block = data_cw[offset : offset + spec.g2_data_cw]
        offset += spec.g2_data_cw
        data_blocks.append(block)
        ec_blocks.append(_rs_compute_ec(block, spec.ec_cw_per_block))

    bits: list[int] = []

    def _append_byte(val: int) -> None:
        for shift in range(7, -1, -1):
            bits.append((val >> shift) & 1)

    max_data_len = max(len(b) for b in data_blocks)
    for col in range(max_data_len):
        for block in data_blocks:
            if col < len(block):
                _append_byte(block[col])

    for col in range(spec.ec_cw_per_block):
        for ec in ec_blocks:
            _append_byte(ec[col])

    bits.extend([0] * spec.remainder_bits)
    return bits


def _bch_format_bits(mask_id: int) -> int:
    # ECC Level L = 0b01
    data = (0b01 << 3) | (mask_id & 0b111)
    rem = data << 10
    generator = 0x537
    for shift in range(4, -1, -1):
        if rem & (1 << (shift + 10)):
            rem ^= generator << shift
    raw = (data << 10) | rem
    return raw ^ 0x5412


def _bch_version_bits(version: int) -> int:
    rem = version << 12
    generator = 0x1F25
    for shift in range(5, -1, -1):
        if rem & (1 << (shift + 12)):
            rem ^= generator << shift
    return (version << 12) | rem


def _build_base_matrix(spec: _QrVersionSpec) -> tuple[list[list[int]], list[list[bool]]]:
    size = spec.size
    matrix = [[0] * size for _ in range(size)]
    is_func = [[False] * size for _ in range(size)]

    def _set_func(r: int, c: int, dark: bool) -> None:
        matrix[r][c] = 1 if dark else 0
        is_func[r][c] = True

    def _draw_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    _set_func(r, c, False)
                elif (
                    dr in (0, 6)
                    or dc in (0, 6)
                    or (2 <= dr <= 4 and 2 <= dc <= 4)
                ):
                    _set_func(r, c, True)
                else:
                    _set_func(r, c, False)

    _draw_finder(0, 0)
    _draw_finder(0, size - 7)
    _draw_finder(size - 7, 0)

    # Alignment patterns
    coords = spec.alignment_coords
    for r_center in coords:
        for c_center in coords:
            if is_func[r_center][c_center]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    dark = (
                        abs(dr) == 2
                        or abs(dc) == 2
                        or (dr == 0 and dc == 0)
                    )
                    _set_func(r_center + dr, c_center + dc, dark)

    # Timing patterns
    for i in range(8, size - 8):
        dark = (i % 2) == 0
        if not is_func[6][i]:
            _set_func(6, i, dark)
        if not is_func[i][6]:
            _set_func(i, 6, dark)

    # Dark module
    _set_func((4 * spec.version) + 9, 8, True)

    # Reserve format info modules
    for i in range(9):
        if i != 6:
            is_func[8][i] = True
            is_func[i][8] = True
    for i in range(1, 8):
        is_func[size - i][8] = True
    for i in range(1, 9):
        is_func[8][size - i] = True

    # Version info (V7+)
    if spec.version >= 7:
        v_bits = _bch_version_bits(spec.version)
        for b in range(18):
            dark = bool((v_bits >> b) & 1)
            row_tr = b // 3
            col_tr = size - 11 + (b % 3)
            _set_func(row_tr, col_tr, dark)

            row_bl = size - 11 + (b % 3)
            col_bl = b // 3
            _set_func(row_bl, col_bl, dark)

    return matrix, is_func


def _place_data_bits(
    matrix: list[list[int]],
    is_func: list[list[bool]],
    bits: list[int],
) -> None:
    size = len(matrix)
    bit_idx = 0
    col = size - 1
    upward = True

    while col > 0:
        if col == 6:
            col -= 1
        row_range = range(size - 1, -1, -1) if upward else range(size)
        for row in row_range:
            for dc in (0, -1):
                c = col + dc
                if not is_func[row][c]:
                    matrix[row][c] = bits[bit_idx]
                    bit_idx += 1
        col -= 2
        upward = not upward

    if bit_idx != len(bits):
        raise RuntimeError(
            f"Erro interno na matriz QR: esperava {len(bits)} bits, posicionou {bit_idx}."
        )


def _apply_mask_and_format(
    base_matrix: list[list[int]],
    is_func: list[list[bool]],
    mask_id: int,
) -> list[list[int]]:
    size = len(base_matrix)
    masked = [row[:] for row in base_matrix]

    for r in range(size):
        for c in range(size):
            if is_func[r][c]:
                continue
            invert = False
            if mask_id == 0:
                invert = (r + c) % 2 == 0
            elif mask_id == 1:
                invert = r % 2 == 0
            elif mask_id == 2:
                invert = c % 3 == 0
            elif mask_id == 3:
                invert = (r + c) % 3 == 0
            elif mask_id == 4:
                invert = ((r // 2) + (c // 3)) % 2 == 0
            elif mask_id == 5:
                invert = ((r * c) % 2) + ((r * c) % 3) == 0
            elif mask_id == 6:
                invert = (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
            elif mask_id == 7:
                invert = (((r + c) % 2) + ((r * c) % 3)) % 2 == 0
            if invert:
                masked[r][c] ^= 1

    fmt = _bch_format_bits(mask_id)
    top_left_coords = (
        (8, 0),
        (8, 1),
        (8, 2),
        (8, 3),
        (8, 4),
        (8, 5),
        (8, 7),
        (8, 8),
        (7, 8),
        (5, 8),
        (4, 8),
        (3, 8),
        (2, 8),
        (1, 8),
        (0, 8),
    )
    for idx, (r, c) in enumerate(top_left_coords):
        bit = (fmt >> (14 - idx)) & 1
        masked[r][c] = bit

    for idx in range(7):
        masked[size - 1 - idx][8] = (fmt >> (14 - idx)) & 1
    for idx in range(8):
        masked[8][size - 8 + idx] = (fmt >> (7 - idx)) & 1

    return masked


def _compute_penalty(matrix: list[list[int]]) -> int:
    size = len(matrix)
    penalty = 0

    # N1: 5+ módulos consecutivos da mesma cor (linhas e colunas)
    for r in range(size):
        run_len = 1
        for c in range(1, size):
            if matrix[r][c] == matrix[r][c - 1]:
                run_len += 1
            else:
                if run_len >= 5:
                    penalty += 3 + (run_len - 5)
                run_len = 1
        if run_len >= 5:
            penalty += 3 + (run_len - 5)

    for c in range(size):
        run_len = 1
        for r in range(1, size):
            if matrix[r][c] == matrix[r - 1][c]:
                run_len += 1
            else:
                if run_len >= 5:
                    penalty += 3 + (run_len - 5)
                run_len = 1
        if run_len >= 5:
            penalty += 3 + (run_len - 5)

    # N2: blocos 2x2 da mesma cor
    for r in range(size - 1):
        for c in range(size - 1):
            val = matrix[r][c]
            if (
                matrix[r][c + 1] == val
                and matrix[r + 1][c] == val
                and matrix[r + 1][c + 1] == val
            ):
                penalty += 3

    # N3: padrão finder-like 1:1:3:1:1 com 4 brancos antes ou depois
    p1 = (1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0)
    p2 = (0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1)
    for r in range(size):
        row = matrix[r]
        for c in range(size - 10):
            seg = tuple(row[c : c + 11])
            if seg == p1 or seg == p2:
                penalty += 40
    for c in range(size):
        for r in range(size - 10):
            seg = tuple(matrix[r + k][c] for k in range(11))
            if seg == p1 or seg == p2:
                penalty += 40

    # N4: proporção de módulos escuros vs 50%
    dark_count = sum(sum(row) for row in matrix)
    total_modules = size * size
    pct = (dark_count * 100) // total_modules
    prev5 = (pct // 5) * 5
    next5 = prev5 + 5
    penalty += min(abs(prev5 - 50) // 5, abs(next5 - 50) // 5) * 10

    return penalty


def build_qr_matrix(data: str) -> list[list[int]]:
    """Codifica string em matriz binária QR Code (1=escuro, 0=claro)."""
    if not data:
        raise ValueError("Conteúdo para QR Code não pode estar vazio.")
    raw_bytes = data.encode("utf-8")
    spec = _select_version(len(raw_bytes))
    data_cw = _encode_byte_codewords(raw_bytes, spec)
    bitstream = _interleave_blocks(data_cw, spec)

    base_matrix, is_func = _build_base_matrix(spec)
    _place_data_bits(base_matrix, is_func, bitstream)

    best_matrix: list[list[int]] | None = None
    best_penalty: int | None = None
    for mask_id in range(8):
        candidate = _apply_mask_and_format(base_matrix, is_func, mask_id)
        score = _compute_penalty(candidate)
        if best_penalty is None or score < best_penalty:
            best_penalty = score
            best_matrix = candidate

    assert best_matrix is not None
    return best_matrix


def generate_qr_svg(data: str, *, quiet_zone: int = 4) -> str:
    """Gera SVG vetorial nítido (shape-rendering='crispEdges') para o QR Code."""
    matrix = build_qr_matrix(data)
    size = len(matrix)
    view_size = size + (quiet_zone * 2)

    path_segments: list[str] = []
    for r in range(size):
        row = matrix[r]
        c = 0
        while c < size:
            if row[c] == 1:
                start = c
                while c < size and row[c] == 1:
                    c += 1
                run = c - start
                path_segments.append(
                    f"M{start + quiet_zone} {r + quiet_zone}h{run}v1h-{run}z"
                )
            else:
                c += 1

    path_d = "".join(path_segments)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="0 0 {view_size} {view_size}" '
        f'shape-rendering="crispEdges" role="img" aria-label="QR Code Pix">'
        f'<rect width="{view_size}" height="{view_size}" fill="#ffffff"/>'
        f'<path fill="#000000" d="{path_d}"/>'
        f"</svg>"
    )
