"""ReportLab PDF generator for Single (A7) and Bulk (A4 2x2) SIDLAK 2026 Delegate ID Cards."""

from io import BytesIO
import math
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from app.models import Delegate

# Standard A7 portrait card size: 74mm x 105mm
CARD_W = 74 * mm
CARD_H = 105 * mm

# Official SIDLAK 2026 banner asset (1024x379 -> 74mm x 27.4mm exact natural ratio)
BANNER_PATH = Path(__file__).resolve().parent.parent / "assets" / "sidlak-2026-banner.jpg"

# Minimalist SIDLAK 2026 palette
BRONZE_DARK = colors.HexColor("#5C3208")
AMBER_MAIN = colors.HexColor("#B5670D")
GOLD_MID = colors.HexColor("#E0961A")
GOLD_ACCENT = colors.HexColor("#F5C542")
SUNBEAM_LIGHT = colors.HexColor("#FEF3C7")
ESPRESSO_900 = colors.HexColor("#2D1B0A")
STONE_600 = colors.HexColor("#57483A")
STONE_400 = colors.HexColor("#786B5E")
BORDER_GOLD = colors.HexColor("#E5C78B")
WHITE = colors.white


def _wrap_text(text: str, font_name: str, font_size: float, max_width: float, max_lines: int = 2) -> list[str]:
    """Wrap text cleanly to fit within max_width without overflowing."""
    cleaned = " ".join((text or "").split())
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
                trimmed = word
                while len(trimmed) > 1 and stringWidth(trimmed + "...", font_name, font_size) > max_width:
                    trimmed = trimmed[:-1]
                lines.append(trimmed + "...")
                current = ""
            if len(lines) == max_lines:
                break

    if current and len(lines) < max_lines:
        lines.append(current)
    elif current and len(lines) == max_lines:
        last = lines[-1]
        while len(last) > 1 and stringWidth(last + "...", font_name, font_size) > max_width:
            last = last[:-1]
        lines[-1] = last.rstrip() + "..."

    return lines


def _fit_font_size(text: str, font_name: str, start_size: float, min_size: float, max_width: float) -> float:
    """Scale down a single-line string's font size until it fits within max_width."""
    size = start_size
    while size > min_size and stringWidth(text, font_name, size) > max_width:
        size -= 0.5
    return size


def _draw_id_card(c: canvas.Canvas, delegate: Delegate, origin_x: float = 0.0, origin_y: float = 0.0) -> None:
    """Render one clean, bold A7 SIDLAK 2026 Delegate ID card (large name, tight balanced spacing, no ID number)."""
    c.saveState()
    c.translate(origin_x, origin_y)

    # Outer white card & warm gold border
    c.setFillColor(WHITE)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.75)
    c.rect(0, 0, CARD_W, CARD_H, stroke=1, fill=1)

    # 1. Top Banner (27.5mm tall — matches 1024x379 exact ratio across 74mm width!)
    header_h = 27.5 * mm
    header_y = CARD_H - header_h

    if BANNER_PATH.exists():
        c.drawImage(
            str(BANNER_PATH),
            0,
            header_y,
            width=CARD_W,
            height=header_h,
            preserveAspectRatio=False,
            mask="auto",
        )
    else:
        c.setFillColor(BRONZE_DARK)
        c.rect(0, header_y, CARD_W, header_h, stroke=0, fill=1)
        c.setFillColor(WHITE)
        c.setFont("Times-Bold", 17.0)
        c.drawCentredString(CARD_W / 2, CARD_H - 15.0 * mm, "SIDLAK 2026")
        c.setFillColor(SUNBEAM_LIGHT)
        c.setFont("Helvetica-Oblique", 6.5)
        c.drawCentredString(CARD_W / 2, header_y + 3.0 * mm, "Radiating Christ's Light in Every Season")

    # Subtle lanyard slot guide at top center
    c.setFillColor(WHITE)
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.4)
    c.roundRect(CARD_W / 2 - 5 * mm, CARD_H - 4.4 * mm, 10 * mm, 1.9 * mm, 0.95 * mm, stroke=1, fill=1)

    # Thin radiant gold hairline below banner
    hairline_h = 1.3 * mm
    body_top = header_y - hairline_h
    c.setFillColor(GOLD_MID)
    c.rect(0, body_top, CARD_W, hairline_h, stroke=0, fill=1)

    # 2. Bottom Footer Bar (6.5mm)
    footer_h = 6.5 * mm
    c.setFillColor(BRONZE_DARK)
    c.rect(0, 0, CARD_W, footer_h, stroke=0, fill=1)
    c.setFillColor(SUNBEAM_LIGHT)
    c.setFont("Helvetica-Bold", 6.0)
    c.drawCentredString(CARD_W / 2, 2.3 * mm, "NEMD YOUTH CONVENTION 2026")

    # 3. Pre-measure Organization Block (bottom section) so there is ZERO dead space
    content_margin = 5.5 * mm
    max_text_w = CARD_W - (2 * content_margin)

    church_name = delegate.church.church_name if delegate.church else "N/A"
    circuit_name = delegate.circuit.circuit_name if delegate.circuit else ""
    zone_name = delegate.zone.zone_name if delegate.zone else ""

    church_font_size = 11.0
    church_lines = _wrap_text(church_name, "Helvetica-Bold", church_font_size, max_text_w, max_lines=2)
    church_line_h = 4.6 * mm

    zone_font_size = 8.8
    circuit_font_size = 8.2
    circuit_lines = (
        _wrap_text(circuit_name, "Helvetica", circuit_font_size, max_text_w, max_lines=2)
        if circuit_name
        else []
    )
    circuit_line_h = 3.6 * mm

    # Compute exact height of bottom org block
    org_block_h = len(church_lines) * church_line_h
    if zone_name:
        org_block_h += 4.3 * mm
    if circuit_lines:
        org_block_h += 1.2 * mm + len(circuit_lines) * circuit_line_h

    org_pad_bottom = 4.0 * mm
    org_pad_top = 4.5 * mm
    divider_y = footer_h + org_pad_bottom + org_block_h + org_pad_top

    # Draw subtle gold divider hairline
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.6)
    c.line(8 * mm, divider_y, CARD_W - 8 * mm, divider_y)

    # Draw Organization Block cleanly centered inside [footer_h .. divider_y]
    org_top_y = footer_h + org_pad_bottom + org_block_h
    cur_y = org_top_y - 3.2 * mm

    c.setFillColor(ESPRESSO_900)
    c.setFont("Helvetica-Bold", church_font_size)
    for line in church_lines:
        c.drawCentredString(CARD_W / 2, cur_y, line)
        cur_y -= church_line_h

    if zone_name:
        cur_y -= 0.4 * mm
        c.setFillColor(AMBER_MAIN)
        c.setFont("Helvetica-Bold", zone_font_size)
        c.drawCentredString(CARD_W / 2, cur_y, zone_name.upper())
        cur_y -= 3.9 * mm

    if circuit_lines:
        c.setFillColor(STONE_400)
        c.setFont("Helvetica", circuit_font_size)
        for line in circuit_lines:
            c.drawCentredString(CARD_W / 2, cur_y, line)
            cur_y -= circuit_line_h

    # 4. Hero Name + Role Block — BIG, BOLD, vertically centered in [divider_y .. body_top]
    nickname = (delegate.nickname or "").strip()
    full_name = delegate.full_name
    role_text = (delegate.role or "delegate").strip().upper()
    if delegate.is_pk:
        role_text = f"{role_text}  •  PK"

    role_font_size = 10.2
    role_h = 4.2 * mm

    if nickname:
        nick_size = _fit_font_size(nickname, "Helvetica-Bold", 36.0, 20.0, max_text_w)
        nick_h = nick_size * 0.3527 * 0.78  # visual cap height in points->mm (already in pt via * mm below? Careful!)
        # Convert pt to ReportLab points (1 pt = 1 unit; 1 mm = 2.8346 pt)
        nick_cap_pt = nick_size * 0.74
        full_font_size = 13.0
        full_lines = _wrap_text(full_name, "Helvetica-Bold", full_font_size, max_text_w, max_lines=2)
        full_line_h = 5.4 * mm
        gap_nick_to_full = 4.8 * mm
        gap_full_to_role = 5.6 * mm

        total_hero_h = (
            nick_cap_pt
            + gap_nick_to_full
            + (len(full_lines) * full_line_h)
            + gap_full_to_role
            + role_h
        )
        zone_center_y = (body_top + divider_y) / 2
        hero_top_y = zone_center_y + (total_hero_h / 2)

        # Draw Nickname
        nick_baseline = hero_top_y - nick_cap_pt
        c.setFillColor(ESPRESSO_900)
        c.setFont("Helvetica-Bold", nick_size)
        c.drawCentredString(CARD_W / 2, nick_baseline, nickname)

        # Draw Full Name
        y = nick_baseline - gap_nick_to_full - (full_font_size * 0.7)
        c.setFillColor(STONE_600)
        c.setFont("Helvetica-Bold", full_font_size)
        for line in full_lines:
            c.drawCentredString(CARD_W / 2, y, line)
            y -= full_line_h

        # Draw Role
        role_y = y + full_line_h - gap_full_to_role - (role_font_size * 0.7)
        c.setFillColor(AMBER_MAIN)
        c.setFont("Helvetica-Bold", role_font_size)
        c.drawCentredString(CARD_W / 2, role_y, role_text)
    else:
        full_font_size = _fit_font_size(full_name, "Helvetica-Bold", 23.0, 15.0, max_text_w)
        full_lines = _wrap_text(full_name, "Helvetica-Bold", full_font_size, max_text_w, max_lines=2)
        full_line_h = (full_font_size * 1.18)
        gap_full_to_role = 6.0 * mm

        total_hero_h = (len(full_lines) * full_line_h) + gap_full_to_role + role_h
        zone_center_y = (body_top + divider_y) / 2
        hero_top_y = zone_center_y + (total_hero_h / 2)

        y = hero_top_y - (full_font_size * 0.74)
        c.setFillColor(ESPRESSO_900)
        c.setFont("Helvetica-Bold", full_font_size)
        for line in full_lines:
            c.drawCentredString(CARD_W / 2, y, line)
            y -= full_line_h

        role_y = y + full_line_h - gap_full_to_role - (role_font_size * 0.7)
        c.setFillColor(AMBER_MAIN)
        c.setFont("Helvetica-Bold", role_font_size)
        c.drawCentredString(CARD_W / 2, role_y, role_text)

    c.restoreState()


def _draw_cut_marks(c: canvas.Canvas, x: float, y: float, w: float, h: float) -> None:
    """Draw subtle dashed cut guides around a card on a bulk A4 print sheet."""
    c.saveState()
    c.setStrokeColor(BORDER_GOLD)
    c.setLineWidth(0.5)
    c.setDash(2, 2)
    c.rect(x, y, w, h, stroke=1, fill=0)

    c.setDash()
    c.setStrokeColor(STONE_600)
    c.setLineWidth(0.45)
    tick = 3 * mm
    gap = 1.5 * mm

    # Bottom-left
    c.line(x - gap - tick, y, x - gap, y)
    c.line(x, y - gap - tick, x, y - gap)
    # Bottom-right
    c.line(x + w + gap, y, x + w + gap + tick, y)
    c.line(x + w, y - gap - tick, x + w, y - gap)
    # Top-left
    c.line(x - gap - tick, y + h, x - gap, y + h)
    c.line(x, y + h + gap, x, y + h + gap + tick)
    # Top-right
    c.line(x + w + gap, y + h, x + w + gap + tick, y + h)
    c.line(x + w, y + h + gap, x + w, y + h + gap + tick)
    c.restoreState()


def generate_single_id_card_pdf(delegate: Delegate) -> bytes:
    """Generate a single A7 portrait PDF ID card for one delegate."""
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(CARD_W, CARD_H))
    c.setTitle(f"SIDLAK 2026 ID Card - {delegate.full_name}")
    _draw_id_card(c, delegate, origin_x=0, origin_y=0)
    c.showPage()
    c.save()
    return buf.getvalue()


def generate_bulk_id_cards_pdf(delegates: list[Delegate]) -> bytes:
    """Generate a print-ready A4 portrait PDF with 4 A7 cards (2x2 grid) per page and cut lines."""
    buf = BytesIO()
    page_w, page_h = A4
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle("SIDLAK 2026 Delegate ID Cards")

    cols = 2
    rows = 2
    per_page = cols * rows
    gap_x = 12 * mm
    gap_y = 14 * mm

    grid_w = cols * CARD_W + (cols - 1) * gap_x
    grid_h = rows * CARD_H + (rows - 1) * gap_y
    margin_x = (page_w - grid_w) / 2
    margin_y = (page_h - grid_h) / 2

    total_pages = max(1, math.ceil(len(delegates) / per_page))

    for page_idx in range(total_pages):
        chunk = delegates[page_idx * per_page : (page_idx + 1) * per_page]

        c.setFillColor(STONE_600)
        c.setFont("Helvetica", 8)
        c.drawCentredString(
            page_w / 2,
            page_h - 12 * mm,
            f"NEMD • SIDLAK 2026 — Delegate ID Cards (Page {page_idx + 1} of {total_pages})",
        )
        c.setFont("Helvetica", 7.5)
        c.drawCentredString(
            page_w / 2,
            10 * mm,
            "Cut along dashed lines (A7 Standard: 74mm × 105mm)",
        )

        for idx, delegate in enumerate(chunk):
            col = idx % cols
            row = idx // cols
            x = margin_x + col * (CARD_W + gap_x)
            y = margin_y + (rows - 1 - row) * (CARD_H + gap_y)

            _draw_id_card(c, delegate, origin_x=x, origin_y=y)
            _draw_cut_marks(c, x, y, CARD_W, CARD_H)

        c.showPage()

    c.save()
    return buf.getvalue()
