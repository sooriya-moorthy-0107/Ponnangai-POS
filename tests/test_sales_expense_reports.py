import os
import sys
import pytest
from datetime import datetime, timedelta, time
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
os.environ["DATABASE_URL"] = "sqlite:///./test.db"
os.environ["PRODUCTION"] = "False"

from main import app
from app.models.database import SessionLocal
from app.models.domain import User, Product, Bill, BillItem, CashTransaction
from app.core.security import pwd_context
from app.utils.timezone import get_ist_now
import app.api.routes.reports as reports_module

client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_db():
    db = SessionLocal()
    # Create or get admin user
    admin = db.query(User).filter(User.username == "test_admin_rep").first()
    if not admin:
        admin = User(username="test_admin_rep", password="fake", role="Admin")
        db.add(admin)
        db.commit()
        db.refresh(admin)

    # Create test shops
    sk1 = db.query(User).filter(User.username == "test_shop_1").first()
    if not sk1:
        sk1 = User(username="test_shop_1", password="fake", role="Shopkeeper")
        db.add(sk1)
        db.commit()
        db.refresh(sk1)

    sk2 = db.query(User).filter(User.username == "test_shop_2").first()
    if not sk2:
        sk2 = User(username="test_shop_2", password="fake", role="Shopkeeper")
        db.add(sk2)
        db.commit()
        db.refresh(sk2)

    def cleanup_test_data():
        db.query(CashTransaction).filter(CashTransaction.shopkeeper_id.in_([sk1.id, sk2.id])).delete(synchronize_session=False)
        bills_to_del = db.query(Bill.id).filter(Bill.cashier_id.in_([sk1.id, sk2.id])).all()
        bill_ids = [b[0] for b in bills_to_del]
        if bill_ids:
            db.query(BillItem).filter(BillItem.bill_id.in_(bill_ids)).delete(synchronize_session=False)
            db.query(Bill).filter(Bill.id.in_(bill_ids)).delete(synchronize_session=False)
        db.commit()

    cleanup_test_data()

    # Create a test product
    prod = db.query(Product).filter(Product.name == "Floorwash 1 Ltr").first()
    if not prod:
        prod = Product(name="Floorwash 1 Ltr", price=120.0, product_type="liquid", shopkeeper_id=sk1.id)
        db.add(prod)
        db.commit()
        db.refresh(prod)

    # Patch get_current_user in reports_module
    orig_user = reports_module.get_current_user
    reports_module.get_current_user = lambda request, db=None: admin

    yield {
        "admin": admin,
        "sk1": sk1,
        "sk2": sk2,
        "prod": prod
    }

    cleanup_test_data()
    reports_module.get_current_user = orig_user
    db.close()


def test_daily_report_with_sales_and_expenses(setup_db):
    """Verify daily report accurately calculates revenue, expenses, net profit, and itemized daily log."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    prod = setup_db["prod"]
    now = get_ist_now()
    today_str = now.strftime("%Y-%m-%d")

    try:
        # Create a bill for sk1
        bill = Bill(
            total_amount=240.0,
            final_amount=240.0,
            payment_mode="Cash",
            timestamp=now,
            cashier_id=sk1.id,
            cashier_name=sk1.username,
            is_cancelled=False
        )
        db.add(bill)
        db.commit()
        db.refresh(bill)

        bill_item = BillItem(
            bill_id=bill.id,
            product_id=prod.id,
            quantity=2.0,
            price_at_sale=120.0,
            packaging_type="bottle",
            bottle_type="1ltr",
            bottle_count=2
        )
        db.add(bill_item)

        # Create an expense transaction for sk1
        exp_tx = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=50.0,
            transaction_type="OUT",
            description="Tea and Refreshments",
            timestamp=now
        )
        db.add(exp_tx)
        db.commit()

        # Call daily report
        resp = client.get(f"/api/reports/daily?shopkeeper_id={sk1.id}&start_date={today_str}&end_date={today_str}")
        assert resp.status_code == 200
        data = resp.json()

        assert data["status"] == "success"
        assert data["total_revenue"] == 240.0
        assert data["total_expenses"] == 50.0
        assert data["net_profit"] == 190.0

        # Check expense transactions log
        exp_list = data["expense_transactions"]
        assert len(exp_list) >= 1
        found_exp = next((x for x in exp_list if x["id"] == exp_tx.id), None)
        assert found_exp is not None
        assert found_exp["amount"] == 50.0
        assert found_exp["reason"] == "Tea and Refreshments"
        assert found_exp["shop_name"] == sk1.username

        # Check daily expense summary
        daily_summary = data["daily_expense_summary"]
        assert len(daily_summary) >= 1
        day_entry = next((d for d in daily_summary if d["date"] == today_str), None)
        assert day_entry is not None
        assert day_entry["total_amount"] >= 50.0
        assert "Tea and Refreshments" in day_entry["reasons"]

    finally:
        db.close()


def test_weekly_report_multi_day_expenses(setup_db):
    """Verify weekly report properly groups multi-day expenses into a daily expense log."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    now = get_ist_now()

    day1 = now - timedelta(days=2)
    day2 = now - timedelta(days=1)
    day3 = now

    start_date = day1.strftime("%Y-%m-%d")
    end_date = day3.strftime("%Y-%m-%d")

    try:
        tx1 = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=80.0,
            transaction_type="OUT",
            description="Day 1 Cleaning Supplies",
            timestamp=day1
        )
        tx2 = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=45.0,
            transaction_type="EXPENSE",
            description="Day 2 Tea",
            timestamp=day2
        )
        tx3 = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=120.0,
            transaction_type="OUT",
            description="Day 3 Electricity repair",
            timestamp=day3
        )
        db.add_all([tx1, tx2, tx3])
        db.commit()

        resp = client.get(f"/api/reports/daily?shopkeeper_id={sk1.id}&start_date={start_date}&end_date={end_date}")
        assert resp.status_code == 200
        data = resp.json()

        assert data["status"] == "success"
        assert data["total_expenses"] >= 245.0  # 80 + 45 + 120

        # Verify daily_expense_summary has entries for day1, day2, and day3
        summary = data["daily_expense_summary"]
        dates = [d["date"] for d in summary]
        assert day1.strftime("%Y-%m-%d") in dates
        assert day2.strftime("%Y-%m-%d") in dates
        assert day3.strftime("%Y-%m-%d") in dates

        # Check transactions count
        assert len(data["expense_transactions"]) >= 3

    finally:
        db.close()


def test_consolidated_all_shops_report(setup_db):
    """Verify report supports 'all' shops and aggregates expenses and sales across shops."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    sk2 = setup_db["sk2"]
    now = get_ist_now()
    today_str = now.strftime("%Y-%m-%d")

    try:
        # Expenses for Shop 1 and Shop 2
        exp1 = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=110.0,
            transaction_type="OUT",
            description="Shop 1 Stationary",
            timestamp=now
        )
        exp2 = CashTransaction(
            shopkeeper_id=sk2.id,
            amount=220.0,
            transaction_type="OUT",
            description="Shop 2 Delivery Charge",
            timestamp=now
        )
        db.add_all([exp1, exp2])
        db.commit()

        # Query all shops
        resp = client.get(f"/api/reports/daily?shopkeeper_id=all&start_date={today_str}&end_date={today_str}")
        assert resp.status_code == 200
        data = resp.json()

        assert data["status"] == "success"
        assert data["shop_name"] == "All Shops (Consolidated)"
        assert data["total_expenses"] >= 330.0

        # Both shops should appear in the itemized expense transactions
        shop_names = [e["shop_name"] for e in data["expense_transactions"]]
        assert sk1.username in shop_names
        assert sk2.username in shop_names

    finally:
        db.close()


def test_report_with_expenses_and_zero_sales(setup_db):
    """Verify report returns full expense log even when a shop has 0 product sales."""
    db = SessionLocal()
    sk2 = setup_db["sk2"]
    now = get_ist_now()
    # Pick a date without sales
    date_str = (now - timedelta(days=20)).strftime("%Y-%m-%d")

    try:
        exp = CashTransaction(
            shopkeeper_id=sk2.id,
            amount=99.0,
            transaction_type="OUT",
            description="Shop Maintenance",
            timestamp=datetime.combine(datetime.strptime(date_str, "%Y-%m-%d").date(), time(14, 0))
        )
        db.add(exp)
        db.commit()

        resp = client.get(f"/api/reports/daily?shopkeeper_id={sk2.id}&start_date={date_str}&end_date={date_str}")
        assert resp.status_code == 200
        data = resp.json()

        assert data["status"] == "success"
        assert len(data["data"]) == 0  # No sales
        assert data["total_revenue"] == 0.0
        assert data["total_expenses"] == 99.0
        assert data["net_profit"] == -99.0
        assert len(data["expense_transactions"]) == 1
        assert data["expense_transactions"][0]["reason"] == "ShopMaintenance" or "Shop Maintenance" in data["expense_transactions"][0]["reason"]

    finally:
        db.close()


def test_sales_csv_export(setup_db):
    """Verify daily sales report CSV export."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    now = get_ist_now()
    today_str = now.strftime("%Y-%m-%d")

    try:
        resp = client.get(f"/api/reports/daily/export?shopkeeper_id={sk1.id}&start_date={today_str}&end_date={today_str}")
        assert resp.status_code == 200
        csv_text = resp.text
        assert "Revenue Breakdown" in csv_text
        assert "Cash Flow & Drawer Summary" in csv_text
    finally:
        db.close()


def test_dedicated_expense_report_endpoint(setup_db):
    """Verify dedicated GET /api/reports/expenses endpoint."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    now = get_ist_now()
    today_str = now.strftime("%Y-%m-%d")

    try:
        exp = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=65.0,
            transaction_type="OUT",
            description="Office stationery and pens",
            timestamp=now
        )
        db.add(exp)
        db.commit()

        resp = client.get(f"/api/reports/expenses?shopkeeper_id={sk1.id}&start_date={today_str}&end_date={today_str}")
        assert resp.status_code == 200
        data = resp.json()

        assert data["status"] == "success"
        assert data["shop_name"] == sk1.username
        assert data["total_expenses"] >= 65.0
        assert data["count"] >= 1
        found = next((x for x in data["data"] if x["id"] == exp.id), None)
        assert found is not None
        assert found["reason"] == "Office stationery and pens"
        assert found["amount"] == 65.0
    finally:
        db.close()


def test_dedicated_expense_csv_export(setup_db):
    """Verify dedicated GET /api/reports/expenses/export CSV export."""
    db = SessionLocal()
    sk1 = setup_db["sk1"]
    now = get_ist_now()
    today_str = now.strftime("%Y-%m-%d")

    try:
        exp = CashTransaction(
            shopkeeper_id=sk1.id,
            amount=75.0,
            transaction_type="OUT",
            description="Snacks for meeting",
            timestamp=now
        )
        db.add(exp)
        db.commit()

        resp = client.get(f"/api/reports/expenses/export?shopkeeper_id={sk1.id}&start_date={today_str}&end_date={today_str}")
        assert resp.status_code == 200
        csv_text = resp.text

        # Verify sections in Expense CSV
        assert "Daily Expense Report" in csv_text
        assert "Shop:" in csv_text
        assert "Date Range:" in csv_text
        assert "Snacks for meeting" in csv_text
        assert "75.00" in csv_text
        assert "Total Expenses" in csv_text

    finally:
        db.close()
