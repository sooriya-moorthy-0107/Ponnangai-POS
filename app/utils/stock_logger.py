from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from app.models.domain import StockUpdateLog, User
from app.utils.timezone import get_ist_now

ALLOWED_LOG_ROLES = {"Admin", "Manager", "Owner"}


def make_stock_change(
    product_id: int,
    product_name: str,
    old_stock: int,
    new_stock: int,
) -> Dict[str, Any]:
    old_val = int(old_stock or 0)
    new_val = int(new_stock or 0)
    return {
        "product_id": int(product_id),
        "product_name": product_name,
        "old_stock": old_val,
        "new_stock": new_val,
        "delta": new_val - old_val,
    }


def log_stock_update(
    db: Session,
    shopkeeper_id: int,
    updated_by: Optional[User],
    source: str,
    changes: List[Dict[str, Any]],
) -> Optional[StockUpdateLog]:
    """
    Automatically record a single StockUpdateLog entry per shop update batch.
    Only logs updates performed by Admin, Manager, or Owner.
    """
    if not updated_by or updated_by.role not in ALLOWED_LOG_ROLES:
        return None
    if not changes:
        return None

    shop = db.query(User).filter(User.id == int(shopkeeper_id)).first()
    shopkeeper_name = shop.username if shop else f"Shop #{shopkeeper_id}"

    entry = StockUpdateLog(
        shopkeeper_id=int(shopkeeper_id),
        shopkeeper_name=shopkeeper_name,
        updated_by_id=updated_by.id,
        updated_by_name=updated_by.username,
        updated_by_role=updated_by.role,
        source=source,
        item_count=len(changes),
        changes=changes,
        timestamp=get_ist_now(),
    )
    db.add(entry)
    return entry
