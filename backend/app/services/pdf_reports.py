"""ReportLab PDF generators for A5 Landscape Expense Vouchers and A4 Cash Flow Summary Reports."""

from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Flowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models import EventSettings, ExpenseVoucher
from app.schemas import (
    BudgetCategoryOut,
    CashFlowSummaryOut,
    ZoneCountItem,
    clean_receipt_numbers,
)

# Official NEMD logo asset (same asset as frontend/public/nemd-logo.png)
LOGO_PATH = Path(__file__).resolve().parent.parent / "assets" / "nemd-logo.png"

# A5 Landscape dimensions: 210mm x 148mm
A5_LANDSCAPE = (210 * mm, 148 * mm)

# Official organization heading lines
ORG_LINE_1 = "CHRISTIAN AND MISSIONARY ALLIANCE CHURCHES OF THE PHILIPPINES"
ORG_LINE_2 = "ALLIANCE YOUTH OF THE PHILIPPINES"
ORG_LINE_3 = "NORTHEASTERN MINDANAO DISTRICT"

# Warm SIDLAK 2026 gold/ivory/bronze editorial palette
BRONZE_DARK = colors.HexColor("#5C3208")
AMBER_MAIN = colors.HexColor("#B5670D")
GOLD_MID = colors.HexColor("#E0961A")
SUNBEAM_LIGHT = colors.HexColor("#FEF3C7")
IVORY_TINT = colors.HexColor("#FFFBEB")
ESPRESSO_900 = colors.HexColor("#2D1B0A")
STONE_600 = colors.HexColor("#57483A")
STONE_400 = colors.HexColor("#786B5E")
BORDER_GOLD = colors.HexColor("#E5C78B")
LINE_SOFT = colors.HexColor("#E7DCC8")
ROSE_DARK = colors.HexColor("#991B1B")
ROSE_BG = colors.HexColor("#FEE2E2")
EMERALD_DARK = colors.HexColor("#166534")
EMERALD_BG = colors.HexColor("#DCFCE7")
WHITE = colors.white


def _sanitize_winansi(text: str | None) -> str:
    """Replace non-WinAnsi characters (like peso sign) so built-in Helvetica never prints glyph boxes."""
    if not text:
        return ""
    cleaned = str(text).replace("\u20b1", "PHP ")
    # Normalize common curly quotes / special spaces while preserving standard Latin-1/WinAnsi
    cleaned = (
        cleaned.replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u00a0", " ")
    )
    return cleaned


def _format_php(amount: float | int | None) -> str:
    """Format currency using WinAnsi-safe 'PHP #,##0.00' (supports negative values cleanly)."""
    value = float(amount or 0.0)
    if abs(value) < 0.005:
        value = 0.0
    if value < 0:
        return f"-PHP {abs(value):,.2f}"
    return f"PHP {value:,.2f}"


def _resolve_event_title(event_name: str | None) -> str:
    cleaned = _sanitize_winansi((event_name or "").strip())
    if not cleaned:
        return "SIDLAK 2026"
    if "SIDLAK 2026" not in cleaned.upper():
        return f"SIDLAK 2026 — {cleaned}"
    return cleaned


def _fit_font_size(text: str, font_name: str, start_size: float, min_size: float, max_width: float) -> float:
    size = start_size
    while size > min_size and stringWidth(text, font_name, size) > max_width:
        size -= 0.5
    return size


def _truncate_line(text: str, font_name: str, font_size: float, max_width: float) -> str:
    cleaned = " ".join(_sanitize_winansi(text).split())
    if stringWidth(cleaned, font_name, font_size) <= max_width:
        return cleaned
    trimmed = cleaned
    while len(trimmed) > 1 and stringWidth(trimmed + "...", font_name, font_size) > max_width:
        trimmed = trimmed[:-1]
    return trimmed.rstrip() + "..."


def _wrap_text(text: str, font_name: str, font_size: float, max_width: float, max_lines: int = 3) -> list[str]:
    """Wrap text cleanly within max_width and max_lines with safe ellipsis truncation."""
    cleaned = " ".join(_sanitize_winansi(text).split())
    if not cleaned:
        return [""]

    words = cleaned.split(" ")
    lines: list[str] = []
    current = ""

    for word in words:
        candidate = f"{current} {word}".strip() if current else word
        if stringWidth(candidate, font_name, font_size) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
                current = word
            else:
                lines.append(_truncate_line(word, font_name, font_size, max_width))
                current = ""
            if len(lines) == max_lines:
                break

    if current and len(lines) < max_lines:
        lines.append(current)
    elif current and len(lines) == max_lines:
        lines[-1] = _truncate_line(f"{lines[-1]} {current}", font_name, font_size, max_width)

    return lines


def _draw_logo_or_badge(c: canvas.Canvas, x: float, y: float, size: float) -> None:
    """Draw nemd-logo.png with mask='auto', or a clean NEMD monogram badge if missing."""
    if LOGO_PATH.exists():
        c.drawImage(
            str(LOGO_PATH),
            x,
            y,
            width=size,
            height=size,
            preserveAspectRatio=True,
            mask="auto",
        )
    else:
        cx = x + size / 2
        cy = y + size / 2
        c.saveState()
        c.setFillColor(SUNBEAM_LIGHT)
        c.setStrokeColor(AMBER_MAIN)
        c.setLineWidth(1.0)
        c.circle(cx, cy, size / 2 - 1, stroke=1, fill=1)
        c.setFillColor(BRONZE_DARK)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawCentredString(cx, cy - 2.5, "NEMD")
        c.restoreState()


def _build_bounded_paragraph(
    text: str,
    style: ParagraphStyle,
    max_width: float,
    max_height: float,
) -> tuple[Paragraph, float]:
    """Create a ReportLab Paragraph guaranteed to fit within max_width x max_height via binary truncation."""
    raw = _sanitize_winansi(text).strip()
    if not raw:
        raw = "No remarks provided."

    def make_para(content: str) -> tuple[Paragraph, float]:
        # Preserve explicit newlines as <br/> while escaping XML characters
        escaped_lines = [escape(line.strip()) for line in content.splitlines()]
        html = "<br/>".join(escaped_lines)
        p = Paragraph(html, style)
        _w, h = p.wrap(max_width, max_height * 4)
        return p, h

    para, h = make_para(raw)
    if h <= max_height:
        return para, h

    # Binary search on word count so long remarks never overflow A5 bounds
    words = raw.split()
    if len(words) <= 1:
        trimmed = raw
        while len(trimmed) > 3:
            trimmed = trimmed[:-1]
            p, ph = make_para(trimmed.rstrip() + "...")
            if ph <= max_height:
                return p, ph
        return make_para("...")

    lo, hi = 1, len(words)
    best_para, best_h = make_para("...")
    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = " ".join(words[:mid]).rstrip() + "..."
        p, ph = make_para(candidate)
        if ph <= max_height:
            best_para, best_h = p, ph
            lo = mid + 1
        else:
            hi = mid - 1
    return best_para, best_h


# ---------------------------------------------------------------------------
# A5 Landscape Printable Expense Voucher PDF
# ---------------------------------------------------------------------------


def generate_voucher_pdf(voucher: ExpenseVoucher, event_name: str = "SIDLAK 2026") -> bytes:
    """Generate a single A5 Landscape (210mm x 148mm) Printable Expense Disbursement Voucher PDF."""
    buf = BytesIO()
    page_w, page_h = A5_LANDSCAPE
    c = canvas.Canvas(buf, pagesize=A5_LANDSCAPE)
    c.setTitle(f"SIDLAK 2026 Expense Voucher - {voucher.voucher_number}")

    resolved_event = _resolve_event_title(event_name)
    margin_x = 9 * mm
    margin_bottom = 8 * mm
    margin_top = 8 * mm
    inner_x = margin_x
    inner_y = margin_bottom
    inner_w = page_w - 2 * margin_x
    inner_h = page_h - margin_bottom - margin_top

    # Outer ivory-white card frame with warm gold border
    c.setFillColor(WHITE)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(1.0)
    c.roundRect(inner_x, inner_y, inner_w, inner_h, 2.5 * mm, stroke=1, fill=1)

    # Top accent bar
    top_y = inner_y + inner_h
    c.setFillColor(BRONZE_DARK)
    c.rect(inner_x, top_y - 2.2 * mm, inner_w, 2.2 * mm, stroke=0, fill=1)

    # 1. Official Header Band (24mm)
    header_bottom = top_y - 25.5 * mm
    c.setFillColor(IVORY_TINT)
    c.rect(inner_x + 0.5, header_bottom, inner_w - 1, 23.3 * mm, stroke=0, fill=1)

    logo_size = 17.5 * mm
    _draw_logo_or_badge(c, inner_x + 3.5 * mm, header_bottom + 2.8 * mm, logo_size)

    # Official 3-line heading + event title
    text_x = inner_x + 23.5 * mm
    heading_max_w = 122 * mm
    c.setFillColor(BRONZE_DARK)
    org1_size = _fit_font_size(ORG_LINE_1, "Helvetica-Bold", 7.3, 5.5, heading_max_w)
    c.setFont("Helvetica-Bold", org1_size)
    c.drawString(text_x, top_y - 7.5 * mm, ORG_LINE_1)

    c.setFillColor(AMBER_MAIN)
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(text_x, top_y - 11.3 * mm, ORG_LINE_2)

    c.setFillColor(ESPRESSO_900)
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(text_x, top_y - 15.1 * mm, ORG_LINE_3)

    title_line = f"{resolved_event} — EXPENSE DISBURSEMENT VOUCHER"
    title_size = _fit_font_size(title_line, "Helvetica-Bold", 9.6, 7.0, heading_max_w)
    c.setFillColor(BRONZE_DARK)
    c.setFont("Helvetica-Bold", title_size)
    c.drawString(text_x, top_y - 21.0 * mm, title_line)

    # Voucher # & Date box on header right
    badge_w = 43 * mm
    badge_h = 18 * mm
    badge_x = inner_x + inner_w - badge_w - 3.5 * mm
    badge_y = header_bottom + 2.6 * mm
    c.setFillColor(WHITE)
    c.setStrokeColor(AMBER_MAIN)
    c.setLineWidth(0.9)
    c.roundRect(badge_x, badge_y, badge_w, badge_h, 1.8 * mm, stroke=1, fill=1)

    c.setFillColor(STONE_600)
    c.setFont("Helvetica-Bold", 6.2)
    c.drawCentredString(badge_x + badge_w / 2, badge_y + badge_h - 4.2 * mm, "VOUCHER NUMBER")

    v_num = _sanitize_winansi(voucher.voucher_number)
    v_num_size = _fit_font_size(v_num, "Helvetica-Bold", 11.5, 8.0, badge_w - 4 * mm)
    c.setFillColor(BRONZE_DARK)
    c.setFont("Helvetica-Bold", v_num_size)
    c.drawCentredString(badge_x + badge_w / 2, badge_y + badge_h - 10.2 * mm, v_num)

    v_date = voucher.voucher_date
    date_str = v_date.strftime("%b %d, %Y") if v_date else datetime.now(timezone.utc).strftime("%b %d, %Y")
    c.setFillColor(STONE_600)
    c.setFont("Helvetica", 7.2)
    c.drawCentredString(badge_x + badge_w / 2, badge_y + 2.6 * mm, f"Date: {date_str}")

    # Gold separator under header
    c.setStrokeColor(GOLD_MID)
    c.setLineWidth(1.0)
    c.line(inner_x, header_bottom, inner_x + inner_w, header_bottom)

    # 2. Metadata Strip (Category, Received By, Receipt Numbers)
    meta_top = header_bottom - 2.5 * mm
    meta_bottom = meta_top - 20.5 * mm
    left_col_x = inner_x + 4 * mm
    left_col_w = 104 * mm
    right_col_x = left_col_x + left_col_w + 5 * mm
    right_col_w = (inner_x + inner_w - 4 * mm) - right_col_x

    # Category pill + label
    c.setFillColor(STONE_600)
    c.setFont("Helvetica-Bold", 6.8)
    c.drawString(left_col_x, meta_top - 3.5 * mm, "EXPENSE CATEGORY")

    cat_text = _sanitize_winansi(voucher.expense_type).upper()
    cat_w = min(max(stringWidth(cat_text, "Helvetica-Bold", 8.5) + 6 * mm, 24 * mm), 62 * mm)
    c.setFillColor(SUNBEAM_LIGHT)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.6)
    c.roundRect(left_col_x + 32 * mm, meta_top - 5.4 * mm, cat_w, 5.4 * mm, 1.2 * mm, stroke=1, fill=1)
    c.setFillColor(BRONZE_DARK)
    cat_font_size = _fit_font_size(cat_text, "Helvetica-Bold", 8.2, 6.5, cat_w - 3 * mm)
    c.setFont("Helvetica-Bold", cat_font_size)
    c.drawCentredString(left_col_x + 32 * mm + cat_w / 2, meta_top - 3.8 * mm, cat_text)

    # Paid / Received By
    c.setFillColor(STONE_600)
    c.setFont("Helvetica-Bold", 6.8)
    c.drawString(left_col_x, meta_top - 10.5 * mm, "PAID TO / RECEIVED BY")
    rec_lines = _wrap_text(voucher.received_by, "Helvetica-Bold", 9.5, left_col_w, max_lines=2)
    c.setFillColor(ESPRESSO_900)
    c.setFont("Helvetica-Bold", 9.5)
    rec_y = meta_top - 14.8 * mm
    for line in rec_lines:
        c.drawString(left_col_x, rec_y, line)
        rec_y -= 4.0 * mm

    # Receipt / OR Numbers (bounded multi-line wrapping)
    c.setFillColor(STONE_600)
    c.setFont("Helvetica-Bold", 6.8)
    c.drawString(right_col_x, meta_top - 3.5 * mm, "RECEIPT / OR NUMBER(S)")
    receipts = clean_receipt_numbers(voucher.receipt_numbers)
    receipts_display = ", ".join(receipts) if receipts else "None recorded"
    receipt_lines = _wrap_text(receipts_display, "Helvetica", 8.2, right_col_w, max_lines=3)
    c.setFillColor(ESPRESSO_900 if receipts else STONE_400)
    c.setFont("Helvetica-Bold" if receipts else "Helvetica-Oblique", 8.2)
    r_y = meta_top - 8.0 * mm
    for line in receipt_lines:
        c.drawString(right_col_x, r_y, line)
        r_y -= 3.8 * mm

    # Thin divider below metadata
    c.setStrokeColor(LINE_SOFT)
    c.setLineWidth(0.6)
    c.line(inner_x + 4 * mm, meta_bottom, inner_x + inner_w - 4 * mm, meta_bottom)

    # 3. Middle Body: Remarks/Breakdown (Left) & Financial Summary Box (Right)
    body_top = meta_bottom - 3.0 * mm
    body_bottom = inner_y + 28.5 * mm
    body_h = body_top - body_bottom  # ~52mm

    fin_w = 68 * mm
    fin_x = inner_x + inner_w - 4 * mm - fin_w
    rem_x = inner_x + 4 * mm
    rem_w = fin_x - rem_x - 4.5 * mm

    # Remarks / Breakdown Box
    c.setFillColor(WHITE)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.7)
    c.roundRect(rem_x, body_bottom, rem_w, body_h, 1.5 * mm, stroke=1, fill=1)

    box_hdr_h = 5.6 * mm
    c.setFillColor(SUNBEAM_LIGHT)
    c.rect(rem_x + 0.4, body_top - box_hdr_h, rem_w - 0.8, box_hdr_h - 0.4, stroke=0, fill=1)
    c.setFillColor(BRONZE_DARK)
    c.setFont("Helvetica-Bold", 7.2)
    c.drawString(rem_x + 3 * mm, body_top - 4.0 * mm, "REMARKS / EXPENSE BREAKDOWN")

    rem_style = ParagraphStyle(
        "VoucherRemarks",
        fontName="Helvetica",
        fontSize=8.4,
        leading=11.0,
        textColor=ESPRESSO_900,
        alignment=TA_LEFT,
    )
    pad_x = 3.2 * mm
    pad_y = 2.6 * mm
    rem_inner_w = rem_w - 2 * pad_x
    rem_inner_h = body_h - box_hdr_h - 2 * pad_y
    rem_para, rem_actual_h = _build_bounded_paragraph(
        voucher.remarks or "No additional remarks.",
        rem_style,
        rem_inner_w,
        rem_inner_h,
    )
    rem_para.drawOn(c, rem_x + pad_x, body_top - box_hdr_h - pad_y - rem_actual_h)

    # Financial Summary Box
    c.setFillColor(WHITE)
    c.setStrokeColor(AMBER_MAIN)
    c.setLineWidth(0.9)
    c.roundRect(fin_x, body_bottom, fin_w, body_h, 1.5 * mm, stroke=1, fill=1)

    c.setFillColor(BRONZE_DARK)
    c.rect(fin_x + 0.4, body_top - box_hdr_h, fin_w - 0.8, box_hdr_h - 0.4, stroke=0, fill=1)
    c.setFillColor(WHITE)
    c.setFont("Helvetica-Bold", 7.2)
    c.drawString(fin_x + 3 * mm, body_top - 4.0 * mm, "FINANCIAL SUMMARY")

    # Amount Released
    row1_y = body_top - box_hdr_h - 7.0 * mm
    c.setFillColor(STONE_600)
    c.setFont("Helvetica", 7.8)
    c.drawString(fin_x + 3 * mm, row1_y, "Amount Released")
    amt_str = _format_php(voucher.amount)
    c.setFillColor(ESPRESSO_900)
    c.setFont("Helvetica-Bold", _fit_font_size(amt_str, "Helvetica-Bold", 9.0, 7.0, 32 * mm))
    c.drawRightString(fin_x + fin_w - 3 * mm, row1_y, amt_str)

    # Less: Change Returned (Sukli)
    row2_y = row1_y - 9.0 * mm
    c.setFillColor(STONE_600)
    c.setFont("Helvetica", 7.8)
    c.drawString(fin_x + 3 * mm, row2_y + 1.5 * mm, "Less: Change Returned")
    c.setFont("Helvetica-Oblique", 6.8)
    c.drawString(fin_x + 3 * mm, row2_y - 1.8 * mm, "(Sukli)")
    sukli_str = _format_php(voucher.change_returned)
    c.setFillColor(AMBER_MAIN)
    c.setFont("Helvetica-Bold", _fit_font_size(sukli_str, "Helvetica-Bold", 9.0, 7.0, 32 * mm))
    c.drawRightString(fin_x + fin_w - 3 * mm, row2_y, sukli_str)

    # Net Expense Highlight Box at bottom of Financial Summary
    net_box_h = 15.5 * mm
    c.setFillColor(SUNBEAM_LIGHT)
    c.rect(fin_x + 0.6, body_bottom + 0.6, fin_w - 1.2, net_box_h, stroke=0, fill=1)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.7)
    c.line(fin_x, body_bottom + net_box_h, fin_x + fin_w, body_bottom + net_box_h)

    c.setFillColor(BRONZE_DARK)
    c.setFont("Helvetica-Bold", 7.2)
    c.drawString(fin_x + 3 * mm, body_bottom + net_box_h - 4.5 * mm, "NET EXPENSE AMOUNT")

    net_str = _format_php(voucher.net_amount)
    net_font_size = _fit_font_size(net_str, "Helvetica-Bold", 12.5, 8.5, fin_w - 6 * mm)
    c.setFillColor(BRONZE_DARK)
    c.setFont("Helvetica-Bold", net_font_size)
    c.drawRightString(fin_x + fin_w - 3 * mm, body_bottom + 3.2 * mm, net_str)

    # 4. Three Signature Blocks
    sig_top = body_bottom - 3.5 * mm
    sig_gap = 7 * mm
    sig_total_w = inner_w - 8 * mm
    sig_col_w = (sig_total_w - 2 * sig_gap) / 3
    sig_base_x = inner_x + 4 * mm

    signatures = [
        ("PREPARED BY", voucher.prepared_by, "Working Committee"),
        ("APPROVED BY", voucher.approved_by, "Working Committee"),
        ("RECEIVED BY", voucher.received_by, "Payee / Recipient"),
    ]

    for idx, (label, person_name, role_caption) in enumerate(signatures):
        sx = sig_base_x + idx * (sig_col_w + sig_gap)
        c.setFillColor(STONE_600)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawString(sx, sig_top - 3.0 * mm, label)

        name_display = _truncate_line(person_name or "N/A", "Helvetica-Bold", 8.5, sig_col_w)
        c.setFillColor(ESPRESSO_900)
        c.setFont("Helvetica-Bold", _fit_font_size(name_display, "Helvetica-Bold", 8.5, 6.8, sig_col_w))
        c.drawCentredString(sx + sig_col_w / 2, sig_top - 11.5 * mm, name_display)

        line_y = sig_top - 13.5 * mm
        c.setStrokeColor(STONE_600)
        c.setLineWidth(0.7)
        c.line(sx, line_y, sx + sig_col_w, line_y)

        c.setFillColor(STONE_400)
        c.setFont("Helvetica", 6.5)
        c.drawCentredString(sx + sig_col_w / 2, line_y - 3.5 * mm, role_caption)

    # Subtle bottom footer inside page margin
    c.setFillColor(STONE_400)
    c.setFont("Helvetica", 6.5)
    c.drawString(inner_x, 3.6 * mm, f"{resolved_event} • Official Expense Disbursement Voucher")
    c.drawRightString(inner_x + inner_w, 3.6 * mm, f"Voucher {v_num}")

    c.showPage()
    c.save()
    return buf.getvalue()


# ---------------------------------------------------------------------------
# A4 Portrait Multi-Page Registration & Cash Flow Summary Report PDF
# ---------------------------------------------------------------------------


@dataclass
class SummaryReportData:
    event_settings: EventSettings
    onsite_count: int
    prereg_approved_count: int
    prereg_pending_count: int
    combined_total_delegates: int
    total_pastors: int
    total_working_committee: int
    total_pk: int
    zones: list[ZoneCountItem]
    churches_paid_count: int
    total_churches: int
    cash_flow: CashFlowSummaryOut
    categories: list[BudgetCategoryOut]
    vouchers: list[ExpenseVoucher]


class _OfficialReportHeader(Flowable):
    """Full-width official NEMD/AYP/SIDLAK 2026 editorial header with logo."""

    def __init__(self, width: float, event_name: str, event_tagline: str, generated_at: str) -> None:
        super().__init__()
        self.width = width
        self.height = 29 * mm
        self.event_name = _resolve_event_title(event_name)
        self.event_tagline = _sanitize_winansi(event_tagline or "")
        self.generated_at = generated_at

    def draw(self) -> None:
        c = self.canv
        w = self.width
        h = self.height

        c.saveState()
        c.setFillColor(IVORY_TINT)
        c.setStrokeColor(BORDER_GOLD)
        c.setLineWidth(0.9)
        c.roundRect(0, 0, w, h, 2 * mm, stroke=1, fill=1)

        # Top bronze accent bar
        c.setFillColor(BRONZE_DARK)
        c.rect(0, h - 2.2 * mm, w, 2.2 * mm, stroke=0, fill=1)

        # Logo on left
        _draw_logo_or_badge(c, 3.5 * mm, 4.2 * mm, 19 * mm)

        # Official heading text
        tx = 25.5 * mm
        max_tw = w - tx - 4 * mm
        c.setFillColor(BRONZE_DARK)
        c.setFont("Helvetica-Bold", _fit_font_size(ORG_LINE_1, "Helvetica-Bold", 7.8, 6.0, max_tw))
        c.drawString(tx, h - 7.5 * mm, ORG_LINE_1)

        c.setFillColor(AMBER_MAIN)
        c.setFont("Helvetica-Bold", 7.8)
        c.drawString(tx, h - 11.4 * mm, ORG_LINE_2)

        c.setFillColor(ESPRESSO_900)
        c.setFont("Helvetica-Bold", 7.8)
        c.drawString(tx, h - 15.3 * mm, ORG_LINE_3)

        report_title = f"{self.event_name} — REGISTRATION & CASH FLOW SUMMARY REPORT"
        c.setFillColor(BRONZE_DARK)
        c.setFont("Helvetica-Bold", _fit_font_size(report_title, "Helvetica-Bold", 10.5, 7.5, max_tw))
        c.drawString(tx, h - 21.0 * mm, report_title)

        sub_line = f"{self.event_tagline}  •  Generated: {self.generated_at}" if self.event_tagline else f"Generated: {self.generated_at}"
        c.setFillColor(STONE_600)
        c.setFont("Helvetica", 7.2)
        c.drawString(tx, h - 25.4 * mm, _truncate_line(sub_line, "Helvetica", 7.2, max_tw))

        c.restoreState()


class _NumberedReportCanvas(canvas.Canvas):
    """Canvas subclass that buffers pages to render accurate 'Page X of Y' footers."""

    def __init__(self, *args, event_title: str = "SIDLAK 2026", **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self._saved_page_states: list[dict] = []
        self._event_title = event_title

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_footer(num_pages)
            super().showPage()
        super().save()

    def _draw_footer(self, total_pages: int) -> None:
        page_w, _page_h = A4
        margin = 14 * mm
        self.saveState()
        self.setStrokeColor(BORDER_GOLD)
        self.setLineWidth(0.5)
        self.line(margin, 13 * mm, page_w - margin, 13 * mm)

        self.setFillColor(STONE_400)
        self.setFont("Helvetica", 7.5)
        self.drawString(
            margin,
            9 * mm,
            f"NEMD • {self._event_title} — Registration & Cash Flow Summary Report",
        )
        self.setFont("Helvetica-Bold", 7.5)
        self.drawRightString(
            page_w - margin,
            9 * mm,
            f"Page {self._pageNumber} of {total_pages}",
        )
        self.restoreState()


def generate_summary_pdf(report: SummaryReportData) -> bytes:
    """Generate an A4 Portrait multi-page Registration & Cash Flow Summary Report PDF."""
    buf = BytesIO()
    page_w, page_h = A4
    margin_x = 14 * mm
    usable_w = page_w - 2 * margin_x

    resolved_event = _resolve_event_title(report.event_settings.event_name)
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=margin_x,
        rightMargin=margin_x,
        topMargin=14 * mm,
        bottomMargin=18 * mm,
        title=f"{resolved_event} Registration & Cash Flow Summary Report",
    )

    section_hdr_style = ParagraphStyle(
        "SectionHdr",
        fontName="Helvetica-Bold",
        fontSize=10.5,
        leading=13,
        textColor=BRONZE_DARK,
        spaceBefore=6,
        spaceAfter=4,
    )
    tbl_hdr_style = ParagraphStyle(
        "TblHdr",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=9.5,
        textColor=WHITE,
        alignment=TA_CENTER,
    )
    tbl_hdr_left = ParagraphStyle("TblHdrL", parent=tbl_hdr_style, alignment=TA_LEFT)
    tbl_hdr_right = ParagraphStyle("TblHdrR", parent=tbl_hdr_style, alignment=TA_RIGHT)

    cell_left = ParagraphStyle(
        "CellL",
        fontName="Helvetica",
        fontSize=7.5,
        leading=9.5,
        textColor=ESPRESSO_900,
        alignment=TA_LEFT,
    )
    cell_bold_left = ParagraphStyle("CellBL", parent=cell_left, fontName="Helvetica-Bold")
    cell_center = ParagraphStyle("CellC", parent=cell_left, alignment=TA_CENTER)
    cell_right = ParagraphStyle("CellR", parent=cell_left, alignment=TA_RIGHT)
    cell_bold_right = ParagraphStyle("CellBR", parent=cell_right, fontName="Helvetica-Bold")

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    elements: list = []

    # Official Page 1 Header
    elements.append(
        _OfficialReportHeader(
            width=usable_w,
            event_name=report.event_settings.event_name,
            event_tagline=report.event_settings.event_tagline,
            generated_at=generated_at,
        )
    )
    elements.append(Spacer(1, 5 * mm))

    cf = report.cash_flow

    # -----------------------------------------------------------------------
    # Section 1: Registration & Zone Breakdown
    # -----------------------------------------------------------------------
    elements.append(Paragraph("1. REGISTRATION & ZONE BREAKDOWN", section_hdr_style))

    reg_kpi_rows = [
        [
            Paragraph("Registration Metric", tbl_hdr_left),
            Paragraph("Count", tbl_hdr_right),
            Paragraph("Amount (PHP)", tbl_hdr_right),
            Paragraph("Convention Role / Status", tbl_hdr_left),
            Paragraph("Count", tbl_hdr_right),
        ],
        [
            Paragraph("On-Site Registrations", cell_left),
            Paragraph(f"{report.onsite_count:,}", cell_right),
            Paragraph(_format_php(cf.onsite_amount_total), cell_right),
            Paragraph("Combined Total Delegates", cell_bold_left),
            Paragraph(f"{report.combined_total_delegates:,}", cell_bold_right),
        ],
        [
            Paragraph("Pre-Registration (Approved)", cell_left),
            Paragraph(f"{report.prereg_approved_count:,}", cell_right),
            Paragraph(_format_php(cf.prereg_approved_amount_total), cell_right),
            Paragraph("Pastors Joined (incl. Pending)", cell_left),
            Paragraph(f"{report.total_pastors:,}", cell_right),
        ],
        [
            Paragraph("Pre-Registration (Pending)", cell_left),
            Paragraph(f"{report.prereg_pending_count:,}", cell_right),
            Paragraph(_format_php(cf.prereg_pending_amount_total), cell_right),
            Paragraph("Working Committee", cell_left),
            Paragraph(f"{report.total_working_committee:,}", cell_right),
        ],
        [
            Paragraph("Total Registrations", cell_bold_left),
            Paragraph(f"{report.combined_total_delegates:,}", cell_bold_right),
            Paragraph(_format_php(cf.registration_amount_total), cell_bold_right),
            Paragraph("Pastor's Kids (PK)", cell_left),
            Paragraph(f"{report.total_pk:,}", cell_right),
        ],
    ]
    reg_kpi_table = Table(
        reg_kpi_rows,
        colWidths=[usable_w * 0.27, usable_w * 0.11, usable_w * 0.20, usable_w * 0.30, usable_w * 0.12],
        repeatRows=1,
    )
    reg_kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BRONZE_DARK),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [WHITE, IVORY_TINT]),
                ("BACKGROUND", (0, -1), (-1, -1), SUNBEAM_LIGHT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GOLD),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(reg_kpi_table)
    elements.append(Spacer(1, 3.5 * mm))

    zone_rows = [
        [
            Paragraph("Zone", tbl_hdr_left),
            Paragraph("On-Site", tbl_hdr_right),
            Paragraph("Pre-Reg Appr.", tbl_hdr_right),
            Paragraph("Pre-Reg Pend.", tbl_hdr_right),
            Paragraph("Combined", tbl_hdr_right),
            Paragraph("Pastors", tbl_hdr_right),
            Paragraph("Total Amount", tbl_hdr_right),
        ]
    ]
    for z in report.zones:
        zone_rows.append(
            [
                Paragraph(escape(_sanitize_winansi(z.zone_name)), cell_bold_left),
                Paragraph(f"{z.onsite_count:,}", cell_right),
                Paragraph(f"{z.prereg_approved_count:,}", cell_right),
                Paragraph(f"{z.prereg_pending_count:,}", cell_right),
                Paragraph(f"{z.combined_total:,}", cell_bold_right),
                Paragraph(f"{z.pastors_count:,}", cell_right),
                Paragraph(_format_php(z.total_amount), cell_right),
            ]
        )
    zone_rows.append(
        [
            Paragraph("GRAND TOTAL", cell_bold_left),
            Paragraph(f"{report.onsite_count:,}", cell_bold_right),
            Paragraph(f"{report.prereg_approved_count:,}", cell_bold_right),
            Paragraph(f"{report.prereg_pending_count:,}", cell_bold_right),
            Paragraph(f"{report.combined_total_delegates:,}", cell_bold_right),
            Paragraph(f"{report.total_pastors:,}", cell_bold_right),
            Paragraph(_format_php(cf.registration_amount_total), cell_bold_right),
        ]
    )
    zone_table = Table(
        zone_rows,
        colWidths=[
            usable_w * 0.24,
            usable_w * 0.11,
            usable_w * 0.13,
            usable_w * 0.13,
            usable_w * 0.11,
            usable_w * 0.10,
            usable_w * 0.18,
        ],
        repeatRows=1,
    )
    zone_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), AMBER_MAIN),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [WHITE, IVORY_TINT]),
                ("BACKGROUND", (0, -1), (-1, -1), SUNBEAM_LIGHT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GOLD),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(zone_table)
    elements.append(Spacer(1, 5 * mm))

    # -----------------------------------------------------------------------
    # Section 2: Church Contributions Summary
    # -----------------------------------------------------------------------
    paid_pct = (
        round((report.churches_paid_count / report.total_churches) * 100, 1)
        if report.total_churches
        else 0.0
    )
    ch_block = [
        Paragraph("2. CHURCH CONTRIBUTIONS SUMMARY", section_hdr_style),
        Table(
            [
                [
                    Paragraph("Churches Paid / Total Churches", tbl_hdr_left),
                    Paragraph("Collection Rate", tbl_hdr_right),
                    Paragraph("Total Contributions Collected", tbl_hdr_right),
                ],
                [
                    Paragraph(
                        f"{report.churches_paid_count:,} / {report.total_churches:,} Churches",
                        cell_bold_left,
                    ),
                    Paragraph(f"{paid_pct:.1f}%", cell_bold_right),
                    Paragraph(_format_php(cf.church_contributions_total), cell_bold_right),
                ],
            ],
            colWidths=[usable_w * 0.45, usable_w * 0.22, usable_w * 0.33],
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), BRONZE_DARK),
                    ("BACKGROUND", (0, 1), (-1, 1), IVORY_TINT),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GOLD),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
            ),
        ),
    ]
    elements.append(KeepTogether(ch_block))
    elements.append(Spacer(1, 5 * mm))

    # -----------------------------------------------------------------------
    # Section 3: Cash Flow Summary
    # -----------------------------------------------------------------------
    is_ending_negative = cf.ending_cash_balance < 0
    is_confirmed_negative = cf.confirmed_ending_cash_balance < 0

    neg_bold_right = ParagraphStyle("NegBR", parent=cell_bold_right, textColor=ROSE_DARK)
    pos_bold_right = ParagraphStyle("PosBR", parent=cell_bold_right, textColor=EMERALD_DARK)
    neg_bold_left = ParagraphStyle("NegBL", parent=cell_bold_left, textColor=ROSE_DARK)
    pos_bold_left = ParagraphStyle("PosBL", parent=cell_bold_left, textColor=EMERALD_DARK)

    cf_rows = [
        [
            Paragraph("Cash Flow Component", tbl_hdr_left),
            Paragraph("Amount (PHP)", tbl_hdr_right),
        ],
        [
            Paragraph("On-Site Registration Fees", cell_left),
            Paragraph(_format_php(cf.onsite_amount_total), cell_right),
        ],
        [
            Paragraph("Pre-Registration Fees (Approved)", cell_left),
            Paragraph(_format_php(cf.prereg_approved_amount_total), cell_right),
        ],
        [
            Paragraph("Pre-Registration Fees (Pending)", cell_left),
            Paragraph(_format_php(cf.prereg_pending_amount_total), cell_right),
        ],
        [
            Paragraph("Church Contributions Collected", cell_left),
            Paragraph(_format_php(cf.church_contributions_total), cell_right),
        ],
        [
            Paragraph("Additional Funds (Tithes &amp; Offering, Merchandise, Other)", cell_left),
            Paragraph(_format_php(getattr(cf, "other_funds_total", 0.0)), cell_right),
        ],
        [
            Paragraph("TOTAL CASH IN (Registrations + Churches + Other Funds)", cell_bold_left),
            Paragraph(_format_php(cf.total_cash_in), cell_bold_right),
        ],
        [
            Paragraph("Confirmed Cash In (Excl. Pending Pre-Registrations)", cell_left),
            Paragraph(_format_php(cf.confirmed_cash_in), cell_right),
        ],
        [
            Paragraph(f"Total Gross Expenses Released ({cf.vouchers_count} voucher(s))", cell_left),
            Paragraph(_format_php(cf.total_gross_released), cell_right),
        ],
        [
            Paragraph("Less: Total Change Returned (Sukli)", cell_left),
            Paragraph(_format_php(cf.total_change_returned), cell_right),
        ],
        [
            Paragraph("TOTAL NET EXPENSES (Gross Released - Sukli)", cell_bold_left),
            Paragraph(_format_php(cf.total_net_expenses), cell_bold_right),
        ],
        [
            Paragraph(
                "ENDING CASH BALANCE (Total Cash In - Total Net Expenses)"
                + (" [DEFICIT]" if is_ending_negative else ""),
                neg_bold_left if is_ending_negative else pos_bold_left,
            ),
            Paragraph(
                _format_php(cf.ending_cash_balance),
                neg_bold_right if is_ending_negative else pos_bold_right,
            ),
        ],
        [
            Paragraph(
                "Confirmed Ending Cash Balance (Confirmed Cash In - Total Net Expenses)"
                + (" [DEFICIT]" if is_confirmed_negative else ""),
                neg_bold_left if is_confirmed_negative else cell_bold_left,
            ),
            Paragraph(
                _format_php(cf.confirmed_ending_cash_balance),
                neg_bold_right if is_confirmed_negative else cell_bold_right,
            ),
        ],
    ]
    cf_table = Table(cf_rows, colWidths=[usable_w * 0.68, usable_w * 0.32], repeatRows=1)
    cf_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BRONZE_DARK),
                ("ROWBACKGROUNDS", (0, 1), (-1, -3), [WHITE, IVORY_TINT]),
                ("BACKGROUND", (0, 6), (-1, 6), SUNBEAM_LIGHT),
                ("BACKGROUND", (0, 10), (-1, 10), SUNBEAM_LIGHT),
                ("BACKGROUND", (0, 11), (-1, 11), ROSE_BG if is_ending_negative else EMERALD_BG),
                ("BACKGROUND", (0, 12), (-1, 12), ROSE_BG if is_confirmed_negative else IVORY_TINT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GOLD),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(KeepTogether([Paragraph("3. CASH FLOW SUMMARY", section_hdr_style), cf_table]))
    elements.append(Spacer(1, 5 * mm))

    # -----------------------------------------------------------------------
    # Section 4: Budget Category Utilization (9 Categories)
    # -----------------------------------------------------------------------
    cat_rows = [
        [
            Paragraph("Budget Category", tbl_hdr_left),
            Paragraph("Allocated Budget", tbl_hdr_right),
            Paragraph("Net Spent", tbl_hdr_right),
            Paragraph("Remaining Balance", tbl_hdr_right),
        ]
    ]
    total_alloc = 0.0
    total_spent = 0.0
    for cat in report.categories:
        total_alloc += float(cat.allocated_amount)
        total_spent += float(cat.spent_amount)
        rem_neg = cat.remaining_amount < 0
        cat_rows.append(
            [
                Paragraph(escape(_sanitize_winansi(cat.name)), cell_bold_left),
                Paragraph(_format_php(cat.allocated_amount), cell_right),
                Paragraph(_format_php(cat.spent_amount), cell_right),
                Paragraph(
                    _format_php(cat.remaining_amount),
                    neg_bold_right if rem_neg else cell_right,
                ),
            ]
        )
    total_rem = round(total_alloc - total_spent, 2)
    cat_rows.append(
        [
            Paragraph("TOTAL BUDGET UTILIZATION", cell_bold_left),
            Paragraph(_format_php(total_alloc), cell_bold_right),
            Paragraph(_format_php(total_spent), cell_bold_right),
            Paragraph(
                _format_php(total_rem),
                neg_bold_right if total_rem < 0 else cell_bold_right,
            ),
        ]
    )
    cat_table = Table(
        cat_rows,
        colWidths=[usable_w * 0.37, usable_w * 0.21, usable_w * 0.21, usable_w * 0.21],
        repeatRows=1,
    )
    cat_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), AMBER_MAIN),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [WHITE, IVORY_TINT]),
                ("BACKGROUND", (0, -1), (-1, -1), SUNBEAM_LIGHT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GOLD),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(KeepTogether([Paragraph("4. BUDGET CATEGORY UTILIZATION", section_hdr_style), cat_table]))
    elements.append(Spacer(1, 5 * mm))

    # -----------------------------------------------------------------------
    # Section 5: Expense Vouchers Ledger
    # -----------------------------------------------------------------------
    elements.append(Paragraph("5. EXPENSE VOUCHERS LEDGER", section_hdr_style))

    small_left = ParagraphStyle("SmallL", parent=cell_left, fontSize=6.8, leading=8.5)
    small_bold_left = ParagraphStyle("SmallBL", parent=small_left, fontName="Helvetica-Bold")
    small_center = ParagraphStyle("SmallC", parent=small_left, alignment=TA_CENTER)
    small_right = ParagraphStyle("SmallR", parent=small_left, alignment=TA_RIGHT)
    small_bold_right = ParagraphStyle("SmallBR", parent=small_right, fontName="Helvetica-Bold")
    small_hdr = ParagraphStyle("SmallHdr", parent=tbl_hdr_style, fontSize=6.8, leading=8.5)
    small_hdr_l = ParagraphStyle("SmallHdrL", parent=small_hdr, alignment=TA_LEFT)
    small_hdr_r = ParagraphStyle("SmallHdrR", parent=small_hdr, alignment=TA_RIGHT)

    voucher_rows = [
        [
            Paragraph("Voucher #", small_hdr_l),
            Paragraph("Date", small_hdr),
            Paragraph("Category", small_hdr_l),
            Paragraph("Received By", small_hdr_l),
            Paragraph("Receipts", small_hdr_l),
            Paragraph("Prepared / Approved", small_hdr_l),
            Paragraph("Released", small_hdr_r),
            Paragraph("Sukli", small_hdr_r),
            Paragraph("Net", small_hdr_r),
        ]
    ]

    if not report.vouchers:
        voucher_rows.append(
            [
                Paragraph("No expense vouchers recorded yet.", small_left),
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )
        empty_span_style = [("SPAN", (0, 1), (-1, 1)), ("ALIGN", (0, 1), (-1, 1), "CENTER")]
    else:
        empty_span_style = []
        for v in report.vouchers:
            v_date_str = v.voucher_date.strftime("%Y-%m-%d") if v.voucher_date else ""
            receipts_list = clean_receipt_numbers(v.receipt_numbers)
            receipts_str = ", ".join(receipts_list) if receipts_list else "-"
            signatories_str = f"P: {v.prepared_by}\nA: {v.approved_by}"
            voucher_rows.append(
                [
                    Paragraph(escape(_sanitize_winansi(v.voucher_number)), small_bold_left),
                    Paragraph(v_date_str, small_center),
                    Paragraph(escape(_sanitize_winansi(v.expense_type)), small_left),
                    Paragraph(escape(_sanitize_winansi(v.received_by)), small_left),
                    Paragraph(escape(_sanitize_winansi(receipts_str)), small_left),
                    Paragraph(
                        escape(_sanitize_winansi(signatories_str)).replace("\n", "<br/>"),
                        small_left,
                    ),
                    Paragraph(_format_php(v.amount), small_right),
                    Paragraph(_format_php(v.change_returned), small_right),
                    Paragraph(_format_php(v.net_amount), small_bold_right),
                ]
            )

    voucher_rows.append(
        [
            Paragraph(f"TOTAL ({len(report.vouchers)} Vouchers)", small_bold_left),
            "",
            "",
            "",
            "",
            "",
            Paragraph(_format_php(cf.total_gross_released), small_bold_right),
            Paragraph(_format_php(cf.total_change_returned), small_bold_right),
            Paragraph(_format_php(cf.total_net_expenses), small_bold_right),
        ]
    )

    v_table = Table(
        voucher_rows,
        colWidths=[
            usable_w * 0.115,  # Voucher #
            usable_w * 0.085,  # Date
            usable_w * 0.110,  # Category
            usable_w * 0.135,  # Received By
            usable_w * 0.115,  # Receipts
            usable_w * 0.155,  # Prepared / Approved
            usable_w * 0.095,  # Released
            usable_w * 0.090,  # Sukli
            usable_w * 0.100,  # Net
        ],
        repeatRows=1,
    )
    v_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), BRONZE_DARK),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [WHITE, IVORY_TINT]),
                ("BACKGROUND", (0, -1), (-1, -1), SUNBEAM_LIGHT),
                ("SPAN", (0, -1), (5, -1)),
                ("GRID", (0, 0), (-1, -1), 0.45, BORDER_GOLD),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 3.5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3.5),
                *empty_span_style,
            ]
        )
    )
    elements.append(v_table)

    doc.build(
        elements,
        canvasmaker=lambda *args, **kwargs: _NumberedReportCanvas(
            *args, event_title=resolved_event, **kwargs
        ),
    )
    return buf.getvalue()
