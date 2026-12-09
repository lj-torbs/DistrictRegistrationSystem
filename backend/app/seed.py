"""Idempotent database seeder for NEMD hierarchy, default admins, and sample delegates."""

import logging
import os

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import ADMIN_PASSWORD, ADMIN_USERNAME, IS_LOCAL_SQLITE
from app.models import (
    BudgetCategory,
    Church,
    Circuit,
    Delegate,
    EventSettings,
    PreRegistration,
    User,
    Zone,
)

logger = logging.getLogger(__name__)

# Complete NEMD Hierarchy ported verbatim from original DatabaseSeeder.php
# 4 Zones, 10 Circuits/Clusters, 143 Churches
NEMD_HIERARCHY: list[tuple[str, list[tuple[str, list[str]]]]] = [
    (
        "Zone 1",
        [
            (
                "Mt. Olives",
                [
                    "Tagum Alliance Gospel Church",
                    "Campo 4 Alliance Gospel Church",
                    "Kapalong Alliance Gospel Church",
                    "New Corella Alliance Church",
                    "Mesaoy Alliance Church",
                    "San Juan Alliance Church",
                    "La Filipina Alliance Church",
                    "Magdum Alliance Gospel Church",
                    "Maco Alliance Gospel Church",
                    "PCAC (Palm City Alliance Church)",
                    "Limbaan Alliance Gospel Church",
                    "Apokon Alliance Church",
                    "Pindasan Alliance Church",
                    "San Isidro Alliance Church (Mt. Olives)",
                    "New Bohol Alliance Church",
                    "Tagum EFFC Alliance Church",
                    "Amazing Grace Alliance Church (Liboganon)",
                    "Laak Alliance Church",
                    "Dujali Alliance Church",
                    "Sawata Alliance Church",
                    "Binasbas Alliance Church",
                    "Dujali Alliance Church (Mt. Olives)",
                    "Talaingod Alliance Church",
                    "Anibongan Alliance Church",
                    "Asuncion Alliance Church",
                ],
            ),
            (
                "Mt. Zion",
                [
                    "Pantukan Alliance Church",
                    "San Vicente Alliance Church (Mt. Zion)",
                    "Mati Alliance Gospel Church",
                    "Pugad Lawin Alliance Church",
                    "Tagugpo Alliance Church",
                    "Lupon Alliance Church",
                    "Catumbal Alliance Church",
                    "Banaybanay Alliance Gospel Church",
                    "San Ignacio Alliance Church",
                    "Tibanban Alliance Gospel Church",
                ],
            ),
            (
                "Mt. Carmel",
                [
                    "Santo Tomas Alliance Gospel Church",
                    "Homeland Alliance Gospel Church",
                    "Salvacion Alliance Gospel Church",
                    "Carmen Alliance Gospel Church",
                    "Sto. Niño Alliance Gospel Church",
                    "Maduao Alliance Gospel Church",
                    "Gredu Alliance Gospel Church",
                    "Cebulano Alliance Gospel Church",
                    "Southern Davao Alliance Gospel Church",
                    "Rilis Alliance Gospel Church",
                    "Little Panay Alliance Gospel Church",
                    "San Isidro Alliance Gospel Church (Mt. Carmel)",
                    "Panabo Compassion and Missionary Alliance Fellowship",
                    "San Marcos Alliance Church",
                ],
            ),
        ],
    ),
    (
        "Zone 2",
        [
            (
                "Exodus",
                [
                    "New Bataan Alliance Church",
                    "Cogonon Alliance Church",
                    "Tambolibid Alliance Church",
                    "Magcagong Alliance Church",
                    "Nabunturan Alliance Church",
                    "Montevista Alliance Church",
                    "Compostela Alliance Church",
                    "Andap Alliance Church",
                    "San Vicente Alliance Church (Exodus)",
                    "Cabidianan Alliance Church",
                    "Matilo Alliance Church",
                    "New Katipunan Alliance Church",
                    "Libasan Alliance Church",
                    "Linda Alliance Church",
                    "Maragusan Alliance Church",
                    "Cagan Alliance Church",
                    "Baklog Alliance Church",
                    "Prosperidad Alliance Church",
                    "New Alegria Alliance Church",
                ],
            ),
            (
                "Genesis",
                [
                    "Paloc Alliance Church",
                    "Manangcol Alliance Church",
                    "Malamodao Alliance Church",
                    "Basag Alliance Church",
                    "Panibasan Alliance Church",
                    "Andili Alliance Church",
                    "Mipangi Main Alliance Church",
                    "Mipangi Center Alliance Church",
                    "Mawab Alliance Church",
                ],
            ),
        ],
    ),
    (
        "Zone 3",
        [
            (
                "Mt. Moriah",
                [
                    "Monkayo Alliance Gospel Church",
                    "Christian Fellowship of Monkayo",
                    "Pasian Alliance Church",
                    "Baylo Alliance Gospel Church",
                    "Union Alliance Church",
                    "Upper Buay Alliance Church",
                    "Mountain Faith Alliance Church",
                    "Tubo-Tubo Alliance Church",
                    "Naboc Alliance Church",
                    "Lagab Alliance Church",
                    "Olaycon Alliance Church",
                    "Banlag Alliance Church",
                    "Haguimitan Alliance Church",
                    "Mountain Top Alliance Church",
                    "Casoon Alliance Church",
                    "Cabangkalan Alliance Church",
                    "Nursery Alliance Church",
                    "Anagase Alliance Church",
                    "Sapdan Alliance Church",
                    "Calinogan Alliance Church",
                    "San Isidro Alliance Church (Mt. Moriah)",
                    "Santa Monica Alliance Church",
                    "Magaad Alliance Church (Mt. Moriah)",
                    "Cambaoto Alliance Church",
                ],
            ),
            (
                "Mt. Horeb",
                [
                    "Langkilaan Alliance Church",
                    "Pulang Lupa Alliance Church",
                    "Trento Alliance Church",
                    "Bunawan Alliance Church",
                    "Sta. Josefa Alliance Church",
                    "La Fortuna Alliance Church",
                    "Living Fountain Alliance Church (Loreto)",
                    "Bayugan 3 Alliance Church",
                    "Salvacion Proper Alliance Church",
                    "Salvacion Gate Alliance Church",
                    "Sikahoy Alliance Church",
                    "Mangagoy Alliance Church",
                    "Bislig Alliance Church",
                    "Tagbina Alliance Church",
                    "Magaad Alliance Church (Mt. Horeb)",
                    "Tudela Alliance Church",
                    "San Isidro Alliance Church (Mt. Horeb)",
                    "Kapatungan Alliance Church",
                    "Cahian Alliance Church",
                    "Binucayan Alliance Church",
                    "Sayon Alliance Church",
                ],
            ),
        ],
    ),
    (
        "Zone 4",
        [
            (
                "Judea",
                [
                    "Bah Bah Alliance Church",
                    "Sibagat Alliance Church",
                    "Bayugan City Alliance Church",
                    "Desamparados Alliance Evangelical Church",
                    "Marbon Alliance Church",
                    "San Francisco Alliance Church",
                    "Barobo Alliance Fellowship Center",
                ],
            ),
            (
                "Jerusalem",
                [
                    "Tandag City Alliance Church",
                    "Madrid Christian Alliance Fellowship",
                    "Mabuhay Alliance Church",
                    "Panaosawon Alliance Church",
                ],
            ),
            (
                "Samaria",
                [
                    "Butuan City Alliance Church",
                    "Butuan Alliance Fellowship",
                    "Baan Alliance Church",
                    "Cabadbaran Christian and Missionary Alliance Church, Inc.",
                    "Talo-ao Alliance Church",
                    "Honrado Alliance Church",
                    "Mainit Alliance Church",
                    "Surigao City Alliance Fellowship",
                    "Socorro Alliance Church",
                    "Cabcabon Alliance Church",
                ],
            ),
        ],
    ),
]

DEFAULT_USERS: list[tuple[str, str, str]] = [
    ("NEMD Admin", "torbuloloy", "ljgwapo"),
]

DEFAULT_BUDGET_CATEGORIES: list[tuple[str, float, int]] = [
    ("HONORARIUM", 39000.0, 1),
    ("SUPPLIES", 6000.0, 2),
    ("FOOD", 252000.0, 3),
    ("MEDICINE/HEALTH", 0.0, 4),
    ("FUEL", 0.0, 5),
    ("MISC", 50000.0, 6),
    ("RENTAL", 40000.0, 7),
    ("PRIZES", 19500.0, 8),
    ("OBLIGATIONS", 25000.0, 9),
]

LEGACY_DEMO_EMAILS: tuple[str, ...] = (
    "admin@nemd.org",
    "test@example.com",
)

# 12 realistic sample delegates covering all 4 zones, all 5 roles, PK=True/False, all 4 age categories
SAMPLE_DELEGATES: list[dict] = [
    {
        "last_name": "Dela Cruz",
        "first_name": "Juan",
        "middle_name": "Santos",
        "suffix": "",
        "nickname": "Juan",
        "age": 19,
        "role": "delegate",
        "is_pk": False,
        "concerns": "NA",
        "church_name": "Tagum Alliance Gospel Church",
    },
    {
        "last_name": "Bautista",
        "first_name": "Hannah",
        "middle_name": "Grace",
        "suffix": "",
        "nickname": "Han",
        "age": 16,
        "role": "delegate",
        "is_pk": True,
        "concerns": "NA",
        "church_name": "Tagum Alliance Gospel Church",
    },
    {
        "last_name": "Mendoza",
        "first_name": "Ricardo",
        "middle_name": "Villanueva",
        "suffix": "Sr.",
        "nickname": "Ptr. Ric",
        "age": 42,
        "role": "pastor",
        "is_pk": False,
        "concerns": "Low sodium diet",
        "church_name": "Mati Alliance Gospel Church",
    },
    {
        "last_name": "Ramos",
        "first_name": "Kyla",
        "middle_name": "Mae",
        "suffix": "",
        "nickname": "Ky",
        "age": 22,
        "role": "working committee",
        "is_pk": True,
        "concerns": "Registration desk team",
        "church_name": "Santo Tomas Alliance Gospel Church",
    },
    {
        "last_name": "Navarro",
        "first_name": "Daniel",
        "middle_name": "Cruz",
        "suffix": "",
        "nickname": "Dan",
        "age": 11,
        "role": "delegate",
        "is_pk": True,
        "concerns": "Accompanied by guardian",
        "church_name": "Nabunturan Alliance Church",
    },
    {
        "last_name": "Aquino",
        "first_name": "Marites",
        "middle_name": "Lopez",
        "suffix": "",
        "nickname": "Tita Tess",
        "age": 38,
        "role": "guardian",
        "is_pk": False,
        "concerns": "Chaperone for Zone 2 youth",
        "church_name": "Nabunturan Alliance Church",
    },
    {
        "last_name": "Salazar",
        "first_name": "Jomar",
        "middle_name": "Pascual",
        "suffix": "",
        "nickname": "Jom",
        "age": 27,
        "role": "driver",
        "is_pk": False,
        "concerns": "Van shuttle assigned",
        "church_name": "Mawab Alliance Church",
    },
    {
        "last_name": "Villanueva",
        "first_name": "Faith",
        "middle_name": "Joy",
        "suffix": "",
        "nickname": "Faith",
        "age": 15,
        "role": "delegate",
        "is_pk": False,
        "concerns": "NA",
        "church_name": "Monkayo Alliance Gospel Church",
    },
    {
        "last_name": "Torres",
        "first_name": "Joshua",
        "middle_name": "David",
        "suffix": "Jr.",
        "nickname": "Josh",
        "age": 24,
        "role": "working committee",
        "is_pk": False,
        "concerns": "Media & technical crew",
        "church_name": "Bislig Alliance Church",
    },
    {
        "last_name": "Castillo",
        "first_name": "Elena",
        "middle_name": "Marie",
        "suffix": "",
        "nickname": "Len",
        "age": 34,
        "role": "pastor",
        "is_pk": False,
        "concerns": "NA",
        "church_name": "Bayugan City Alliance Church",
    },
    {
        "last_name": "Fernandez",
        "first_name": "Caleb",
        "middle_name": "Paul",
        "suffix": "",
        "nickname": "Cal",
        "age": 18,
        "role": "delegate",
        "is_pk": True,
        "concerns": "NA",
        "church_name": "Tandag City Alliance Church",
    },
    {
        "last_name": "Garcia",
        "first_name": "Sophia",
        "middle_name": "Anne",
        "suffix": "",
        "nickname": "Soph",
        "age": 20,
        "role": "delegate",
        "is_pk": False,
        "concerns": "Seafood allergy",
        "church_name": "Butuan City Alliance Church",
    },
]


def get_or_create_event_settings(db: Session) -> EventSettings:
    """Return the singleton EventSettings row, creating defaults if missing."""
    settings = db.scalar(select(EventSettings).order_by(EventSettings.id.asc()).limit(1))
    if settings is None:
        settings = EventSettings(
            event_name="SIDLAK 2026",
            event_tagline="Radiating Christ's Light in Every Season",
            pre_reg_fee=720.0,
            onsite_fee=750.0,
            church_contribution_fee=0.0,
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)
        logger.info(
            "Seeded default EventSettings (pre_reg_fee=%.2f, onsite_fee=%.2f).",
            settings.pre_reg_fee,
            settings.onsite_fee,
        )
    return settings


def seed_budget_categories(db: Session) -> None:
    """Idempotently seed the 9 default budget categories without overwriting edited allocations."""
    existing_names = {
        name.strip().upper()
        for name in db.scalars(select(func.upper(BudgetCategory.name))).all()
        if name
    }
    created = 0
    for name, default_amount, sort_order in DEFAULT_BUDGET_CATEGORIES:
        if name.upper() not in existing_names:
            db.add(
                BudgetCategory(
                    name=name,
                    allocated_amount=default_amount,
                    sort_order=sort_order,
                )
            )
            existing_names.add(name.upper())
            created += 1
    if created:
        db.commit()
        logger.info("Seeded %d default budget category(ies).", created)


def ensure_budget_categories_seeded(db: Session) -> None:
    """Ensure budget categories are seeded even in isolated DB sessions without app lifespan."""
    count = db.scalar(select(func.count(BudgetCategory.id))) or 0
    if count < len(DEFAULT_BUDGET_CATEGORIES):
        seed_budget_categories(db)


def sync_zone4_hierarchy(db: Session) -> None:
    """Idempotently rename Zone 4 circuits (Judea/Jerusalem/Samaria) and sync church names."""
    zone4 = db.scalar(select(Zone).where(func.lower(Zone.zone_name) == "zone 4"))
    if zone4 is None:
        return

    circuit_renames = {
        "cluster 1: agusan sur churches": "Judea",
        "cluster 2": "Jerusalem",
        "cluster 3: agusan norte/surigao norte churches": "Samaria",
    }
    church_renames = {
        "bahbah alliance church": "Bah Bah Alliance Church",
        "desamparados alliance church": "Desamparados Alliance Evangelical Church",
        "barobo alliance fellowship": "Barobo Alliance Fellowship Center",
        "madrid alliance church": "Madrid Christian Alliance Fellowship",
        "cabadbaran city christian and missionary alliance church": "Cabadbaran Christian and Missionary Alliance Church, Inc.",
        "surigao city alliance church": "Surigao City Alliance Fellowship",
    }

    target_circuits: dict[str, list[str]] = dict(
        next((circuits for zname, circuits in NEMD_HIERARCHY if zname == "Zone 4"), [])
    )
    if not target_circuits:
        return

    existing_circuits = db.scalars(select(Circuit).where(Circuit.zone_id == zone4.id)).all()
    changed = False

    # 1. Rename old Cluster circuits to Judea / Jerusalem / Samaria
    by_lower_name = {c.circuit_name.strip().lower(): c for c in existing_circuits}
    for old_lower, new_name in circuit_renames.items():
        if old_lower in by_lower_name and new_name.lower() not in by_lower_name:
            circ = by_lower_name.pop(old_lower)
            circ.circuit_name = new_name
            by_lower_name[new_name.lower()] = circ
            changed = True

    # 2. Ensure target circuits and their exact churches exist
    for circ_name, church_names in target_circuits.items():
        circ = by_lower_name.get(circ_name.lower())
        if circ is None:
            circ = Circuit(circuit_name=circ_name, zone_id=zone4.id)
            db.add(circ)
            db.flush()
            by_lower_name[circ_name.lower()] = circ
            changed = True

        existing_churches = db.scalars(select(Church).where(Church.circuit_id == circ.id)).all()
        ch_by_lower = {ch.church_name.strip().lower(): ch for ch in existing_churches}

        for old_ch_lower, new_ch_name in church_renames.items():
            if old_ch_lower in ch_by_lower and new_ch_name.lower() not in ch_by_lower:
                ch = ch_by_lower.pop(old_ch_lower)
                ch.church_name = new_ch_name
                ch_by_lower[new_ch_name.lower()] = ch
                changed = True

        target_lower_set = {name.lower() for name in church_names}
        for target_name in church_names:
            if target_name.lower() not in ch_by_lower:
                new_ch = Church(church_name=target_name, circuit_id=circ.id)
                db.add(new_ch)
                ch_by_lower[target_name.lower()] = new_ch
                changed = True

        # Safely remove obsolete placeholder churches only if they have zero delegates & zero pre-regs
        for ch_lower, ch in list(ch_by_lower.items()):
            if ch_lower not in target_lower_set:
                del_cnt = db.scalar(select(func.count(Delegate.id)).where(Delegate.church_id == ch.id)) or 0
                pre_cnt = (
                    db.scalar(select(func.count(PreRegistration.id)).where(PreRegistration.church_id == ch.id))
                    or 0
                )
                if del_cnt == 0 and pre_cnt == 0:
                    db.delete(ch)
                    changed = True

    if changed:
        db.commit()
        logger.info("Synced Zone 4 circuits (Judea, Jerusalem, Samaria) and church lists.")


def seed_database(db: Session) -> None:
    """Idempotently sync admin user, remove legacy demo users, and seed NEMD hierarchy."""
    get_or_create_event_settings(db)
    seed_budget_categories(db)

    # Remove legacy demo accounts if they exist from initial seeding
    legacy_users = db.scalars(
        select(User).where(func.lower(User.email).in_(LEGACY_DEMO_EMAILS))
    ).all()
    if legacy_users:
        for legacy in legacy_users:
            db.delete(legacy)
        db.commit()
        logger.info("Removed %d legacy demo user(s).", len(legacy_users))

    # Ensure primary admin account(s) exist
    created_users = 0
    bootstrap_users = list(DEFAULT_USERS) if IS_LOCAL_SQLITE else []
    if ADMIN_USERNAME and ADMIN_PASSWORD:
        bootstrap_users = [("NEMD Admin", ADMIN_USERNAME, ADMIN_PASSWORD)]
    for name, username, plain_password in bootstrap_users:
        existing = db.scalar(select(User).where(func.lower(User.email) == username.lower()))
        if existing is None:
            db.add(
                User(
                    name=name,
                    email=username.lower(),
                    password_hash=hash_password(plain_password),
                    is_admin=True,
                    is_active=True,
                    can_view_finance=True,
                    role_label="System Admin",
                )
            )
            created_users += 1
    if created_users:
        db.commit()
        logger.info("Seeded %d default admin user(s).", created_users)

    # Guarded promotion of existing bootstrap/legacy admin rows when zero active admins exist
    has_active_admin = (
        db.scalar(
            select(User.id)
            .where(User.is_admin.is_(True), User.is_active.is_(True))
            .limit(1)
        )
        is not None
    )
    if not has_active_admin:
        admin_usernames: set[str] = {"torbuloloy"}
        if ADMIN_USERNAME:
            admin_usernames.add(ADMIN_USERNAME.lower())
        legacy_admins = db.scalars(
            select(User).where(func.lower(User.email).in_(admin_usernames))
        ).all()
        promoted = 0
        for admin_user in legacy_admins:
            admin_user.is_admin = True
            admin_user.is_active = True
            if admin_user.role_label is None:
                admin_user.role_label = "System Admin"
            promoted += 1
        if promoted:
            db.commit()
            logger.info("Promoted %d existing user(s) to active administrator.", promoted)

    zones_count = db.scalar(select(func.count(Zone.id))) or 0
    seeded_hierarchy_now = False
    if zones_count == 0:
        total_circuits = 0
        total_churches = 0
        for zone_name, circuits in NEMD_HIERARCHY:
            zone = Zone(zone_name=zone_name)
            db.add(zone)
            db.flush()

            for circuit_name, churches in circuits:
                circuit = Circuit(circuit_name=circuit_name, zone_id=zone.id)
                db.add(circuit)
                db.flush()
                total_circuits += 1

                for church_name in churches:
                    db.add(Church(church_name=church_name, circuit_id=circuit.id))
                    total_churches += 1

        db.commit()
        seeded_hierarchy_now = True
        logger.info(
            "Seeded NEMD hierarchy: %d zones, %d circuits, %d churches.",
            len(NEMD_HIERARCHY),
            total_circuits,
            total_churches,
        )

    sync_zone4_hierarchy(db)

    seed_samples = os.getenv("SEED_SAMPLE_DELEGATES", "false").strip().lower() in ("1", "true", "yes")
    delegates_count = db.scalar(select(func.count(Delegate.id))) or 0
    if seed_samples and delegates_count == 0 and (seeded_hierarchy_now or zones_count > 0):
        churches_by_name: dict[str, Church] = {
            c.church_name: c
            for c in db.scalars(select(Church)).all()
        }
        created_count = 0
        for item in SAMPLE_DELEGATES:
            church = churches_by_name.get(item["church_name"])
            if not church:
                continue
            circuit = db.get(Circuit, church.circuit_id)
            if not circuit:
                continue
            db.add(
                Delegate(
                    last_name=item["last_name"],
                    first_name=item["first_name"],
                    middle_name=item["middle_name"],
                    suffix=item["suffix"],
                    nickname=item["nickname"],
                    age=item["age"],
                    role=item["role"],
                    is_pk=item["is_pk"],
                    concerns=item["concerns"],
                    zone_id=circuit.zone_id,
                    circuit_id=circuit.id,
                    church_id=church.id,
                )
            )
            created_count += 1
        db.commit()
        logger.info("Seeded %d sample delegates.", created_count)
