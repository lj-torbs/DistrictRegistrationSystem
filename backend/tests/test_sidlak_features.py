"""Black-box acceptance and regression tests for SIDLAK 2026 R1-R5 and Officer Management."""

import base64
import concurrent.futures
from io import BytesIO
from pathlib import Path
import re
import tempfile
import threading
import unittest
import zlib

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from app.auth import hash_password, verify_password
from app.database import Base, get_db, run_schema_migrations
from app.main import app
from app.models import BudgetCategory, Church, Circuit, Delegate, ExpenseVoucher, User, Zone
from app.routers.auth import reset_login_throttle
from app.seed import DEFAULT_BUDGET_CATEGORIES, seed_budget_categories, seed_database


def _make_sqlite_engine(db_path: Path):
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_conn, _conn_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine


def _extract_pdf_mediaboxes(pdf_bytes: bytes) -> list[tuple[float, float, float, float]]:
    matches = re.findall(
        rb"/MediaBox\s*\[\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\]",
        pdf_bytes,
    )
    return [tuple(float(v) for v in m) for m in matches]


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decode ReportLab ASCII85/FlateDecode PDF streams and collect literal text tokens."""
    chunks: list[str] = []
    for match in re.finditer(rb"stream[\r\n]+(.*?)endstream", pdf_bytes, flags=re.DOTALL):
        raw_stream = match.group(1).strip()
        decoded_bytes = raw_stream
        if raw_stream.endswith(b"~>"):
            try:
                decoded_bytes = base64.a85decode(raw_stream, adobe=True)
            except (ValueError, TypeError):
                pass
        try:
            decoded_bytes = zlib.decompress(decoded_bytes)
        except zlib.error:
            pass
        stream_str = decoded_bytes.decode("latin-1", errors="ignore")
        chunks.append(stream_str)
        literals = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", stream_str)
        if literals:
            unescaped = [
                lit.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\")
                for lit in literals
            ]
            chunks.append(" ".join(unescaped))
            chunks.append("".join(unescaped))
    return "\n".join(chunks)


class TestIdempotentMigrationsAndSeeding(unittest.TestCase):
    """Verify R5 idempotent schema migrations and R3 budget category seeding."""

    def test_legacy_sqlite_migration_and_re_run_idempotency(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "legacy.db"
            engine = _make_sqlite_engine(db_path)
            try:
                # Create legacy-shaped tables missing new columns introduced in R1-R3
                with engine.begin() as conn:
                    conn.execute(
                        text(
                            """
                            CREATE TABLE zones (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                zone_name VARCHAR(150) NOT NULL UNIQUE,
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE circuits (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                circuit_name VARCHAR(150) NOT NULL,
                                zone_id INTEGER NOT NULL,
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE churches (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                church_name VARCHAR(200) NOT NULL,
                                circuit_id INTEGER NOT NULL,
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE delegates (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                last_name VARCHAR(120) NOT NULL,
                                first_name VARCHAR(120) NOT NULL,
                                middle_name VARCHAR(120),
                                suffix VARCHAR(30) NOT NULL DEFAULT '',
                                nickname VARCHAR(120),
                                age INTEGER NOT NULL,
                                role VARCHAR(50) NOT NULL DEFAULT 'delegate',
                                is_pk BOOLEAN NOT NULL DEFAULT 0,
                                concerns TEXT DEFAULT 'NA',
                                zone_id INTEGER NOT NULL,
                                circuit_id INTEGER NOT NULL,
                                church_id INTEGER NOT NULL,
                                created_at DATETIME NOT NULL,
                                updated_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE budget_categories (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                name VARCHAR(100) NOT NULL UNIQUE,
                                allocated_amount FLOAT NOT NULL DEFAULT 0.0
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE users (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                name VARCHAR(150) NOT NULL,
                                email VARCHAR(255) NOT NULL UNIQUE,
                                password_hash VARCHAR(255) NOT NULL,
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            CREATE TABLE expense_vouchers (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                voucher_number VARCHAR(30) NOT NULL UNIQUE,
                                voucher_date DATETIME NOT NULL,
                                expense_type VARCHAR(100) NOT NULL,
                                prepared_by VARCHAR(255) NOT NULL,
                                approved_by VARCHAR(255) NOT NULL,
                                received_by VARCHAR(255) NOT NULL,
                                remarks TEXT,
                                amount FLOAT NOT NULL,
                                created_at DATETIME NOT NULL,
                                updated_at DATETIME NOT NULL
                            )
                            """
                        )
                    )

                # First migration run on legacy schema + create_all
                Base.metadata.create_all(bind=engine)
                run_schema_migrations(engine)

                # Second migration run on already-migrated DB must also succeed idempotently
                Base.metadata.create_all(bind=engine)
                run_schema_migrations(engine)

                inspector = inspect(engine)
                delegate_cols = {c["name"] for c in inspector.get_columns("delegates")}
                church_cols = {c["name"] for c in inspector.get_columns("churches")}
                cat_cols = {c["name"] for c in inspector.get_columns("budget_categories")}
                voucher_cols = {c["name"] for c in inspector.get_columns("expense_vouchers")}
                user_cols = {c["name"] for c in inspector.get_columns("users")}

                self.assertTrue({"registration_type", "amount_paid", "fee_note"}.issubset(delegate_cols))
                self.assertTrue(
                    {
                        "contribution_paid",
                        "contribution_amount",
                        "contribution_paid_at",
                        "contribution_notes",
                        "contribution_receipt_number",
                    }.issubset(church_cols)
                )
                self.assertTrue({"sort_order", "updated_at"}.issubset(cat_cols))
                self.assertTrue(
                    {
                        "receipt_numbers",
                        "prepared_by_delegate_id",
                        "approved_by_delegate_id",
                        "change_returned",
                        "created_by_user_id",
                    }.issubset(voucher_cols)
                )
                self.assertTrue(
                    {"is_admin", "is_active", "role_label", "updated_at"}.issubset(user_cols)
                )
            finally:
                engine.dispose()

    def test_legacy_users_migration_and_guarded_admin_promotion(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "legacy_users.db"
            engine = _make_sqlite_engine(db_path)
            SessionTesting = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
            try:
                # Legacy users table missing is_admin, is_active, role_label, updated_at
                with engine.begin() as conn:
                    conn.execute(
                        text(
                            """
                            CREATE TABLE users (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                name VARCHAR(150) NOT NULL,
                                email VARCHAR(255) NOT NULL UNIQUE,
                                password_hash VARCHAR(255) NOT NULL,
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            INSERT INTO users (name, email, password_hash, created_at)
                            VALUES (:name1, :email1, :pw1, CURRENT_TIMESTAMP),
                                   (:name2, :email2, :pw2, CURRENT_TIMESTAMP)
                            """
                        ),
                        {
                            "name1": "NEMD Prod Admin",
                            "email1": "torbuloloy",
                            "pw1": hash_password("existing-prod-password-1"),
                            "name2": "Legacy Staff",
                            "email2": "staff.old@nemd.org",
                            "pw2": hash_password("staff-old-password-1"),
                        },
                    )

                Base.metadata.create_all(bind=engine)
                run_schema_migrations(engine)
                run_schema_migrations(engine)

                user_cols = {c["name"] for c in inspect(engine).get_columns("users")}
                self.assertTrue(
                    {"is_admin", "is_active", "role_label", "updated_at"}.issubset(user_cols)
                )

                with SessionTesting() as db:
                    seed_database(db)

                    tor = db.query(User).filter(User.email == "torbuloloy").one()
                    staff = db.query(User).filter(User.email == "staff.old@nemd.org").one()

                    # Existing torbuloloy row promoted without overwriting name or password_hash
                    self.assertTrue(tor.is_admin)
                    self.assertTrue(tor.is_active)
                    self.assertEqual(tor.role_label, "System Admin")
                    self.assertEqual(tor.name, "NEMD Prod Admin")
                    self.assertTrue(verify_password("existing-prod-password-1", tor.password_hash))

                    # Non-admin legacy staff stays regular active officer
                    self.assertFalse(staff.is_admin)
                    self.assertTrue(staff.is_active)

                    # Once another active admin exists, intentional demotion/deactivation of
                    # torbuloloy must NOT be overwritten by subsequent seed_database() runs.
                    staff.is_admin = True
                    staff.is_active = True
                    tor.is_admin = False
                    tor.is_active = False
                    db.commit()

                    seed_database(db)
                    db.refresh(tor)
                    db.refresh(staff)
                    self.assertFalse(tor.is_admin)
                    self.assertFalse(tor.is_active)
                    self.assertTrue(staff.is_admin)
                    self.assertTrue(staff.is_active)
            finally:
                engine.dispose()

    def test_budget_categories_seed_and_preserve_officer_edits(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "seed_test.db"
            engine = _make_sqlite_engine(db_path)
            SessionTesting = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)
            try:
                Base.metadata.create_all(bind=engine)
                run_schema_migrations(engine)

                with SessionTesting() as db:
                    seed_database(db)
                    categories = db.query(BudgetCategory).order_by(BudgetCategory.sort_order.asc()).all()
                    expected = {name: amt for name, amt, _order in DEFAULT_BUDGET_CATEGORIES}
                    self.assertEqual(len(categories), 9)
                    self.assertEqual({c.name: float(c.allocated_amount) for c in categories}, expected)

                    # Officer edits FOOD allocation from 252000 -> 300000
                    food_cat = next(c for c in categories if c.name == "FOOD")
                    food_cat.allocated_amount = 300000.0
                    db.commit()

                    # Re-seeding must NOT overwrite officer edits
                    seed_budget_categories(db)
                    seed_database(db)
                    db.refresh(food_cat)
                    self.assertEqual(float(food_cat.allocated_amount), 300000.0)
            finally:
                engine.dispose()


class SidlakApiTestCase(unittest.TestCase):
    """Base TestCase with an isolated temporary SQLite DB and FastAPI TestClient."""

    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._tmp_dir.name) / "test_api.db"
        self.engine = _make_sqlite_engine(self._db_path)
        self.SessionLocal = sessionmaker(
            autocommit=False, autoflush=False, bind=self.engine, class_=Session
        )
        Base.metadata.create_all(bind=self.engine)
        run_schema_migrations(self.engine)

        with self.SessionLocal() as db:
            seed_database(db)
            church = db.query(Church).order_by(Church.id.asc()).first()
            assert church is not None
            circuit = db.get(Circuit, church.circuit_id)
            assert circuit is not None
            zone = db.get(Zone, circuit.zone_id)
            assert zone is not None
            self.zone_id = zone.id
            self.circuit_id = circuit.id
            self.church_id = church.id

            all_churches = db.query(Church).order_by(Church.id.asc()).limit(3).all()
            self.church_ids = [c.id for c in all_churches]

        def override_get_db():
            db = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)
        reset_login_throttle()

        # Log in as bootstrap administrator (torbuloloy)
        admin_login = self.client.post(
            "/api/auth/login", json={"email": "torbuloloy", "password": "ljgwapo"}
        )
        self.assertEqual(admin_login.status_code, 200, admin_login.text)
        admin_payload = admin_login.json()
        self.admin_token = admin_payload["access_token"]
        self.admin_headers = {"Authorization": f"Bearer {self.admin_token}"}
        self.admin_user_id = admin_payload["user"]["id"]

        # Create a non-admin officer/treasurer account via Admin Officer Management API
        create_officer_resp = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={
                "name": "Treasurer Jane",
                "email": "treasurer.jane@nemd.org",
                "password": "officer-password-123",
                "role_label": "Treasurer",
                "is_admin": False,
                "is_active": True,
            },
        )
        self.assertEqual(create_officer_resp.status_code, 201, create_officer_resp.text)
        self.officer_user_id = create_officer_resp.json()["id"]

        # Log in as the regular non-admin officer so existing R1-R4 tests run as non-admin
        officer_login = self.client.post(
            "/api/auth/login",
            json={"email": "treasurer.jane@nemd.org", "password": "officer-password-123"},
        )
        self.assertEqual(officer_login.status_code, 200, officer_login.text)
        self.officer_token = officer_login.json()["access_token"]
        self.officer_headers = {"Authorization": f"Bearer {self.officer_token}"}
        self.headers = self.officer_headers

    def tearDown(self) -> None:
        reset_login_throttle()
        app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmp_dir.cleanup()

    def _create_delegate(
        self,
        *,
        first_name: str,
        last_name: str,
        role: str = "delegate",
        age: int = 20,
        registration_type: str = "onsite",
        amount_paid: float | None = None,
        fee_note: str | None = None,
    ) -> dict:
        payload: dict = {
            "first_name": first_name,
            "last_name": last_name,
            "age": age,
            "role": role,
            "is_pk": False,
            "concerns": "NA",
            "registration_type": registration_type,
            "zone_id": self.zone_id,
            "circuit_id": self.circuit_id,
            "church_id": self.church_id,
        }
        if amount_paid is not None:
            payload["amount_paid"] = amount_paid
        if fee_note is not None:
            payload["fee_note"] = fee_note
        resp = self.client.post("/api/delegates", json=payload, headers=self.officer_headers)
        self.assertEqual(resp.status_code, 201, resp.text)
        return resp.json()


class TestR1ReceiptAndReferenceRules(SidlakApiTestCase):
    """R1: Church contribution receipt requirements, public pre-reg reference #, and receipt-less delegates."""

    def test_church_contribution_receipt_rules_and_presets(self) -> None:
        cid1, cid2, cid3 = self.church_ids

        # Missing receipt_number when marking Paid -> 422
        resp_missing = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={"contribution_paid": True, "contribution_amount": 700.0},
            headers=self.officer_headers,
        )
        self.assertEqual(resp_missing.status_code, 422, resp_missing.text)

        # Blank/whitespace receipt_number when marking Paid -> 422
        resp_blank = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 700.0,
                "receipt_number": "   ",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_blank.status_code, 422, resp_blank.text)

        # Valid Paid with ₱700 preset & OR-700
        resp_700 = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 700.0,
                "receipt_number": "OR-700",
                "contribution_notes": "Established church",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_700.status_code, 200, resp_700.text)
        data_700 = resp_700.json()
        self.assertTrue(data_700["contribution_paid"])
        self.assertEqual(data_700["contribution_amount"], 700.0)
        self.assertEqual(data_700["contribution_receipt_number"], "OR-700")

        # Valid Paid with ₱500 preset and custom amount
        resp_500 = self.client.patch(
            f"/api/churches/{cid2}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 500.0,
                "receipt_number": "OR-500",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_500.status_code, 200, resp_500.text)
        self.assertEqual(resp_500.json()["contribution_amount"], 500.0)
        self.assertEqual(resp_500.json()["contribution_receipt_number"], "OR-500")

        resp_custom = self.client.patch(
            f"/api/churches/{cid3}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 1250.0,
                "receipt_number": "OR-CUSTOM-1250",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_custom.status_code, 200, resp_custom.text)
        self.assertEqual(resp_custom.json()["contribution_amount"], 1250.0)

        # Explicit blank receipt_number: "" on already-paid church -> 422
        resp_clear_attempt = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 700.0,
                "receipt_number": "",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_clear_attempt.status_code, 422, resp_clear_attempt.text)

        # Omitting receipt_number on already-paid church preserves existing receipt
        resp_preserve = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={
                "contribution_paid": True,
                "contribution_notes": "Updated note only",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(resp_preserve.status_code, 200, resp_preserve.text)
        self.assertEqual(resp_preserve.json()["contribution_receipt_number"], "OR-700")
        self.assertEqual(resp_preserve.json()["contribution_notes"], "Updated note only")

        # Marking unpaid clears contribution_receipt_number
        resp_unpaid = self.client.patch(
            f"/api/churches/{cid1}/contribution",
            json={"contribution_paid": False},
            headers=self.officer_headers,
        )
        self.assertEqual(resp_unpaid.status_code, 200, resp_unpaid.text)
        self.assertFalse(resp_unpaid.json()["contribution_paid"])
        self.assertIsNone(resp_unpaid.json()["contribution_receipt_number"])

    def test_public_prereg_requires_reference_number_and_delegates_do_not(self) -> None:
        base_form = {
            "first_name": "Maria",
            "last_name": "Reyes",
            "age": "19",
            "role": "delegate",
            "is_pk": "false",
            "zone_id": str(self.zone_id),
            "circuit_id": str(self.circuit_id),
            "church_id": str(self.church_id),
        }

        # Missing reference_number -> 422
        resp_missing = self.client.post("/api/public/pre-registrations", data=base_form)
        self.assertEqual(resp_missing.status_code, 422, resp_missing.text)

        # Blank/whitespace reference_number -> 422
        resp_blank = self.client.post(
            "/api/public/pre-registrations",
            data={**base_form, "reference_number": "   \t  "},
        )
        self.assertEqual(resp_blank.status_code, 422, resp_blank.text)

        # Valid reference_number -> 201
        resp_ok = self.client.post(
            "/api/public/pre-registrations",
            data={**base_form, "reference_number": "GCASH-2026-9988"},
        )
        self.assertEqual(resp_ok.status_code, 201, resp_ok.text)
        self.assertEqual(resp_ok.json()["reference_number"], "GCASH-2026-9988")

        # On-site single and batch delegates succeed without any receipt_number
        single = self._create_delegate(first_name="Pedro", last_name="Santos")
        self.assertEqual(single["first_name"], "Pedro")

        batch_resp = self.client.post(
            "/api/delegates/batch",
            json={
                "zone_id": self.zone_id,
                "circuit_id": self.circuit_id,
                "church_id": self.church_id,
                "delegates": [
                    {"first_name": "Ana", "last_name": "Lopez", "age": 21, "role": "delegate"},
                    {"first_name": "Mark", "last_name": "Diaz", "age": 23, "role": "delegate"},
                ],
            },
            headers=self.officer_headers,
        )
        self.assertEqual(batch_resp.status_code, 201, batch_resp.text)
        self.assertEqual(batch_resp.json()["count"], 2)


class TestR2FlexibleDelegateFeesAndExcelExport(SidlakApiTestCase):
    """R2: Dynamic auto-fill, zero-peso preservation, fee_note persistence, and Excel columns."""

    def test_individual_batch_and_edit_fee_overrides_and_excel_export(self) -> None:
        # 1. Default auto-fill from event_settings (750 onsite, 720 pre_registration)
        d_default = self._create_delegate(first_name="Auto", last_name="Onsite")
        self.assertEqual(d_default["amount_paid"], 750.0)
        self.assertIsNone(d_default["fee_note"])

        # 2. Explicit 0.0 amount_paid MUST NOT be overwritten by 750.0, and fee_note persists
        d_free = self._create_delegate(
            first_name="Free",
            last_name="Hangyo",
            amount_paid=0.0,
            fee_note="Discounted / Hangyo - Waived",
        )
        self.assertEqual(d_free["amount_paid"], 0.0)
        self.assertEqual(d_free["fee_note"], "Discounted / Hangyo - Waived")

        # 3. Batch creation: one auto-filled, one explicit 0.0 + fee_note, one custom 500 + fee_note
        batch_resp = self.client.post(
            "/api/delegates/batch",
            json={
                "zone_id": self.zone_id,
                "circuit_id": self.circuit_id,
                "church_id": self.church_id,
                "delegates": [
                    {
                        "first_name": "BatchOne",
                        "last_name": "Tester",
                        "age": 18,
                        "registration_type": "pre_registration",
                    },
                    {
                        "first_name": "BatchZero",
                        "last_name": "Tester",
                        "age": 19,
                        "registration_type": "onsite",
                        "amount_paid": 0.0,
                        "fee_note": "Full scholarship",
                    },
                    {
                        "first_name": "BatchCustom",
                        "last_name": "Tester",
                        "age": 20,
                        "registration_type": "onsite",
                        "amount_paid": 500.0,
                        "fee_note": "Partial hangyo",
                    },
                ],
            },
            headers=self.officer_headers,
        )
        self.assertEqual(batch_resp.status_code, 201, batch_resp.text)
        created_batch = batch_resp.json()["created"]
        self.assertEqual(created_batch[0]["amount_paid"], 720.0)
        self.assertEqual(created_batch[1]["amount_paid"], 0.0)
        self.assertEqual(created_batch[1]["fee_note"], "Full scholarship")
        self.assertEqual(created_batch[2]["amount_paid"], 500.0)
        self.assertEqual(created_batch[2]["fee_note"], "Partial hangyo")

        # 4. Update delegate amount_paid to 0.0 and update fee_note via PUT /api/delegates/{id}
        upd_resp = self.client.put(
            f"/api/delegates/{d_default['id']}",
            json={"amount_paid": 0.0, "fee_note": "Updated to complimentary"},
            headers=self.officer_headers,
        )
        self.assertEqual(upd_resp.status_code, 200, upd_resp.text)
        self.assertEqual(upd_resp.json()["amount_paid"], 0.0)
        self.assertEqual(upd_resp.json()["fee_note"], "Updated to complimentary")

        # 5. Mark a church contribution paid so Church Contributions sheet has a receipt number
        contrib_resp = self.client.patch(
            f"/api/churches/{self.church_id}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 700.0,
                "receipt_number": "OR-XLSX-700",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(contrib_resp.status_code, 200, contrib_resp.text)

        # 6. Verify Excel export contains "Fee Note" in Delegates Export & "Receipt Number" in Church Contributions
        xlsx_resp = self.client.get("/api/delegates/export/xlsx", headers=self.officer_headers)
        self.assertEqual(xlsx_resp.status_code, 200, xlsx_resp.text)
        wb = load_workbook(BytesIO(xlsx_resp.content))
        self.assertIn("Delegates Export", wb.sheetnames)
        self.assertIn("Church Contributions", wb.sheetnames)

        ws_del = wb["Delegates Export"]
        del_headers = [cell.value for cell in ws_del[1]]
        self.assertIn("Fee Note", del_headers)
        fee_note_col = del_headers.index("Fee Note") + 1
        fee_notes_in_sheet = [
            ws_del.cell(row=r, column=fee_note_col).value
            for r in range(2, ws_del.max_row + 1)
        ]
        self.assertIn("Full scholarship", fee_notes_in_sheet)
        self.assertIn("Updated to complimentary", fee_notes_in_sheet)

        ws_ch = wb["Church Contributions"]
        ch_headers = [cell.value for cell in ws_ch[1]]
        self.assertIn("Receipt Number", ch_headers)
        receipt_col = ch_headers.index("Receipt Number") + 1
        receipts_in_sheet = [
            ws_ch.cell(row=r, column=receipt_col).value
            for r in range(2, ws_ch.max_row + 1)
        ]
        self.assertIn("OR-XLSX-700", receipts_in_sheet)


class TestR3AndR4ExpensesVouchersCashFlowAndPDFs(SidlakApiTestCase):
    """R3 & R4: Officer RBAC, 9 budget categories, vouchers, sukli, negative cash flow, and ReportLab PDFs."""

    def test_public_register_is_disabled_for_all_callers(self) -> None:
        body = {"name": "Intruder", "email": "intruder@x.org", "password": "long-enough-pw-1"}
        self.assertEqual(self.client.post("/api/auth/register", json=body).status_code, 403)
        self.assertEqual(
            self.client.post("/api/auth/register", json=body, headers=self.officer_headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/auth/register", json=body, headers=self.admin_headers).status_code,
            403,
        )
        # Even without a request body, public registration is unconditionally disabled (403)
        self.assertEqual(self.client.post("/api/auth/register").status_code, 403)

    def test_login_is_throttled_after_repeated_failures(self) -> None:
        reset_login_throttle()
        for _ in range(5):
            r = self.client.post("/api/auth/login", json={"email": "nobody", "password": "bad"})
            self.assertEqual(r.status_code, 401)
        r = self.client.post("/api/auth/login", json={"email": "nobody", "password": "bad"})
        self.assertEqual(r.status_code, 429)
        reset_login_throttle()

    def test_public_upload_rejects_mismatched_content_and_responses_have_security_headers(self) -> None:
        data = {
            "first_name": "Eve", "last_name": "Hacker", "age": "20",
            "reference_number": "REF-1", "zone_id": str(self.zone_id),
            "circuit_id": str(self.circuit_id), "church_id": str(self.church_id),
        }
        bad = self.client.post(
            "/api/public/pre-registrations", data=data,
            files={"proof_of_payment": ("x.png", b"<script>alert(1)</script>", "image/png")},
        )
        self.assertEqual(bad.status_code, 400, bad.text)
        self.assertEqual(bad.headers.get("x-content-type-options"), "nosniff")

    def test_unauthenticated_expenses_endpoints_return_401(self) -> None:
        endpoints = [
            ("GET", "/api/expenses/categories"),
            ("PUT", "/api/expenses/categories/1"),
            ("GET", "/api/expenses/working-committee"),
            ("GET", "/api/expenses/vouchers"),
            ("POST", "/api/expenses/vouchers"),
            ("PATCH", "/api/expenses/vouchers/1/sukli"),
            ("GET", "/api/expenses/cash-flow"),
            ("GET", "/api/expenses/vouchers/1/pdf"),
            ("GET", "/api/expenses/summary-pdf"),
        ]
        for method, path in endpoints:
            resp = self.client.request(method, path)
            self.assertEqual(resp.status_code, 401, f"{method} {path} returned {resp.status_code}")

    def test_officer_expenses_vouchers_sukli_negative_cash_flow_and_pdfs(self) -> None:
        # 1. Officer views & edits a budget category
        cats_resp = self.client.get("/api/expenses/categories", headers=self.officer_headers)
        self.assertEqual(cats_resp.status_code, 200, cats_resp.text)
        cats = cats_resp.json()
        self.assertEqual(len(cats), 9)
        food_cat = next(c for c in cats if c["name"] == "FOOD")
        self.assertEqual(food_cat["allocated_amount"], 252000.0)

        edit_cat_resp = self.client.put(
            f"/api/expenses/categories/{food_cat['id']}",
            json={"allocated_amount": 260000.0},
            headers=self.officer_headers,
        )
        self.assertEqual(edit_cat_resp.status_code, 200, edit_cat_resp.text)
        self.assertEqual(edit_cat_resp.json()["allocated_amount"], 260000.0)

        # 2. Register 2 Working Committee delegates and 1 regular delegate
        wc1 = self._create_delegate(
            first_name="Kyla", last_name="Ramos", role="working committee"
        )
        wc2 = self._create_delegate(
            first_name="Joshua", last_name="Torres", role="working committee"
        )
        regular_del = self._create_delegate(
            first_name="Juan", last_name="Dela Cruz", role="delegate", amount_paid=750.0
        )

        wc_resp = self.client.get("/api/expenses/working-committee", headers=self.officer_headers)
        self.assertEqual(wc_resp.status_code, 200, wc_resp.text)
        wc_ids = {m["id"] for m in wc_resp.json()}
        self.assertIn(wc1["id"], wc_ids)
        self.assertIn(wc2["id"], wc_ids)
        self.assertNotIn(regular_del["id"], wc_ids)

        # 3. Reject non-working-committee delegate IDs with 422
        bad_voucher = self.client.post(
            "/api/expenses/vouchers",
            json={
                "expense_type": "FOOD",
                "receipt_numbers": ["OR-101"],
                "prepared_by_delegate_id": regular_del["id"],
                "approved_by_delegate_id": wc2["id"],
                "received_by": "Catering Team",
                "amount": 500.0,
                "change_returned": 0.0,
            },
            headers=self.officer_headers,
        )
        self.assertEqual(bad_voucher.status_code, 422, bad_voucher.text)

        # 4. Create Voucher #1 (sequential V-2026-0001) with multiple receipt_numbers
        v1_resp = self.client.post(
            "/api/expenses/vouchers",
            json={
                "expense_type": "FOOD",
                "receipt_numbers": ["OR-1001", "OR-1002", "  "],
                "prepared_by_delegate_id": wc1["id"],
                "approved_by_delegate_id": wc2["id"],
                "received_by": "Catering Team / Ptr. Cruz",
                "remarks": "Day 1 lunch & snacks",
                "amount": 1500.0,
                "change_returned": 0.0,
            },
            headers=self.officer_headers,
        )
        self.assertEqual(v1_resp.status_code, 201, v1_resp.text)
        v1 = v1_resp.json()
        self.assertEqual(v1["voucher_number"], "V-2026-0001")
        self.assertEqual(v1["receipt_numbers"], ["OR-1001", "OR-1002"])
        self.assertEqual(v1["net_amount"], 1500.0)

        # 5. Update sukli via PATCH /api/expenses/vouchers/{id}/sukli -> net_amount = amount - sukli
        sukli_resp = self.client.patch(
            f"/api/expenses/vouchers/{v1['id']}/sukli",
            json={"change_returned": 250.0},
            headers=self.officer_headers,
        )
        self.assertEqual(sukli_resp.status_code, 200, sukli_resp.text)
        self.assertEqual(sukli_resp.json()["change_returned"], 250.0)
        self.assertEqual(sukli_resp.json()["net_amount"], 1250.0)

        # Reject sukli > amount -> 422
        bad_sukli_resp = self.client.patch(
            f"/api/expenses/vouchers/{v1['id']}/sukli",
            json={"change_returned": 1600.0},
            headers=self.officer_headers,
        )
        self.assertEqual(bad_sukli_resp.status_code, 422, bad_sukli_resp.text)

        # 6. Create Voucher #2 (V-2026-0002) and edit/delete it
        v2_resp = self.client.post(
            "/api/expenses/vouchers",
            json={
                "expense_type": "SUPPLIES",
                "receipt_numbers": ["OR-2001"],
                "prepared_by_delegate_id": wc1["id"],
                "approved_by_delegate_id": wc2["id"],
                "received_by": "Office Supply Store",
                "remarks": "Name tags and pens",
                "amount": 500.0,
                "change_returned": 50.0,
            },
            headers=self.officer_headers,
        )
        self.assertEqual(v2_resp.status_code, 201, v2_resp.text)
        v2 = v2_resp.json()
        self.assertEqual(v2["voucher_number"], "V-2026-0002")
        self.assertEqual(v2["net_amount"], 450.0)

        edit_v2_resp = self.client.put(
            f"/api/expenses/vouchers/{v2['id']}",
            json={"remarks": "Updated supplies remark", "amount": 600.0, "change_returned": 100.0},
            headers=self.officer_headers,
        )
        self.assertEqual(edit_v2_resp.status_code, 200, edit_v2_resp.text)
        self.assertEqual(edit_v2_resp.json()["net_amount"], 500.0)

        del_v2_resp = self.client.delete(
            f"/api/expenses/vouchers/{v2['id']}",
            headers=self.officer_headers,
        )
        self.assertEqual(del_v2_resp.status_code, 204, del_v2_resp.text)

        # 7. Add church contribution (700) + inspect Cash Flow with positive and negative balance
        # Working Committee pay nothing: regular_del (750) + church 700.0 -> Total Cash In = 1450.0
        contrib_resp = self.client.patch(
            f"/api/churches/{self.church_id}/contribution",
            json={
                "contribution_paid": True,
                "contribution_amount": 700.0,
                "receipt_number": "OR-CF-700",
            },
            headers=self.officer_headers,
        )
        self.assertEqual(contrib_resp.status_code, 200, contrib_resp.text)

        cf_pos_resp = self.client.get("/api/expenses/cash-flow", headers=self.officer_headers)
        self.assertEqual(cf_pos_resp.status_code, 200, cf_pos_resp.text)
        cf_pos = cf_pos_resp.json()
        self.assertEqual(cf_pos["registration_amount_total"], 750.0)
        self.assertEqual(cf_pos["church_contributions_total"], 700.0)
        self.assertEqual(cf_pos["total_cash_in"], 1450.0)
        self.assertEqual(cf_pos["total_net_expenses"], 1250.0)
        self.assertEqual(cf_pos["ending_cash_balance"], 200.0)

        # Create Voucher #3 causing Total Net Expenses (1250 + 3000 = 4250) > Total Cash In (1450) -> Ending = -2800.0
        v3_resp = self.client.post(
            "/api/expenses/vouchers",
            json={
                "expense_type": "RENTAL",
                "receipt_numbers": ["OR-RENT-01"],
                "prepared_by_delegate_id": wc1["id"],
                "approved_by_delegate_id": wc2["id"],
                "received_by": "Venue Owner",
                "remarks": "Sound system and hall rental",
                "amount": 3500.0,
                "change_returned": 500.0,
            },
            headers=self.officer_headers,
        )
        self.assertEqual(v3_resp.status_code, 201, v3_resp.text)

        cf_neg_resp = self.client.get("/api/expenses/cash-flow", headers=self.officer_headers)
        self.assertEqual(cf_neg_resp.status_code, 200, cf_neg_resp.text)
        cf_neg = cf_neg_resp.json()
        self.assertEqual(cf_neg["total_cash_in"], 1450.0)
        self.assertEqual(cf_neg["total_net_expenses"], 4250.0)
        self.assertEqual(cf_neg["ending_cash_balance"], -2800.0)
        self.assertLess(cf_neg["ending_cash_balance"], 0)

        # 8. R4 Printable A5 Landscape Voucher PDF
        v_pdf_resp = self.client.get(
            f"/api/expenses/vouchers/{v1['id']}/pdf",
            headers=self.officer_headers,
        )
        self.assertEqual(v_pdf_resp.status_code, 200, v_pdf_resp.text)
        self.assertIn("application/pdf", v_pdf_resp.headers.get("content-type", ""))
        v_pdf_bytes = v_pdf_resp.content
        self.assertTrue(v_pdf_bytes.startswith(b"%PDF-"))

        v_boxes = _extract_pdf_mediaboxes(v_pdf_bytes)
        self.assertTrue(len(v_boxes) >= 1)
        _x0, _y0, vw, vh = v_boxes[0]
        # A5 Landscape: 210mm x 148mm ~= 595.28 x 419.53 pts
        self.assertAlmostEqual(vw, 595.28, delta=2.0)
        self.assertAlmostEqual(vh, 419.53, delta=2.0)

        v_text = _extract_pdf_text(v_pdf_bytes)
        self.assertIn("CHRISTIAN AND MISSIONARY ALLIANCE CHURCHES OF THE PHILIPPINES", v_text)
        self.assertIn("ALLIANCE YOUTH OF THE PHILIPPINES", v_text)
        self.assertIn("NORTHEASTERN MINDANAO DISTRICT", v_text)
        self.assertIn("SIDLAK 2026", v_text)
        self.assertIn("V-2026-0001", v_text)
        self.assertIn("PHP 1,250.00", v_text)

        # 9. R4 Printable A4 Portrait Cash Flow Summary PDF (including negative deficit balance)
        sum_pdf_resp = self.client.get("/api/expenses/summary-pdf", headers=self.officer_headers)
        self.assertEqual(sum_pdf_resp.status_code, 200, sum_pdf_resp.text)
        self.assertIn("application/pdf", sum_pdf_resp.headers.get("content-type", ""))
        sum_pdf_bytes = sum_pdf_resp.content
        self.assertTrue(sum_pdf_bytes.startswith(b"%PDF-"))

        sum_boxes = _extract_pdf_mediaboxes(sum_pdf_bytes)
        self.assertTrue(len(sum_boxes) >= 1)
        _sx0, _sy0, sw, sh = sum_boxes[0]
        # A4 Portrait: 210mm x 297mm ~= 595.28 x 841.89 pts
        self.assertAlmostEqual(sw, 595.28, delta=2.0)
        self.assertAlmostEqual(sh, 841.89, delta=2.0)

        sum_text = _extract_pdf_text(sum_pdf_bytes)
        self.assertIn("CHRISTIAN AND MISSIONARY ALLIANCE CHURCHES OF THE PHILIPPINES", sum_text)
        self.assertIn("ALLIANCE YOUTH OF THE PHILIPPINES", sum_text)
        self.assertIn("NORTHEASTERN MINDANAO DISTRICT", sum_text)
        self.assertIn("SIDLAK 2026", sum_text)
        self.assertIn("-PHP 2,800.00", sum_text)


class TestOfficerManagementAndRBAC(SidlakApiTestCase):
    """Admin-only Officer Management API, safety guards, deactivation, and regular officer RBAC."""

    def test_officers_endpoints_require_authentication_and_admin(self) -> None:
        endpoints = [
            ("GET", "/api/officers", None),
            (
                "POST",
                "/api/officers",
                {"name": "New Officer", "email": "new.officer", "password": "valid-password-1"},
            ),
            ("PUT", f"/api/officers/{self.officer_user_id}", {"name": "Updated"}),
            (
                "POST",
                f"/api/officers/{self.officer_user_id}/reset-password",
                {"password": "new-valid-password-1"},
            ),
            ("DELETE", f"/api/officers/{self.officer_user_id}", None),
        ]
        for method, path, payload in endpoints:
            unauth_resp = self.client.request(method, path, json=payload)
            self.assertEqual(
                unauth_resp.status_code,
                401,
                f"Unauthenticated {method} {path} returned {unauth_resp.status_code}",
            )

            non_admin_resp = self.client.request(
                method, path, json=payload, headers=self.officer_headers
            )
            self.assertEqual(
                non_admin_resp.status_code,
                403,
                f"Non-admin {method} {path} returned {non_admin_resp.status_code}",
            )

    def test_admin_officer_crud_validation_deactivation_and_fk_set_null(self) -> None:
        # 1. Verify /api/auth/me exposes role/status flags for both admin and non-admin officer
        admin_me = self.client.get("/api/auth/me", headers=self.admin_headers)
        self.assertEqual(admin_me.status_code, 200, admin_me.text)
        self.assertTrue(admin_me.json()["is_admin"])
        self.assertTrue(admin_me.json()["is_active"])

        officer_me = self.client.get("/api/auth/me", headers=self.officer_headers)
        self.assertEqual(officer_me.status_code, 200, officer_me.text)
        self.assertFalse(officer_me.json()["is_admin"])
        self.assertTrue(officer_me.json()["is_active"])
        self.assertEqual(officer_me.json()["role_label"], "Treasurer")

        # 2. Validation failures on POST /api/officers
        # Weak password (<10 chars) -> 422
        weak_pw = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={"name": "Short Pw", "email": "shortpw", "password": "short"},
        )
        self.assertEqual(weak_pw.status_code, 422, weak_pw.text)

        # Whitespace-only password -> 422
        blank_pw = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={"name": "Blank Pw", "email": "blankpw", "password": "          "},
        )
        self.assertEqual(blank_pw.status_code, 422, blank_pw.text)

        # Whitespace-padded short username (" a ") -> 422
        padded_short_username = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={"name": "Short User", "email": " a ", "password": "valid-password-1"},
        )
        self.assertEqual(padded_short_username.status_code, 422, padded_short_username.text)

        # Internal whitespace in username -> 422
        space_username = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={"name": "Space User", "email": "bad user", "password": "valid-password-1"},
        )
        self.assertEqual(space_username.status_code, 422, space_username.text)

        # Duplicate username (case-insensitive) -> 409
        dup_resp = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={
                "name": "Duplicate Jane",
                "email": "TREASURER.JANE@NEMD.ORG",
                "password": "valid-password-1",
            },
        )
        self.assertEqual(dup_resp.status_code, 409, dup_resp.text)

        # 3. Create a second officer with `username` alias -> 201
        create_resp = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={
                "name": "Desk Officer Mark",
                "username": "  Mark.Desk  ",
                "password": "mark-initial-pw-1",
                "role_label": "Registration Desk",
                "is_admin": False,
                "is_active": True,
            },
        )
        self.assertEqual(create_resp.status_code, 201, create_resp.text)
        mark = create_resp.json()
        mark_id = mark["id"]
        self.assertEqual(mark["email"], "mark.desk")
        self.assertEqual(mark["role_label"], "Registration Desk")
        self.assertFalse(mark["is_admin"])
        self.assertTrue(mark["is_active"])
        self.assertIsNotNone(mark["updated_at"])

        # 4. List & filter officers
        list_resp = self.client.get("/api/officers?search=registration", headers=self.admin_headers)
        self.assertEqual(list_resp.status_code, 200, list_resp.text)
        self.assertEqual([o["id"] for o in list_resp.json()], [mark_id])

        # 5. Update validation: explicit null for non-nullable fields -> 422; whitespace-padded short username -> 422
        for bad_field in (
            {"name": None},
            {"email": None},
            {"is_admin": None},
            {"is_active": None},
            {"username": " a "},
        ):
            bad_upd = self.client.put(
                f"/api/officers/{mark_id}",
                headers=self.admin_headers,
                json=bad_field,
            )
            self.assertEqual(bad_upd.status_code, 422, f"{bad_field} -> {bad_upd.text}")

        # Duplicate email on update -> 409
        dup_upd = self.client.put(
            f"/api/officers/{mark_id}",
            headers=self.admin_headers,
            json={"email": "torbuloloy"},
        )
        self.assertEqual(dup_upd.status_code, 409, dup_upd.text)

        # Valid edit of name, email, role_label, is_admin, and clearing role_label via null
        upd_resp = self.client.put(
            f"/api/officers/{mark_id}",
            headers=self.admin_headers,
            json={
                "name": "Mark Updated",
                "email": "mark.updated",
                "role_label": "Secretariat",
                "is_admin": True,
            },
        )
        self.assertEqual(upd_resp.status_code, 200, upd_resp.text)
        self.assertEqual(upd_resp.json()["name"], "Mark Updated")
        self.assertEqual(upd_resp.json()["email"], "mark.updated")
        self.assertEqual(upd_resp.json()["role_label"], "Secretariat")
        self.assertTrue(upd_resp.json()["is_admin"])

        clear_role_resp = self.client.put(
            f"/api/officers/{mark_id}",
            headers=self.admin_headers,
            json={"role_label": None, "is_admin": False},
        )
        self.assertEqual(clear_role_resp.status_code, 200, clear_role_resp.text)
        self.assertIsNone(clear_role_resp.json()["role_label"])
        self.assertFalse(clear_role_resp.json()["is_admin"])

        # 6. Password reset: weak fails 422, valid 200, old password fails 401, new password succeeds 200
        weak_reset = self.client.post(
            f"/api/officers/{mark_id}/reset-password",
            headers=self.admin_headers,
            json={"password": "short"},
        )
        self.assertEqual(weak_reset.status_code, 422, weak_reset.text)

        reset_resp = self.client.post(
            f"/api/officers/{mark_id}/reset-password",
            headers=self.admin_headers,
            json={"password": "mark-new-password-2"},
        )
        self.assertEqual(reset_resp.status_code, 200, reset_resp.text)

        old_login = self.client.post(
            "/api/auth/login",
            json={"email": "mark.updated", "password": "mark-initial-pw-1"},
        )
        self.assertEqual(old_login.status_code, 401, old_login.text)

        new_login = self.client.post(
            "/api/auth/login",
            json={"email": "mark.updated", "password": "mark-new-password-2"},
        )
        self.assertEqual(new_login.status_code, 200, new_login.text)
        mark_headers = {"Authorization": f"Bearer {new_login.json()['access_token']}"}

        # Have Mark create an expense voucher while active (so we can verify ON DELETE SET NULL later)
        wc1 = self._create_delegate(first_name="Prep", last_name="WC", role="working committee")
        wc2 = self._create_delegate(first_name="App", last_name="WC", role="working committee")
        v_resp = self.client.post(
            "/api/expenses/vouchers",
            headers=mark_headers,
            json={
                "expense_type": "SUPPLIES",
                "receipt_numbers": ["OR-MARK-1"],
                "prepared_by_delegate_id": wc1["id"],
                "approved_by_delegate_id": wc2["id"],
                "received_by": "Supply Vendor",
                "amount": 300.0,
                "change_returned": 0.0,
            },
        )
        self.assertEqual(v_resp.status_code, 201, v_resp.text)
        voucher_id = v_resp.json()["id"]
        with self.SessionLocal() as db:
            voucher = db.get(ExpenseVoucher, voucher_id)
            self.assertIsNotNone(voucher)
            self.assertEqual(voucher.created_by_user_id, mark_id)

        # 7. Deactivate Mark -> existing token immediately returns 401, login returns 403 without clearing IP throttle
        deact_resp = self.client.put(
            f"/api/officers/{mark_id}",
            headers=self.admin_headers,
            json={"is_active": False},
        )
        self.assertEqual(deact_resp.status_code, 200, deact_resp.text)
        self.assertFalse(deact_resp.json()["is_active"])

        # Status filter check
        inactive_list = self.client.get("/api/officers?status=inactive", headers=self.admin_headers)
        self.assertEqual(inactive_list.status_code, 200, inactive_list.text)
        self.assertEqual([o["id"] for o in inactive_list.json()], [mark_id])

        # Existing token rejected immediately
        self.assertEqual(self.client.get("/api/auth/me", headers=mark_headers).status_code, 401)
        self.assertEqual(self.client.get("/api/delegates", headers=mark_headers).status_code, 401)

        # Deactivated login returns 403 AND preserves existing IP throttle failure bucket
        reset_login_throttle()
        for _ in range(4):
            fail = self.client.post("/api/auth/login", json={"email": "nobody", "password": "bad"})
            self.assertEqual(fail.status_code, 401)

        deact_login = self.client.post(
            "/api/auth/login",
            json={"email": "mark.updated", "password": "mark-new-password-2"},
        )
        self.assertEqual(deact_login.status_code, 403, deact_login.text)

        fifth_fail = self.client.post("/api/auth/login", json={"email": "nobody", "password": "bad"})
        self.assertEqual(fifth_fail.status_code, 401)
        throttled = self.client.post("/api/auth/login", json={"email": "nobody", "password": "bad"})
        self.assertEqual(throttled.status_code, 429)
        reset_login_throttle()

        # 8. Delete Mark (204) even after creating an expense voucher -> created_by_user_id becomes NULL
        del_resp = self.client.delete(f"/api/officers/{mark_id}", headers=self.admin_headers)
        self.assertEqual(del_resp.status_code, 204, del_resp.text)

        # Missing officer ID returns 404 across update, reset-password, and delete
        self.assertEqual(
            self.client.put(
                "/api/officers/999999", headers=self.admin_headers, json={"name": "Missing"}
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                "/api/officers/999999/reset-password",
                headers=self.admin_headers,
                json={"password": "valid-password-1"},
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete("/api/officers/999999", headers=self.admin_headers).status_code,
            404,
        )

        with self.SessionLocal() as db:
            self.assertIsNone(db.get(User, mark_id))
            voucher_after = db.get(ExpenseVoucher, voucher_id)
            self.assertIsNotNone(voucher_after)
            self.assertIsNone(voucher_after.created_by_user_id)

        vouchers_list = self.client.get("/api/expenses/vouchers", headers=self.officer_headers)
        self.assertEqual(vouchers_list.status_code, 200, vouchers_list.text)
        self.assertTrue(any(v["id"] == voucher_id for v in vouchers_list.json()))

    def test_officer_self_and_last_admin_safety_guards(self) -> None:
        # 1. torbuloloy is currently the only active admin -> cannot self-demote, self-deactivate, self-delete
        self_demote = self.client.put(
            f"/api/officers/{self.admin_user_id}",
            headers=self.admin_headers,
            json={"is_admin": False},
        )
        self.assertEqual(self_demote.status_code, 400, self_demote.text)

        self_deactivate = self.client.put(
            f"/api/officers/{self.admin_user_id}",
            headers=self.admin_headers,
            json={"is_active": False},
        )
        self.assertEqual(self_deactivate.status_code, 400, self_deactivate.text)

        self_delete = self.client.delete(
            f"/api/officers/{self.admin_user_id}",
            headers=self.admin_headers,
        )
        self.assertEqual(self_delete.status_code, 400, self_delete.text)

        # 2. Create a second active admin so torbuloloy can be demoted by admin2,
        # leaving admin2 as the sole active admin
        admin2_create = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={
                "name": "Co-Admin Bob",
                "email": "bob.admin",
                "password": "bob-admin-password-1",
                "is_admin": True,
                "is_active": True,
            },
        )
        self.assertEqual(admin2_create.status_code, 201, admin2_create.text)
        admin2_id = admin2_create.json()["id"]

        admin2_login = self.client.post(
            "/api/auth/login",
            json={"email": "bob.admin", "password": "bob-admin-password-1"},
        )
        self.assertEqual(admin2_login.status_code, 200, admin2_login.text)
        admin2_headers = {"Authorization": f"Bearer {admin2_login.json()['access_token']}"}

        # With two active admins, admin2 can demote torbuloloy
        demote_tor = self.client.put(
            f"/api/officers/{self.admin_user_id}",
            headers=admin2_headers,
            json={"is_admin": False},
        )
        self.assertEqual(demote_tor.status_code, 200, demote_tor.text)

        # Now admin2 is the last active admin -> cannot demote, deactivate, or delete self
        for method, path, payload in (
            ("PUT", f"/api/officers/{admin2_id}", {"is_admin": False}),
            ("PUT", f"/api/officers/{admin2_id}", {"is_active": False}),
            ("DELETE", f"/api/officers/{admin2_id}", None),
        ):
            resp = self.client.request(method, path, json=payload, headers=admin2_headers)
            self.assertEqual(resp.status_code, 400, f"{method} {path} {payload} -> {resp.text}")

    def test_concurrent_last_two_admins_cannot_all_be_demoted_or_deleted(self) -> None:
        # Create a second active admin so exactly 2 active admins exist (torbuloloy + bob.admin)
        admin2_create = self.client.post(
            "/api/officers",
            headers=self.admin_headers,
            json={
                "name": "Co-Admin Bob",
                "email": "bob.admin",
                "password": "bob-admin-password-1",
                "is_admin": True,
                "is_active": True,
            },
        )
        self.assertEqual(admin2_create.status_code, 201, admin2_create.text)
        admin2_id = admin2_create.json()["id"]

        admin2_login = self.client.post(
            "/api/auth/login",
            json={"email": "bob.admin", "password": "bob-admin-password-1"},
        )
        self.assertEqual(admin2_login.status_code, 200, admin2_login.text)
        admin2_headers = {"Authorization": f"Bearer {admin2_login.json()['access_token']}"}

        # 1. Concurrent mutual demotion of the last two active admins must leave >= 1 active admin
        for _ in range(5):
            with self.SessionLocal() as db:
                for uid in (self.admin_user_id, admin2_id):
                    u = db.get(User, uid)
                    assert u is not None
                    u.is_admin = True
                    u.is_active = True
                db.commit()

            barrier = threading.Barrier(2)

            def _demote(target_id: int, headers: dict[str, str]) -> int:
                client = TestClient(app)
                barrier.wait()
                return client.put(
                    f"/api/officers/{target_id}",
                    headers=headers,
                    json={"is_admin": False},
                ).status_code

            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                fut1 = pool.submit(_demote, admin2_id, self.admin_headers)
                fut2 = pool.submit(_demote, self.admin_user_id, admin2_headers)
                s1, s2 = fut1.result(), fut2.result()

            self.assertNotIn(500, (s1, s2))
            with self.SessionLocal() as db:
                active_admins = (
                    db.query(User)
                    .filter(User.is_admin.is_(True), User.is_active.is_(True))
                    .count()
                )
            self.assertGreaterEqual(
                active_admins,
                1,
                f"Concurrent mutual demotion left 0 active admins (statuses: {s1}, {s2})",
            )

        # 2. Ensure both are active admins again, then test concurrent mutual DELETE
        with self.SessionLocal() as db:
            for uid in (self.admin_user_id, admin2_id):
                u = db.get(User, uid)
                assert u is not None
                u.is_admin = True
                u.is_active = True
            db.commit()

        del_barrier = threading.Barrier(2)

        def _delete(target_id: int, headers: dict[str, str]) -> int:
            client = TestClient(app)
            del_barrier.wait()
            return client.delete(f"/api/officers/{target_id}", headers=headers).status_code

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            fut1 = pool.submit(_delete, admin2_id, self.admin_headers)
            fut2 = pool.submit(_delete, self.admin_user_id, admin2_headers)
            d1, d2 = fut1.result(), fut2.result()

        self.assertNotIn(500, (d1, d2))
        with self.SessionLocal() as db:
            active_admins = (
                db.query(User)
                .filter(User.is_admin.is_(True), User.is_active.is_(True))
                .count()
            )
        self.assertGreaterEqual(
            active_admins,
            1,
            f"Concurrent mutual delete left 0 active admins (statuses: {d1}, {d2})",
        )

    def test_non_admin_officer_retains_full_operational_access(self) -> None:
        for path in (
            "/api/expenses/cash-flow",
            "/api/expenses/vouchers",
            "/api/delegates",
            "/api/churches",
        ):
            resp = self.client.get(path, headers=self.officer_headers)
            self.assertEqual(resp.status_code, 200, f"GET {path} failed: {resp.text}")


class TestDelegateListSortAndSummary(SidlakApiTestCase):
    def test_sort_and_summary_cover_all_filtered_rows(self) -> None:
        self._create_delegate(first_name="Zed", last_name="Alpha", age=40, role="pastor", amount_paid=750.0)
        self._create_delegate(first_name="Amy", last_name="Zulu", age=12, amount_paid=0.0)
        self._create_delegate(first_name="Bob", last_name="Mike", age=25, amount_paid=750.0)

        resp = self.client.get(
            "/api/delegates?sort_by=age&order=asc&page_size=2", headers=self.officer_headers
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        self.assertEqual([d["age"] for d in data["items"]], [12, 25])
        self.assertEqual(data["total"], 3)
        self.assertEqual(data["summary"], {"pastors": 1, "pk": 0, "no_fee": 2, "food_included": 3, "food_excluded": 0})

        by_name = self.client.get("/api/delegates?sort_by=name", headers=self.officer_headers).json()
        self.assertEqual([d["last_name"] for d in by_name["items"]], ["Alpha", "Mike", "Zulu"])

        bad = self.client.get("/api/delegates?sort_by=password", headers=self.officer_headers)
        self.assertEqual(bad.status_code, 422)


class TestRegistrationCategories(SidlakApiTestCase):
    def _payload(self, **extra) -> dict:
        return {
            "first_name": "Cat",
            "last_name": "Tester",
            "age": 20,
            "role": "delegate",
            "registration_type": "onsite",
            "zone_id": self.zone_id,
            "circuit_id": self.circuit_id,
            "church_id": self.church_id,
            "amount_paid": 750.0,
            **extra,
        }

    def test_category_ranges_are_enforced_on_create(self) -> None:
        cases = [
            ("youth", 12, 201), ("youth", 19, 201), ("youth", 11, 422), ("youth", 20, 422),
            ("college", 17, 422), ("college", 18, 201), ("college", 24, 201), ("college", 25, 422),
            ("young_adult", 24, 422), ("young_adult", 25, 201), ("young_adult", 60, 201),
            ("pk", 11, 422), ("pk", 39, 201), ("pk", 40, 422),
        ]
        for i, (category, age, expected) in enumerate(cases):
            resp = self.client.post(
                "/api/delegates",
                json=self._payload(first_name=f"C{i}", category=category, age=age),
                headers=self.officer_headers,
            )
            self.assertEqual(resp.status_code, expected, (category, age, resp.text))

    def test_pk_category_and_pk_flag_stay_in_sync(self) -> None:
        by_category = self.client.post(
            "/api/delegates", json=self._payload(first_name="A", category="pk", age=15),
            headers=self.officer_headers,
        ).json()
        self.assertTrue(by_category["is_pk"])
        self.assertEqual(by_category["category"], "pk")

        by_flag = self.client.post(
            "/api/delegates", json=self._payload(first_name="B", is_pk=True),
            headers=self.officer_headers,
        ).json()
        self.assertEqual(by_flag["category"], "pk")

        unticked = self.client.put(
            f"/api/delegates/{by_category['id']}", json={"is_pk": False},
            headers=self.officer_headers,
        ).json()
        self.assertFalse(unticked["is_pk"])
        self.assertIsNone(unticked["category"])

    def test_unknown_category_is_rejected_and_blank_is_allowed(self) -> None:
        bad = self.client.post(
            "/api/delegates", json=self._payload(category="seniors"), headers=self.officer_headers
        )
        self.assertEqual(bad.status_code, 422)
        blank = self.client.post(
            "/api/delegates", json=self._payload(first_name="Blank", category=""),
            headers=self.officer_headers,
        )
        self.assertEqual(blank.status_code, 201, blank.text)
        self.assertIsNone(blank.json()["category"])

    def test_update_rechecks_age_against_category(self) -> None:
        created = self.client.post(
            "/api/delegates", json=self._payload(category="college", age=20),
            headers=self.officer_headers,
        ).json()
        too_old = self.client.put(
            f"/api/delegates/{created['id']}", json={"age": 30}, headers=self.officer_headers
        )
        self.assertEqual(too_old.status_code, 422, too_old.text)
        moved = self.client.put(
            f"/api/delegates/{created['id']}", json={"age": 30, "category": "young_adult"},
            headers=self.officer_headers,
        )
        self.assertEqual(moved.status_code, 200, moved.text)
        self.assertEqual(moved.json()["category"], "young_adult")

    def test_public_prereg_carries_category_through_approval_and_filter(self) -> None:
        form = {
            "first_name": "Maria", "last_name": "Reyes", "age": "19", "role": "delegate",
            "zone_id": str(self.zone_id), "circuit_id": str(self.circuit_id),
            "church_id": str(self.church_id), "reference_number": "GCASH-1",
        }
        out_of_range = self.client.post(
            "/api/public/pre-registrations", data={**form, "category": "college", "age": "30"}
        )
        self.assertEqual(out_of_range.status_code, 422, out_of_range.text)

        ok = self.client.post("/api/public/pre-registrations", data={**form, "category": "youth"})
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["category"], "youth")

        approved = self.client.post(
            f"/api/pre-registrations/{ok.json()['id']}/approve", headers=self.officer_headers
        )
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(approved.json()["delegate"]["category"], "youth")

        listing = self.client.get("/api/delegates?category=youth", headers=self.officer_headers).json()
        self.assertEqual(listing["total"], 1)
        none = self.client.get("/api/delegates?category=college", headers=self.officer_headers).json()
        self.assertEqual(none["total"], 0)
        bad = self.client.get("/api/delegates?category=nope", headers=self.officer_headers)
        self.assertEqual(bad.status_code, 400)

    def test_age_is_optional_for_csv_import_and_approval(self) -> None:
        with self.SessionLocal() as db:
            church_name = db.get(Church, self.church_id).church_name
        csv_text = (
            "last_name,first_name,age,category,church_name,reference_number\n"
            f"Noage,Nina,,youth,{church_name},REF-1\n"
            f"Badage,Ben,abc,,{church_name},REF-2\n"
        )
        imported = self.client.post(
            "/api/pre-registrations/import-csv",
            files={"file": ("p.csv", csv_text.encode(), "text/csv")},
            headers=self.admin_headers,
        )
        self.assertEqual(imported.status_code, 200, imported.text)
        items = self.client.get("/api/pre-registrations", headers=self.admin_headers).json()
        rows = items["items"] if isinstance(items, dict) else items
        self.assertEqual([r["last_name"] for r in rows], ["Noage"])
        self.assertIsNone(rows[0]["age"])
        self.assertEqual(rows[0]["age_category"], "Unknown")

        approved = self.client.post(
            f"/api/pre-registrations/{rows[0]['id']}/approve", headers=self.admin_headers
        )
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertIsNone(approved.json()["delegate"]["age"])
        for url in ("/api/analytics/overview", "/api/analytics/age-chart", "/api/delegates/export/xlsx"):
            resp = self.client.get(url, headers=self.admin_headers)
            self.assertEqual(resp.status_code, 200, (url, resp.text))

    def test_pending_pre_registrations_are_not_counted_as_collected(self) -> None:
        self._create_delegate(first_name="Paid", last_name="Onsite", amount_paid=750.0)
        resp = self.client.post(
            "/api/public/pre-registrations",
            data={
                "first_name": "Wait", "last_name": "Ing", "age": "19", "role": "delegate",
                "category": "youth", "reference_number": "R-9", "amount_paid": "720",
                "zone_id": str(self.zone_id), "circuit_id": str(self.circuit_id),
                "church_id": str(self.church_id),
            },
        )
        self.assertEqual(resp.status_code, 201, resp.text)

        overview = self.client.get("/api/analytics/overview", headers=self.admin_headers).json()
        self.assertEqual(overview["prereg_pending_amount_total"], 720.0)
        self.assertEqual(overview["grand_total_amount"], 750.0)
        self.assertEqual(sum(z["total_amount"] for z in overview["zones"]), 750.0)

        cash = self.client.get("/api/expenses/cash-flow", headers=self.admin_headers).json()
        self.assertEqual(cash["total_cash_in"], 750.0)
        self.assertEqual(cash["ending_cash_balance"], 750.0)

        for url in ("/api/expenses/summary-pdf", "/api/delegates/export/xlsx"):
            out = self.client.get(url, headers=self.admin_headers)
            self.assertEqual(out.status_code, 200, (url, out.status_code))

    def test_pastors_and_working_committee_pay_nothing(self) -> None:
        self._create_delegate(first_name="Pas", last_name="Tor", role="pastor", amount_paid=750.0)
        self._create_delegate(first_name="Com", last_name="Mittee", role="working committee")
        self._create_delegate(first_name="Paid", last_name="Onsite", amount_paid=750.0)
        overview = self.client.get("/api/analytics/overview", headers=self.admin_headers).json()
        self.assertEqual(overview["grand_total_amount"], 750.0)

    def test_delegate_without_age_can_still_be_edited(self) -> None:
        created = self._create_delegate(first_name="No", last_name="Age", age=None)
        resp = self.client.put(
            f"/api/delegates/{created['id']}",
            json={"age": None, "amount_paid": 720.0},
            headers=self.admin_headers,
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(resp.json()["amount_paid"], 720.0)

    def test_delegate_list_filters_by_fee(self) -> None:
        self._create_delegate(first_name="Paid", last_name="One", amount_paid=750.0)
        self._create_delegate(first_name="Pas", last_name="Tor", role="pastor")
        for flag, name in (("true", "Paid"), ("false", "Pas")):
            resp = self.client.get(f"/api/delegates?has_fee={flag}", headers=self.admin_headers)
            self.assertEqual([d["first_name"] for d in resp.json()["items"]], [name])
        overview = self.client.get("/api/analytics/overview", headers=self.admin_headers).json()
        self.assertEqual(overview["no_fee_count"], 1)

    def test_public_form_still_requires_age(self) -> None:
        resp = self.client.post(
            "/api/public/pre-registrations",
            data={
                "first_name": "A", "last_name": "B", "role": "delegate", "reference_number": "R",
                "zone_id": str(self.zone_id), "circuit_id": str(self.circuit_id),
                "church_id": str(self.church_id),
            },
        )
        self.assertEqual(resp.status_code, 422, resp.text)

    def test_migration_adds_category_columns_to_existing_tables(self) -> None:
        insp = inspect(self.engine)
        self.assertIn("category", {c["name"] for c in insp.get_columns("delegates")})
        self.assertIn("category", {c["name"] for c in insp.get_columns("pre_registrations")})


if __name__ == "__main__":
    unittest.main()

