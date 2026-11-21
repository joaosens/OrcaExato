"""Gerador determinístico de PDFs corporativos usando fpdf2 (pure Python)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from fpdf import FPDF, XPos, YPos

from app.models.entities import CompanyConfig, Quote, QuoteItem, QuoteItemCost
from app.modules.pricing_engine.calculator import CalculatedBomLine
from app.schemas.api import BomLineOut

UNIT_LABELS = {
    "M2": "m²",
    "ML": "m",
    "UN": "un",
    "HOUR": "h",
}

STATUS_LABELS = {
    "DRAFT": "Rascunho",
    "SENT": "Aguardando Aprovação",
    "APPROVED": "Aprovado",
    "REJECTED": "Recusado",
}


def _safe_latin1(text: str | None) -> str:
    """Normaliza caracteres fora de latin-1 preservando acentuação PT-BR."""
    if not text:
        return ""
    replacements = {
        "\u2014": "-",
        "\u2013": "-",
        "\u2022": "-",
        "\u201c": '"',
        "\u201d": '"',
        "\u2018": "'",
        "\u2019": "'",
        "\u2026": "...",
        "\u00a0": " ",
    }
    normalized = text
    for src, dst in replacements.items():
        normalized = normalized.replace(src, dst)
    return normalized.encode("latin-1", errors="replace").decode("latin-1")


def _format_brl(cents: int) -> str:
    """Formata centavos inteiros em BRL usando exclusivamente aritmética inteira."""
    sign = "-" if cents < 0 else ""
    abs_cents = abs(cents)
    reais = abs_cents // 100
    centavos = abs_cents % 100
    reais_str = f"{reais:,}".replace(",", ".")
    return f"{sign}R$ {reais_str},{centavos:02d}"


def _format_milli(milli: int, unit_type: str) -> str:
    """Formata mili-unidades inteiras (x1000) com unidade amigável."""
    whole = milli // 1000
    frac = abs(milli) % 1000
    unit_suffix = UNIT_LABELS.get(unit_type, unit_type)
    if unit_type == "UN" and frac == 0:
        return f"{whole} {unit_suffix}"
    if frac % 10 == 0:
        return f"{whole},{frac // 10:02d} {unit_suffix}"
    return f"{whole},{frac:03d} {unit_suffix}"


def _format_dims(width_mm: int, height_mm: int, depth_mm: int) -> str:
    if depth_mm > 0:
        return f"{width_mm} x {height_mm} x {depth_mm} mm"
    return f"{width_mm} x {height_mm} mm"


def _format_dt(dt: datetime | None) -> str:
    if dt is None:
        return "-"
    return dt.strftime("%d/%m/%Y")


def _format_dt_full(dt: datetime | None) -> str:
    if dt is None:
        return "-"
    return dt.strftime("%d/%m/%Y %H:%M")


class _OrcaExatoPDF(FPDF):
    """Documento PDF base com cabeçalho corporativo e rodapé paginado."""

    def __init__(
        self,
        *,
        company: CompanyConfig,
        doc_title: str,
        doc_subtitle: str,
    ) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.company = company
        self.doc_title = doc_title
        self.doc_subtitle = doc_subtitle
        self.alias_nb_pages()
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(14, 14, 14)

    def header(self) -> None:
        self.set_fill_color(15, 23, 42)
        self.rect(14, 12, 182, 20, style="F")

        self.set_xy(18, 14)
        self.set_text_color(255, 255, 255)
        self.set_font("Helvetica", "B", 13)
        self.cell(
            105,
            6,
            _safe_latin1(self.company.company_name),
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
        )

        self.set_font("Helvetica", "B", 11)
        self.cell(
            69,
            6,
            _safe_latin1(self.doc_title),
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

        self.set_x(18)
        self.set_font("Helvetica", "", 8.5)
        self.set_text_color(203, 213, 225)
        company_meta = (
            f"CNPJ: {self.company.cnpj} | WhatsApp: {self.company.phone_whatsapp}"
        )
        self.cell(
            105,
            5,
            _safe_latin1(company_meta),
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
        )
        self.cell(
            69,
            5,
            _safe_latin1(self.doc_subtitle),
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

        self.set_text_color(15, 23, 42)
        self.ln(7)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_draw_color(226, 232, 240)
        self.line(14, self.get_y(), 196, self.get_y())
        self.set_font("Helvetica", "", 8)
        self.set_text_color(100, 116, 139)
        self.cell(
            130,
            6,
            _safe_latin1(f"{self.company.company_name} - Documento gerado pelo OrcaExato"),
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
        )
        self.cell(52, 6, _safe_latin1(f"Página {self.page_no()}/{{nb}}"), align="R")


def generate_client_proposal_pdf(
    *,
    company: CompanyConfig,
    quote: Quote,
    items: Sequence[tuple[QuoteItem, str]],
) -> bytes:
    """
    Gera PDF da Proposta Comercial para o cliente.

    REGRA DE SEGURANÇA: Nunca exibir custos diretos, margens internas ou lista de insumos.
    """
    pdf = _OrcaExatoPDF(
        company=company,
        doc_title="PROPOSTA COMERCIAL",
        doc_subtitle=f"N° {quote.quote_number} (v{quote.revision_number})",
    )
    pdf.add_page()

    # Card Dados do Cliente e da Proposta
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    y_box = pdf.get_y()
    pdf.rect(14, y_box, 182, 24, style="DF")

    pdf.set_xy(18, y_box + 3)
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(96, 4.5, _safe_latin1("CLIENTE"), new_x=XPos.RIGHT, new_y=YPos.TOP)
    pdf.cell(78, 4.5, _safe_latin1("DETALHES DA PROPOSTA"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_x(18)
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(96, 5.5, _safe_latin1(quote.customer_name), new_x=XPos.RIGHT, new_y=YPos.TOP)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.cell(
        78,
        5.5,
        _safe_latin1(
            f"Emissão: {_format_dt(quote.created_at)}  |  Validade: {_format_dt(quote.valid_until)}"
        ),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    pdf.set_x(18)
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(51, 65, 85)
    doc_part = f" | Doc: {quote.customer_document}" if quote.customer_document else ""
    pdf.cell(
        96,
        5,
        _safe_latin1(f"Tel/WhatsApp: {quote.customer_phone}{doc_part}"),
        new_x=XPos.RIGHT,
        new_y=YPos.TOP,
    )
    status_text = STATUS_LABELS.get(quote.status, quote.status)
    pdf.cell(78, 5, _safe_latin1(f"Situação: {status_text}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_y(y_box + 29)

    # Tabela de Itens Comerciais
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        0,
        6,
        _safe_latin1("Itens e Especificações Sob Medida"),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(1)

    col_widths = [9, 54, 43, 30, 10, 18, 18]
    headers = ["#", "Ambiente / Descrição", "Modelo", "Medidas", "Qtd", "Unitário", "Total"]

    def _draw_table_header() -> None:
        pdf.set_fill_color(30, 41, 59)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 8.5)
        for idx, title in enumerate(headers):
            align = "R" if idx >= 4 else "L"
            pdf.cell(col_widths[idx], 7, _safe_latin1(title), border=0, align=align, fill=True)
        pdf.ln()

    _draw_table_header()

    pdf.set_font("Helvetica", "", 8.5)
    for index, (item, template_name) in enumerate(items, start=1):
        if pdf.get_y() > 250:
            pdf.add_page()
            _draw_table_header()
            pdf.set_font("Helvetica", "", 8.5)

        fill = index % 2 == 0
        pdf.set_fill_color(248, 250, 252) if fill else pdf.set_fill_color(255, 255, 255)
        pdf.set_text_color(15, 23, 42)
        pdf.set_draw_color(226, 232, 240)

        dims = _format_dims(item.width_mm, item.height_mm, item.depth_mm)
        row_values = [
            str(index),
            item.item_label[:30],
            template_name[:25],
            dims,
            str(item.quantity),
            _format_brl(item.unit_suggested_price_cents),
            _format_brl(item.line_total_suggested_cents),
        ]
        for col_idx, val in enumerate(row_values):
            align = "R" if col_idx >= 4 else "L"
            pdf.cell(
                col_widths[col_idx],
                7,
                _safe_latin1(val),
                border="B",
                align=align,
                fill=True,
            )
        pdf.ln()

    pdf.ln(5)

    # Bloco de Totais
    if pdf.get_y() > 235:
        pdf.add_page()

    x_summary = 114
    summary_w = 82
    pdf.set_x(x_summary)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(44, 6, _safe_latin1("Subtotal dos Itens:"), new_x=XPos.RIGHT, new_y=YPos.TOP)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        38,
        6,
        _safe_latin1(_format_brl(quote.subtotal_suggested_cents)),
        align="R",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    if quote.discount_cents > 0:
        pdf.set_x(x_summary)
        pdf.set_text_color(5, 150, 105)
        pdf.cell(44, 6, _safe_latin1("Desconto Comercial:"), new_x=XPos.RIGHT, new_y=YPos.TOP)
        pdf.cell(
            38,
            6,
            _safe_latin1(f"- {_format_brl(quote.discount_cents)}"),
            align="R",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    pdf.set_x(x_summary)
    pdf.set_fill_color(238, 242, 255)
    pdf.set_draw_color(165, 180, 252)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(30, 27, 75)
    pdf.cell(
        44,
        9,
        _safe_latin1("VALOR TOTAL:"),
        border="TB",
        fill=True,
        new_x=XPos.RIGHT,
        new_y=YPos.TOP,
    )
    pdf.cell(
        summary_w - 44,
        9,
        _safe_latin1(_format_brl(quote.total_final_cents)),
        border="TB",
        align="R",
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    pdf.ln(6)

    # Selo de Aprovação Digital se aprovado
    if quote.status == "APPROVED" and quote.approved_by_name:
        pdf.set_fill_color(236, 253, 245)
        pdf.set_draw_color(16, 185, 129)
        y_app = pdf.get_y()
        pdf.rect(14, y_app, 182, 16, style="DF")
        pdf.set_xy(18, y_app + 2.5)
        pdf.set_font("Helvetica", "B", 9.5)
        pdf.set_text_color(6, 95, 70)
        pdf.cell(
            0,
            5,
            _safe_latin1("PROPOSTA APROVADA DIGITALMENTE"),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        pdf.set_x(18)
        pdf.set_font("Helvetica", "", 8.5)
        pdf.cell(
            0,
            5,
            _safe_latin1(
                f"Responsável: {quote.approved_by_name} | CPF/CNPJ: {quote.approved_by_doc or '-'} | "
                f"Data/Hora: {_format_dt_full(quote.approved_at)} UTC"
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        pdf.set_y(y_app + 20)

    # Condições e Observações
    pdf.set_font("Helvetica", "B", 9.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        0,
        6,
        _safe_latin1("Condições Comerciais e Observações"),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    notes_text = quote.notes.strip() or (
        "Proposta sujeita à conferência técnica das medidas no local antes da fabricação. "
        "Prazo de entrega contado após aprovação formal e sinal."
    )
    pdf.multi_cell(182, 4.8, _safe_latin1(notes_text))

    return bytes(pdf.output())


def generate_workshop_bom_pdf(
    *,
    company: CompanyConfig,
    quote: Quote,
    items: Sequence[tuple[QuoteItem, str, list[QuoteItemCost]]],
    consolidated_bom: Sequence[BomLineOut | CalculatedBomLine],
    include_costs: bool = False,
) -> bytes:
    """Gera PDF interno da Ordem de Produção e Mapa Consolidado de Insumos (Oficina)."""
    pdf = _OrcaExatoPDF(
        company=company,
        doc_title="ORDEM DE PRODUÇÃO",
        doc_subtitle=f"Ref: {quote.quote_number} (v{quote.revision_number})",
    )
    pdf.add_page()

    # Resumo da Ordem
    pdf.set_fill_color(248, 250, 252)
    pdf.set_draw_color(226, 232, 240)
    y_top = pdf.get_y()
    pdf.rect(14, y_top, 182, 18, style="DF")
    pdf.set_xy(18, y_top + 3)
    pdf.set_font("Helvetica", "B", 9.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        105,
        5.5,
        _safe_latin1(f"Cliente: {quote.customer_name} ({quote.customer_phone})"),
        new_x=XPos.RIGHT,
        new_y=YPos.TOP,
    )
    status_text = STATUS_LABELS.get(quote.status, quote.status)
    pdf.cell(
        69,
        5.5,
        _safe_latin1(f"Status: {status_text}"),
        align="R",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_x(18)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(71, 85, 105)
    pdf.cell(
        174,
        5,
        _safe_latin1(
            f"Emissão: {_format_dt_full(quote.created_at)} | Total de Itens: {len(items)} | "
            "Uso exclusivo da Produção / Compras"
        ),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_y(y_top + 23)

    # Seção 1: Detalhamento de Corte e BOM por Item
    pdf.set_font("Helvetica", "B", 10.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        0,
        6,
        _safe_latin1("1. Lista de Fabricação e Consumo por Item"),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(1)

    if include_costs:
        sub_cols = [28, 74, 26, 27, 27]
        sub_headers = [
            "Código",
            "Insumo",
            "Qtd Líquida",
            "Qtd Bruta (+Perda)",
            "Custo Congelado",
        ]
    else:
        sub_cols = [32, 92, 28, 30]
        sub_headers = ["Código", "Insumo", "Qtd Líquida", "Qtd Bruta (+Perda)"]

    for idx, (item, template_name, costs) in enumerate(items, start=1):
        if pdf.get_y() > 235:
            pdf.add_page()

        pdf.set_fill_color(241, 245, 249)
        pdf.set_draw_color(203, 213, 225)
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(15, 23, 42)
        dims = _format_dims(item.width_mm, item.height_mm, item.depth_mm)
        pdf.cell(
            182,
            7,
            _safe_latin1(
                f"#{idx} {item.item_label}  |  {template_name}  |  Medidas: {dims}  |  Qtd: {item.quantity}"
            ),
            border=1,
            fill=True,
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

        pdf.set_font("Helvetica", "B", 7.8)
        pdf.set_text_color(71, 85, 105)
        for c_idx, h in enumerate(sub_headers):
            align = "R" if c_idx >= 2 else "L"
            pdf.cell(sub_cols[c_idx], 5.5, _safe_latin1(h), border="B", align=align)
        pdf.ln()

        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(30, 41, 59)
        for cost in costs:
            if pdf.get_y() > 268:
                pdf.add_page()
            vals = [
                cost.material_code,
                cost.material_name[: (42 if include_costs else 52)],
                _format_milli(cost.net_qty_milli, cost.unit_type),
                _format_milli(cost.gross_qty_milli, cost.unit_type),
            ]
            if include_costs:
                vals.append(_format_brl(cost.total_cost_cents))
            for c_idx, val in enumerate(vals):
                align = "R" if c_idx >= 2 else "L"
                pdf.cell(sub_cols[c_idx], 5.5, _safe_latin1(val), border="B", align=align)
            pdf.ln()

        pdf.ln(3)

    # Seção 2: Mapa Consolidado de Separação / Compra
    if pdf.get_y() > 220:
        pdf.add_page()

    pdf.ln(2)
    pdf.set_font("Helvetica", "B", 10.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(
        0,
        6,
        _safe_latin1("2. Mapa Consolidado de Compra e Separação de Insumos"),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(1)

    if include_costs:
        map_cols = [28, 70, 27, 29, 28]
        map_headers = [
            "Código",
            "Material / Mão de Obra",
            "Líquido Total",
            "Bruto a Separar",
            "Custo Total",
        ]
    else:
        map_cols = [32, 88, 30, 32]
        map_headers = [
            "Código",
            "Material / Mão de Obra",
            "Líquido Total",
            "Bruto a Separar",
        ]

    pdf.set_fill_color(30, 41, 59)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 8.5)
    for c_idx, h in enumerate(map_headers):
        align = "R" if c_idx >= 2 else "L"
        pdf.cell(map_cols[c_idx], 7, _safe_latin1(h), align=align, fill=True)
    pdf.ln()

    pdf.set_font("Helvetica", "", 8.5)
    total_bom_cents = 0
    for r_idx, line in enumerate(consolidated_bom):
        if pdf.get_y() > 265:
            pdf.add_page()
        fill = r_idx % 2 == 1
        pdf.set_fill_color(248, 250, 252) if fill else pdf.set_fill_color(255, 255, 255)
        pdf.set_text_color(15, 23, 42)
        total_bom_cents += line.total_cost_cents
        vals = [
            line.material_code,
            line.material_name[: (40 if include_costs else 48)],
            _format_milli(line.net_qty_milli, line.unit_type),
            _format_milli(line.gross_qty_milli, line.unit_type),
        ]
        if include_costs:
            vals.append(_format_brl(line.total_cost_cents))
        for c_idx, val in enumerate(vals):
            align = "R" if c_idx >= 2 else "L"
            pdf.cell(
                map_cols[c_idx],
                6.5,
                _safe_latin1(val),
                border="B",
                align=align,
                fill=True,
            )
        pdf.ln()

    if include_costs:
        pdf.set_font("Helvetica", "B", 9.5)
        pdf.set_fill_color(241, 245, 249)
        pdf.cell(
            154,
            7.5,
            _safe_latin1("Custo Direto Total Congelado (Oficina):"),
            border="TB",
            align="R",
            fill=True,
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
        )
        pdf.cell(
            28,
            7.5,
            _safe_latin1(_format_brl(total_bom_cents)),
            border="TB",
            align="R",
            fill=True,
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    return bytes(pdf.output())
