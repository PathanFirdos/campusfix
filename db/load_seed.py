"""Load the fake demo data from data/*.csv into PostgreSQL.

Usage (from the campusfix folder, with the database running):
    python db/load_seed.py            # only if the database is empty
    python db/load_seed.py --reset    # deletes org_chart, categories, users and complaints first

Needs:  pip install psycopg2-binary bcrypt python-dotenv
"""
import csv
import os
import sys
from pathlib import Path

import bcrypt
import psycopg2
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
DB_URL = os.getenv("DATABASE_URL", "postgresql://campusfix:campusfix@localhost:5432/campusfix")
DEMO_PASSWORD = "Demo@1234"
DEPARTMENTS = ["CSE", "IT", "ENTC"]
FACULTY_ROLES = {"Director", "Principal", "Dean Academics", "HOD", "Lab In-charge",
                 "Class Teacher", "Faculty", "Training and Placement Head"}


def read_csv(name):
    # utf-8-sig: the CSV files have a BOM so that Excel shows Hindi and Marathi correctly
    with open(ROOT / "data" / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def access_role(role):
    if role in ("Principal", "Director"):  # the Director decides what concerns the Principal
        return "super_admin"
    if role in ("Registrar", "Admin Officer"):
        return "admin"
    return "handler"


def main():
    reset = "--reset" in sys.argv
    org = read_csv("org_chart.csv")
    cats = read_csv("categories.csv")
    pw_hash = bcrypt.hashpw(DEMO_PASSWORD.encode(), bcrypt.gensalt()).decode()

    conn = psycopg2.connect(DB_URL)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM org_chart")
            if cur.fetchone()[0] > 0:
                if not reset:
                    print("The database already has data. Run with --reset to delete it and load again.")
                    return
                cur.execute("TRUNCATE org_chart, categories, users, complaints, duplicate_groups "
                            "RESTART IDENTITY CASCADE")

            # org chart: insert all rows first, then set reports_to_id
            for r in org:
                cur.execute("INSERT INTO org_chart (id, name, role, department) VALUES (%s, %s, %s, %s)",
                            (int(r["id"]), r["name"], r["role"], r["department"]))
            for r in org:
                if r["reports_to_id"]:
                    cur.execute("UPDATE org_chart SET reports_to_id = %s WHERE id = %s",
                                (int(r["reports_to_id"]), int(r["id"])))
            cur.execute("SELECT setval(pg_get_serial_sequence('org_chart', 'id'), (SELECT max(id) FROM org_chart))")

            # categories
            for c in cats:
                cur.execute(
                    "INSERT INTO categories (category_code, description, complaint_type, first_handler_role, "
                    "escalation_1, escalation_2, deadline_hours, anonymous_allowed) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                    (c["category_code"], c["description"], c["complaint_type"], c["first_handler_role"],
                     c["escalation_1"], c["escalation_2"], int(c["deadline_hours"]),
                     c["anonymous_allowed"].strip().lower() == "yes"))

            # demo handlers: one user per org chart person
            for r in org:
                user_type = "faculty" if r["role"] in FACULTY_ROLES else "staff"
                cur.execute(
                    "INSERT INTO users (name, email, password_hash, user_type, department, org_id, access_role) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                    (r["name"], f"org{r['id']}@demo.edu", pw_hash, user_type, r["department"],
                     int(r["id"]), access_role(r["role"])))

            # demo students: 3 per department
            for dept in DEPARTMENTS:
                for n in range(1, 4):
                    cur.execute(
                        "INSERT INTO users (name, email, password_hash, user_type, department, access_role) "
                        "VALUES (%s, %s, %s, 'student', %s, 'user')",
                        (f"Demo Student {dept} {n}", f"s{n}.{dept.lower()}@demo.edu", pw_hash, dept))

        with conn.cursor() as cur:
            for table in ("org_chart", "categories", "users"):
                cur.execute(f"SELECT count(*) FROM {table}")
                print(f"{table}: {cur.fetchone()[0]} rows")
        print(f"Done. All demo users have the password: {DEMO_PASSWORD}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
