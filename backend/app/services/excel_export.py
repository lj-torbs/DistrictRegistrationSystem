"""Styled Excel (.xlsx) exporter combining Delegates, Zone Summary, Financials, and Church Contributions."""

from collections import Counter, defaultdict
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.categories import CATEGORY_RULES
from app.models import Church, Delegate, EventSettings, PreRegistration, Zone, compute_age_category


def build_delegates_workbook(
    delegates: list[Delegate],
    pre_registrations: list[PreRegistration],
    churches: list[Church] | None = None,
    zones: list[Zone] | None = None,
    event_settings: EventSettings | None = None,
) -> bytes:
    """Build a multi-sheet styled Excel workbook with zero double-counting."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Delegates Export"

    pre_reg_fee = float(event_settings.pre_reg_fee) if event_settings else 720.0
    onsite_fee = float(event_settings.onsite_fee) if event_settings else 750.0

    # SIDLAK warm bronze/gold palette
    header_fill = PatternFill(start_color="78350F", end_color="78350F", fill_type="solid")
    sub_header_fill = PatternFill(start_color="B45309", end_color="B45309", fill_type="solid")
    stripe_fill = PatternFill(start_color="FFFBEB", end_color="FFFBEB", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    summary_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    paid_fill = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    unpaid_fill = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")

    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    body_font = Font(name="Calibri", size=10, color="1C1917")
    bold_body_font = Font(name="Calibri", size=10, bold=True, color="1C1917")
    summary_label_font = Font(name="Calibri", size=10, bold=True, color="451A03")
    summary_value_font = Font(name="Calibri", size=11, bold=True, color="1C1917")
    paid_font = Font(name="Calibri", size=10, bold=True, color="166534")
    unpaid_font = Font(name="Calibri", size=10, bold=True, color="991B1B")

    thin_grey = Side(border_style="thin", color="D6D3D1")
    medium_bronze = Side(border_style="medium", color="78350F")
    summary_border_side = Side(border_style="thin", color="D97706")

    data_border = Border(left=thin_grey, right=thin_grey, top=thin_grey, bottom=thin_grey)
    header_border = Border(left=thin_grey, right=thin_grey, top=medium_bronze, bottom=medium_bronze)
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
        "Amount Paid (PHP)",
        "Reference Number",
        "Registered At",
        "Fee Note",
        "Category",
        "Food Included",
    ]

    ws.append(headers)
    ws.row_dimensions[1].height = 28
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center_align
        cell.border = header_border

    # Track per-zone and financial aggregates with zero double-counting
    combined_records: list[dict] = []
    onsite_count = 0
    prereg_approved_count = 0
    prereg_pending_count = 0
    onsite_amount = 0.0
    prereg_approved_amount = 0.0
    prereg_pending_amount = 0.0

    zone_onsite: dict[str, int] = defaultdict(int)
    zone_prereg_approved: dict[str, int] = defaultdict(int)
    zone_prereg_pending: dict[str, int] = defaultdict(int)
    zone_pastors: dict[str, int] = defaultdict(int)
    zone_amount: dict[str, float] = defaultdict(float)

    for d in delegates:
        is_prereg = (d.registration_type or "onsite").strip().lower() == "pre_registration"
        eff_amount = (
            float(d.amount_paid)
            if d.amount_paid is not None
            else (pre_reg_fee if is_prereg else onsite_fee)
        )
        z_name = d.zone.zone_name if d.zone else ""
        if is_prereg:
            prereg_approved_count += 1
            prereg_approved_amount += eff_amount
            zone_prereg_approved[z_name] += 1
        else:
            onsite_count += 1
            onsite_amount += eff_amount
            zone_onsite[z_name] += 1

        if (d.role or "").strip().lower() == "pastor":
            zone_pastors[z_name] += 1
        zone_amount[z_name] += eff_amount

        combined_records.append(
            {
                "id_label": f"{d.id:04d}",
                "source": "Pre-Registration (Approved)" if is_prereg else "On-Site",
                "last_name": d.last_name,
                "first_name": d.first_name,
                "middle_name": d.middle_name or "",
                "suffix": d.suffix or "",
                "nickname": d.nickname or "",
                "age": d.age,
                "age_category": compute_age_category(d.age),
                "role": d.role,
                "is_pk": bool(d.is_pk),
                "category": d.category,
                "concerns": d.concerns or "NA",
                "zone_name": z_name,
                "circuit_name": d.circuit.circuit_name if d.circuit else "",
                "church_name": d.church.church_name if d.church else "",
                "status": "Confirmed",
                "contact_number": "",
                "amount_paid": eff_amount,
                "reference_number": "",
                "created_at": d.created_at.strftime("%Y-%m-%d %H:%M") if d.created_at else "",
                "fee_note": d.fee_note or "",
                "include_food": bool(getattr(d, "include_food", True)),
                "counts_toward_total": True,
            }
        )

    # Only append non-approved pre-registrations so approved ones are not double-counted
    for p in pre_registrations:
        p_status = (p.status or "pending").strip().lower()
        if p_status == "approved":
            continue
        is_pending = p_status == "pending"
        eff_amount = float(p.amount_paid) if p.amount_paid is not None else pre_reg_fee
        z_name = p.zone.zone_name if p.zone else ""

        if is_pending:
            prereg_pending_count += 1
            prereg_pending_amount += eff_amount
            zone_prereg_pending[z_name] += 1
            zone_amount[z_name] += eff_amount
            if (p.role or "").strip().lower() == "pastor":
                zone_pastors[z_name] += 1

        combined_records.append(
            {
                "id_label": f"PRE-{p.id:04d}",
                "source": "Pre-Registration (Pending)" if is_pending else "Pre-Registration (Rejected)",
                "last_name": p.last_name,
                "first_name": p.first_name,
                "middle_name": p.middle_name or "",
                "suffix": p.suffix or "",
                "nickname": p.nickname or "",
                "age": p.age,
                "age_category": compute_age_category(p.age),
                "role": p.role,
                "is_pk": bool(p.is_pk),
                "category": p.category,
                "concerns": p.concerns or "NA",
                "zone_name": z_name,
                "circuit_name": p.circuit.circuit_name if p.circuit else "",
                "church_name": p.church.church_name if p.church else "",
                "status": p_status.title(),
                "contact_number": p.contact_number or "",
                "amount_paid": eff_amount if is_pending else p.amount_paid,
                "reference_number": p.reference_number or "",
                "created_at": p.created_at.strftime("%Y-%m-%d %H:%M") if p.created_at else "",
                "fee_note": "",
                "include_food": True,
                "counts_toward_total": is_pending,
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
            rec["fee_note"],
            CATEGORY_RULES[rec["category"]].label if rec["category"] in CATEGORY_RULES else "",
            "YES" if rec.get("include_food", True) else "NO",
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

    # Summary statistics across active (non-rejected) records
    active_records = [r for r in combined_records if r["counts_toward_total"]]
    total_combined = len(active_records)
    total_pastors = sum(1 for r in active_records if r["role"].lower() == "pastor")
    total_working_committee = sum(
        1 for r in active_records if r["role"].lower() == "working committee"
    )
    total_pk_yes = sum(1 for r in active_records if r["is_pk"])
    total_age_20_up = sum(1 for r in active_records if r["age"] is not None and r["age"] >= 20)
    total_age_15_19 = sum(1 for r in active_records if r["age"] is not None and 15 <= r["age"] <= 19)
    total_age_14_below = sum(1 for r in active_records if r["age"] is not None and r["age"] <= 14)

    church_counts = Counter(r["church_name"] for r in active_records if r["church_name"])
    if church_counts:
        top_church_name, top_church_count = church_counts.most_common(1)[0]
        highest_church_display = f"{top_church_name} ({top_church_count})"
    else:
        highest_church_display = "N/A"

    churches_list = churches or []
    churches_paid_count = sum(1 for ch in churches_list if bool(ch.contribution_paid))
    church_contributions_total = round(
        sum(
            float(ch.contribution_amount)
            for ch in churches_list
            if bool(ch.contribution_paid) and ch.contribution_amount is not None
        ),
        2,
    )
    total_reg_amount = round(onsite_amount + prereg_approved_amount + prereg_pending_amount, 2)
    grand_total_amount = round(total_reg_amount + church_contributions_total, 2)

    summary_start_row = len(combined_records) + 3
    ws.merge_cells(
        start_row=summary_start_row,
        start_column=1,
        end_row=summary_start_row,
        end_column=4,
    )
    title_cell = ws.cell(row=summary_start_row, column=1, value="REGISTRATION & FINANCIAL SUMMARY")
    title_cell.fill = sub_header_fill
    title_cell.font = header_font
    title_cell.alignment = center_align
    ws.row_dimensions[summary_start_row].height = 24
    for col_idx in range(1, 5):
        ws.cell(row=summary_start_row, column=col_idx).border = header_border
        ws.cell(row=summary_start_row, column=col_idx).fill = sub_header_fill

    summary_rows: list[tuple[str, int | float | str, bool]] = [
        ("ON-SITE REGISTRATIONS", onsite_count, False),
        ("PRE-REGISTRATIONS (APPROVED)", prereg_approved_count, False),
        ("PRE-REGISTRATIONS (PENDING)", prereg_pending_count, False),
        ("COMBINED TOTAL DELEGATES (INCL. PRE-REG)", total_combined, False),
        ("TOTAL PASTORS JOINED", total_pastors, False),
        ("TOTAL WORKING COMMITTEE", total_working_committee, False),
        ("TOTAL PK (YES)", total_pk_yes, False),
        ("TOTAL AGE 20 AND UP", total_age_20_up, False),
        ("TOTAL AGE 15 - 19", total_age_15_19, False),
        ("TOTAL AGE 14 AND BELOW", total_age_14_below, False),
        ("HIGHEST CHURCH DELEGATES", highest_church_display, False),
        (f"ON-SITE REGISTRATION AMOUNT (PHP {onsite_fee:,.0f}/head)", round(onsite_amount, 2), True),
        (
            f"PRE-REG APPROVED AMOUNT (PHP {pre_reg_fee:,.0f}/head)",
            round(prereg_approved_amount, 2),
            True,
        ),
        (
            f"PRE-REG PENDING AMOUNT (PHP {pre_reg_fee:,.0f}/head)",
            round(prereg_pending_amount, 2),
            True,
        ),
        ("TOTAL REGISTRATION AMOUNT (PHP)", total_reg_amount, True),
        (
            f"CHURCH CONTRIBUTIONS PAID ({churches_paid_count}/{len(churches_list)} Churches)",
            church_contributions_total,
            True,
        ),
        ("GRAND TOTAL COLLECTED / EXPECTED (PHP)", grand_total_amount, True),
    ]

    for offset, (label, value, is_currency) in enumerate(summary_rows, start=1):
        row_num = summary_start_row + offset
        ws.row_dimensions[row_num].height = 22
        ws.merge_cells(start_row=row_num, start_column=1, end_row=row_num, end_column=3)

        label_cell = ws.cell(row=row_num, column=1, value=label)
        value_cell = ws.cell(row=row_num, column=4, value=value)

        label_cell.font = summary_label_font
        label_cell.alignment = left_align
        value_cell.font = summary_value_font
        if is_currency:
            value_cell.alignment = right_align
            value_cell.number_format = "#,##0.00"
        else:
            value_cell.alignment = center_align if isinstance(value, int) else left_align

        for col_idx in range(1, 5):
            c = ws.cell(row=row_num, column=col_idx)
            c.fill = summary_fill
            c.border = summary_border

    ws.freeze_panes = "A2"
    if combined_records:
        last_data_row = len(combined_records) + 1
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{last_data_row}"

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

    # -----------------------------------------------------------------------
    # Sheet 2: Zone Summary (Including Pre-Registered Delegates, Pastors & Amounts)
    # -----------------------------------------------------------------------
    ws_zone = wb.create_sheet(title="Zone Summary")
    zone_headers = [
        "Zone",
        "On-Site",
        "Pre-Reg (Approved)",
        "Pre-Reg (Pending)",
        "Combined Total",
        "Pastors Joined",
        "Total Amount (PHP)",
    ]
    ws_zone.append(zone_headers)
    ws_zone.row_dimensions[1].height = 28
    for col_idx in range(1, len(zone_headers) + 1):
        cell = ws_zone.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center_align
        cell.border = header_border

    ordered_zone_names = [z.zone_name for z in zones] if zones else sorted(
        set(zone_onsite.keys()) | set(zone_prereg_approved.keys()) | set(zone_prereg_pending.keys())
    )

    for row_idx, z_name in enumerate(ordered_zone_names, start=2):
        z_on = zone_onsite.get(z_name, 0)
        z_pa = zone_prereg_approved.get(z_name, 0)
        z_pp = zone_prereg_pending.get(z_name, 0)
        z_tot = z_on + z_pa + z_pp
        z_pas = zone_pastors.get(z_name, 0)
        z_amt = round(zone_amount.get(z_name, 0.0), 2)

        ws_zone.append([z_name, z_on, z_pa, z_pp, z_tot, z_pas, z_amt])
        ws_zone.row_dimensions[row_idx].height = 22
        row_fill = stripe_fill if row_idx % 2 == 1 else white_fill
        for col_idx in range(1, len(zone_headers) + 1):
            c = ws_zone.cell(row=row_idx, column=col_idx)
            c.font = bold_body_font if col_idx in (1, 5) else body_font
            c.fill = row_fill
            c.border = data_border
            if col_idx == 1:
                c.alignment = left_align
            elif col_idx == 7:
                c.alignment = right_align
                c.number_format = "#,##0.00"
            else:
                c.alignment = center_align

    total_row_idx = len(ordered_zone_names) + 2
    ws_zone.append(
        [
            "GRAND TOTAL",
            onsite_count,
            prereg_approved_count,
            prereg_pending_count,
            total_combined,
            total_pastors,
            total_reg_amount,
        ]
    )
    ws_zone.row_dimensions[total_row_idx].height = 24
    for col_idx in range(1, len(zone_headers) + 1):
        c = ws_zone.cell(row=total_row_idx, column=col_idx)
        c.font = summary_value_font
        c.fill = summary_fill
        c.border = summary_border
        if col_idx == 1:
            c.alignment = left_align
        elif col_idx == 7:
            c.alignment = right_align
            c.number_format = "#,##0.00"
        else:
            c.alignment = center_align

    ws_zone.freeze_panes = "A2"
    zone_col_widths = [24, 14, 20, 20, 18, 16, 22]
    for col_idx, width in enumerate(zone_col_widths, start=1):
        ws_zone.column_dimensions[get_column_letter(col_idx)].width = width

    # -----------------------------------------------------------------------
    # Sheet 3: Church Contributions Checklist
    # -----------------------------------------------------------------------
    if churches_list:
        ws_ch = wb.create_sheet(title="Church Contributions")
        ch_headers = [
            "#",
            "Zone",
            "Circuit",
            "Church Name",
            "Status",
            "Amount Paid (PHP)",
            "Date Paid",
            "Notes",
            "Receipt Number",
        ]
        ws_ch.append(ch_headers)
        ws_ch.row_dimensions[1].height = 28
        for col_idx in range(1, len(ch_headers) + 1):
            cell = ws_ch.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = center_align
            cell.border = header_border

        for idx, ch in enumerate(churches_list, start=1):
            row_idx = idx + 1
            z_name = ch.circuit.zone.zone_name if (ch.circuit and ch.circuit.zone) else ""
            c_name = ch.circuit.circuit_name if ch.circuit else ""
            paid = bool(ch.contribution_paid)
            paid_date = (
                ch.contribution_paid_at.strftime("%Y-%m-%d %H:%M")
                if ch.contribution_paid_at
                else ""
            )
            ws_ch.append(
                [
                    idx,
                    z_name,
                    c_name,
                    ch.church_name,
                    "PAID" if paid else "UNPAID",
                    float(ch.contribution_amount) if (paid and ch.contribution_amount is not None) else None,
                    paid_date,
                    ch.contribution_notes or "",
                    (ch.contribution_receipt_number or "") if paid else "",
                ]
            )
            ws_ch.row_dimensions[row_idx].height = 20
            row_fill = stripe_fill if row_idx % 2 == 1 else white_fill
            for col_idx in range(1, len(ch_headers) + 1):
                c = ws_ch.cell(row=row_idx, column=col_idx)
                c.border = data_border
                if col_idx == 5:
                    c.fill = paid_fill if paid else unpaid_fill
                    c.font = paid_font if paid else unpaid_font
                    c.alignment = center_align
                else:
                    c.fill = row_fill
                    c.font = body_font
                    if col_idx in (1, 7):
                        c.alignment = center_align
                    elif col_idx == 6:
                        c.alignment = right_align
                        if c.value is not None:
                            c.number_format = "#,##0.00"
                    else:
                        c.alignment = left_align

        tot_row = len(churches_list) + 2
        ws_ch.append(
            [
                "",
                "TOTAL",
                f"{churches_paid_count} / {len(churches_list)} Churches Paid",
                "",
                f"{round((churches_paid_count / len(churches_list)) * 100)}%" if churches_list else "0%",
                church_contributions_total,
                "",
                "",
                "",
            ]
        )
        ws_ch.row_dimensions[tot_row].height = 24
        for col_idx in range(1, len(ch_headers) + 1):
            c = ws_ch.cell(row=tot_row, column=col_idx)
            c.font = summary_value_font
            c.fill = summary_fill
            c.border = summary_border
            if col_idx == 6:
                c.alignment = right_align
                c.number_format = "#,##0.00"
            elif col_idx == 5:
                c.alignment = center_align
            else:
                c.alignment = left_align

        ws_ch.freeze_panes = "A2"
        ws_ch.auto_filter.ref = f"A1:{get_column_letter(len(ch_headers))}{len(churches_list) + 1}"
        ch_widths = [6, 14, 30, 44, 12, 20, 18, 32, 20]
        for col_idx, width in enumerate(ch_widths, start=1):
            ws_ch.column_dimensions[get_column_letter(col_idx)].width = width

    # Prevent formula injection: user-supplied text starting with "=" must stay literal text.
    for sheet in wb.worksheets:
        for sheet_row in sheet.iter_rows():
            for cell in sheet_row:
                if isinstance(cell.value, str) and cell.value.startswith("="):
                    cell.data_type = "s"

    output = BytesIO()
    wb.save(output)
    return output.getvalue()
