import io
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

os.environ["DATABASE_URL"] = "sqlite:///./test.db"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from main import app
from app.models.database import Base, get_db
from app.models.domain import User, Product, ShopInventory, StockUpdateLog, Bill, BillItem, CashTransaction
from app.core.security import pwd_context

TEST_TABLES = [
    User.__table__,
    Product.__table__,
    ShopInventory.__table__,
    StockUpdateLog.__table__,
    Bill.__table__,
    BillItem.__table__,
    CashTransaction.__table__,
]

SQLALCHEMY_DATABASE_URL = "sqlite:///./test_stock_logs.db"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture
def client():
    Base.metadata.drop_all(bind=engine, tables=TEST_TABLES)
    Base.metadata.create_all(bind=engine, tables=TEST_TABLES)

    db = TestingSessionLocal()
    admin = User(username="log_admin", password=pwd_context.hash("pw123"), role="Admin")
    manager = User(username="log_manager", password=pwd_context.hash("pw123"), role="Manager")
    shop = User(username="log_shop1", password=pwd_context.hash("pw123"), role="Shopkeeper")
    db.add_all([admin, manager, shop])
    db.commit()
    db.refresh(admin)
    db.refresh(manager)
    db.refresh(shop)

    p1 = Product(name="5L Dishwash", price=250.0, shopkeeper_id=shop.id, is_deleted=False)
    p2 = Product(name="Floor Cleaner", price=120.0, shopkeeper_id=shop.id, is_deleted=False)
    db.add_all([p1, p2])
    db.commit()
    db.refresh(p1)
    db.refresh(p2)

    db.add_all([
        ShopInventory(shopkeeper_id=shop.id, product_id=p1.id, stock=10),
        ShopInventory(shopkeeper_id=shop.id, product_id=p2.id, stock=5),
    ])
    db.commit()
    ids = {
        "admin_id": admin.id,
        "manager_id": manager.id,
        "shop_id": shop.id,
        "p1_id": p1.id,
        "p2_id": p2.id,
    }
    db.close()

    prev = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as c:
            yield c, ids
    finally:
        if prev is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = prev
        Base.metadata.drop_all(bind=engine, tables=TEST_TABLES)
        if os.path.exists("test_stock_logs.db"):
            try:
                engine.dispose()
                os.remove("test_stock_logs.db")
            except OSError:
                pass


def _login(client, username, password="pw123"):
    resp = client.post("/login", data={"username": username, "password": password}, follow_redirects=False)
    assert resp.status_code in (302, 303)


def test_manual_update_creates_single_log_and_skips_noop(client):
    c, ctx = client
    _login(c, "log_manager")

    resp = c.post("/api/inventory/update", json={
        "id": ctx["p1_id"],
        "stock": 25,
        "shopkeeper_id": ctx["shop_id"],
    })
    assert resp.status_code == 200

    # Same stock value -> should NOT create an extra log row
    resp_noop = c.post("/api/inventory/update", json={
        "id": ctx["p1_id"],
        "stock": 25,
        "shopkeeper_id": ctx["shop_id"],
    })
    assert resp_noop.status_code == 200

    logs_resp = c.get(f"/api/inventory/logs?shopkeeper_id={ctx['shop_id']}")
    assert logs_resp.status_code == 200
    logs = logs_resp.json()["logs"]
    assert len(logs) == 1
    entry = logs[0]
    assert entry["updated_by_name"] == "log_manager"
    assert entry["updated_by_role"] == "Manager"
    assert entry["source"] == "manual_update"
    assert entry["item_count"] == 1
    assert entry["changes"] == [{
        "product_id": ctx["p1_id"],
        "product_name": "5L Dishwash",
        "old_stock": 10,
        "new_stock": 25,
        "delta": 15,
    }]


def test_bulk_upload_logs_single_row_per_shop(client):
    c, ctx = client
    _login(c, "log_admin")

    csv_content = "Product Name,New Stock\n5L Dishwash,20\nFloor Cleaner,15\n"
    resp = c.post(
        "/api/inventory/bulk_upload",
        data={"shopkeeper_id": str(ctx["shop_id"])},
        files={"file": ("restock.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")},
    )
    assert resp.status_code == 200

    logs_resp = c.get(f"/api/inventory/logs?shopkeeper_id={ctx['shop_id']}")
    assert logs_resp.status_code == 200
    logs = logs_resp.json()["logs"]
    assert len(logs) == 1
    entry = logs[0]
    assert entry["source"] == "bulk_upload"
    assert entry["item_count"] == 2
    assert len(entry["changes"]) == 2
    by_name = {ch["product_name"]: ch for ch in entry["changes"]}
    assert by_name["5L Dishwash"]["old_stock"] == 10
    assert by_name["5L Dishwash"]["new_stock"] == 30
    assert by_name["5L Dishwash"]["delta"] == 20
    assert by_name["Floor Cleaner"]["old_stock"] == 5
    assert by_name["Floor Cleaner"]["new_stock"] == 20
    assert by_name["Floor Cleaner"]["delta"] == 15


def test_shopkeeper_upload_not_logged_and_logs_api_forbidden(client):
    c, ctx = client
    _login(c, "log_shop1")

    csv_content = "Product Name,New Stock\n5L Dishwash,5\n"
    resp = c.post(
        "/api/inventory/bulk_upload",
        data={"shopkeeper_id": str(ctx["shop_id"])},
        files={"file": ("restock.csv", io.BytesIO(csv_content.encode("utf-8")), "text/csv")},
    )
    assert resp.status_code == 200

    # Shopkeeper cannot access logs API
    assert c.get("/api/inventory/logs").status_code == 403

    # Verify DB has 0 rows in stock_update_logs
    db = TestingSessionLocal()
    try:
        assert db.query(StockUpdateLog).count() == 0
    finally:
        db.close()
