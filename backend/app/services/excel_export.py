"""Styled Excel (.xlsx) exporter combining Delegates and Pre-Registrations."""

from collections import Counter
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.models import Delegate, PreRegistration, compute_age_category


def build_delegates_workbook(
    delegates: list[Delegate],
    pre_registrations: list[PreRegistration],
) -> bytes:
    """Build a styled Excel workbook combining on-site delegates and pre-registrations."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Delegates Export"

    # Palette & Styles
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    sub_header_fill = PatternFill(start_color="1D4ED8", end_color="1D4ED8", fill_type="solid")
    stripe_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    summary_fill = PatternFill(start_color="FEF08A", end_color="FEF08A", fill_type="solid")

    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    body_font = Font(name="Calibri", size=10, color="0F172A")
    summary_label_font = Font(name="Calibri", size=10, bold=True, color="1E293B")
    summary_value_font = Font(name="Calibri", size=11, bold=True, color="0F172A")

    thin_grey = Side(border_style="thin", color="CBD5E1")
    medium_blue = Side(border_style="medium", color="1E3A8A")
    summary_border_side = Side(border_style="thin", color="CA8A04")

    data_border = Border(left=thin_grey, right=thin_grey, top=thin_grey, bottom=thin_grey)
    header_border = Border(left=thin_grey, right=thin_grey, top=medium_blue, bottom=medium_blue)
    summary_border = Border(
        left=summary_border_side,
        right=summary_border_side,
        top=summary_border_side,
        bottom=summary_border_side,
    )

    center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)
    right_align = Alignment(horizontal="right", vertical="center")

    headers = [
        "ID",
        "Registration Type",
        "Last Name",
        "First Name",
        "Middle Name",
        "Suffix",
        "Nickname",
        "Age",
        "Age Category",
        "Role",
        "PK",
        "Concerns",
        "Zone",
        "Circuit",
        "Church",
        "Status",
        "Contact Number",
        "Amount Paid",
        "Reference Number",
        "Registered At",
    ]

    ws.append(headers)
    ws.row_dimensions[1].height = 28
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center_align
        cell.border = header_border

    combined_records: list[dict] = []

    for d in delegates:
        combined_records.append(
            {
                "id_label": f"{d.id:04d}",
                "source": "On-Site",
                "last_name": d.last_name,
                "first_name": d.first_name,
                "middle_name": d.middle_name or "",
                "suffix": d.suffix or "",
                "nickname": d.nickname or "",
                "age": d.age,
                "age_category": compute_age_category(d.age),
                "role": d.role,
                "is_pk": bool(d.is_pk),
                "concerns": d.concerns or "NA",
                "zone_name": d.zone.zone_name if d.zone else "",
                "circuit_name": d.circuit.circuit_name if d.circuit else "",
                "church_name": d.church.church_name if d.church else "",
                "status": "Confirmed",
                "contact_number": "",
                "amount_paid": None,
                "reference_number": "",
                "created_at": d.created_at.strftime("%Y-%m-%d %H:%M") if d.created_at else "",
            }
        )

    for p in pre_registrations:
        combined_records.append(
            {
                "id_label": f"PRE-{p.id:04d}",
                "source": "Pre-Registration",
                "last_name": p.last_name,
                "first_name": p.first_name,
                "middle_name": p.middle_name or "",
                "suffix": p.suffix or "",
                "nickname": p.nickname or "",
                "age": p.age,
                "age_category": compute_age_category(p.age),
                "role": p.role,
                "is_pk": bool(p.is_pk),
                "concerns": p.concerns or "NA",
                "zone_name": p.zone.zone_name if p.zone else "",
                "circuit_name": p.circuit.circuit_name if p.circuit else "",
                "church_name": p.church.church_name if p.church else "",
                "status": (p.status or "pending").title(),
                "contact_number": p.contact_number or "",
                "amount_paid": p.amount_paid,
                "reference_number": p.reference_number or "",
                "created_at": p.created_at.strftime("%Y-%m-%d %H:%M") if p.created_at else "",
            }
        )

    centered_cols = {1, 2, 6, 8, 9, 10, 11, 16, 17, 20}
    currency_col = 18

    for idx, rec in enumerate(combined_records, start=2):
        row_values = [
            rec["id_label"],
            rec["source"],
            rec["last_name"],
            rec["first_name"],
            rec["middle_name"],
            rec["suffix"],
            rec["nickname"],
            rec["age"],
            rec["age_category"],
            rec["role"].title(),
            "YES" if rec["is_pk"] else "NO",
            rec["concerns"],
            rec["zone_name"],
            rec["circuit_name"],
            rec["church_name"],
            rec["status"],
            rec["contact_number"],
            rec["amount_paid"],
            rec["reference_number"],
            rec["created_at"],
        ]
        ws.append(row_values)
        ws.row_dimensions[idx].height = 20
        row_fill = stripe_fill if idx % 2 == 1 else white_fill

        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=idx, column=col_idx)
            cell.font = body_font
            cell.fill = row_fill
            cell.border = data_border
            if col_idx == currency_col:
                cell.alignment = right_align
                if cell.value is not None:
                    cell.number_format = "#,##0.00"
            elif col_idx in centered_cols:
                cell.alignment = center_align
            else:
                cell.alignment = left_align

    # Summary statistics calculation across combined dataset
    total_onsite = len(delegates)
    total_prereg = len(pre_registrations)
    total_delegates_role = sum(1 for r in combined_records if r["role"].lower() == "delegate")
    total_pastors = sum(1 for r in combined_records if r["role"].lower() == "pastor")
    total_working_committee = sum(
        1 for r in combined_records if r["role"].lower() == "working committee"
    )
    total_pk_yes = sum(1 for r in combined_records if r["is_pk"])
    total_age_20_up = sum(1 for r in combined_records if r["age"] >= 20)
    total_age_15_19 = sum(1 for r in combined_records if 15 <= r["age"] <= 19)
    total_age_14_below = sum(1 for r in combined_records if r["age"] <= 14)

    church_counts = Counter(r["church_name"] for r in combined_records if r["church_name"])
    if church_counts:
        top_church_name, top_church_count = church_counts.most_common(1)[0]
        highest_church_display = f"{top_church_name} ({top_church_count})"
    else:
        highest_church_display = "N/A"

    summary_start_row = len(combined_records) + 3

    ws.merge_cells(
        start_row=summary_start_row,
        start_column=1,
        end_row=summary_start_row,
        end_column=4,
    )
    title_cell = ws.cell(row=summary_start_row, column=1, value="REGISTRATION SUMMARY")
    title_cell.fill = sub_header_fill
    title_cell.font = header_font
    title_cell.alignment = center_align
    ws.row_dimensions[summary_start_row].height = 24
    for col_idx in range(1, 5):
        ws.cell(row=summary_start_row, column=col_idx).border = header_border
        ws.cell(row=summary_start_row, column=col_idx).fill = sub_header_fill

    summary_rows = [
        ("TOTAL ON-SITE REGISTRATIONS", total_onsite),
        ("TOTAL PRE-REGISTRATIONS", total_prereg),
        ("TOTAL DELEGATES", total_delegates_role),
        ("TOTAL PASTORS", total_pastors),
        ("TOTAL WORKING COMMITTEE", total_working_committee),
        ("TOTAL PK (YES)", total_pk_yes),
        ("TOTAL AGE 20 AND UP", total_age_20_up),
        ("TOTAL AGE 15 - 19", total_age_15_19),
        ("TOTAL AGE 14 AND BELOW", total_age_14_below),
        ("HIGHEST CHURCH DELEGATES", highest_church_display),
    ]

    for offset, (label, value) in enumerate(summary_rows, start=1):
        row_num = summary_start_row + offset
        ws.row_dimensions[row_num].height = 22
        ws.merge_cells(start_row=row_num, start_column=1, end_row=row_num, end_column=3)

        label_cell = ws.cell(row=row_num, column=1, value=label)
        value_cell = ws.cell(row=row_num, column=4, value=value)

        label_cell.font = summary_label_font
        label_cell.alignment = left_align
        value_cell.font = summary_value_font
        value_cell.alignment = center_align if isinstance(value, int) else left_align

        for col_idx in range(1, 5):
            c = ws.cell(row=row_num, column=col_idx)
            c.fill = summary_fill
            c.border = summary_border

    # Freeze top header row and enable autofilter on data table
    ws.freeze_panes = "A2"
    if combined_records:
        last_data_row = len(combined_records) + 1
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{last_data_row}"

    # Auto-size columns cleanly with sensible min/max bounds
    for col_idx in range(1, len(headers) + 1):
        col_letter = get_column_letter(col_idx)
        max_len = len(str(headers[col_idx - 1]))
        for row_idx in range(2, len(combined_records) + 2):
            val = ws.cell(row=row_idx, column=col_idx).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
        if col_idx == 4:
            max_len = max(max_len, len(str(highest_church_display)))
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 42)

    output = BytesIO()
    wb.save(output)
    return output.getvalue()
