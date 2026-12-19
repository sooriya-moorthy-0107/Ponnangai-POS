from fastapi import APIRouter, Depends, Request, Form, HTTPException, UploadFile, File, Response, status
from fastapi.responses import HTMLResponse, RedirectResponse, JSONResponse, StreamingResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session, selectinload, joinedload
from sqlalchemy import func, text
from datetime import datetime, date, time
from typing import List, Optional
import os, csv, io, uuid, secrets

from app.models.database import get_db
from app.models.domain import User, Product, ShopInventory, Bill, BillItem, CashTransaction
from app.utils.helpers import get_product_sort_key, clean_csv_val, parse_csv_int
from app.utils.timezone import get_ist_today_range, format_ist_time, format_ist_datetime, format_ist_date
from app.core.config import SECRET_KEY
from app.core.security import pwd_context
from app.api.dependencies import get_current_user

router = APIRouter()
from app.core.templates import templates

@router.get("/api/reports/daily")
async def get_daily_report(request: Request, shopkeeper_id: str, start_date: str, end_date: str, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role not in ["Admin", "Manager", "Owner"]:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    try:
        t_start = datetime.strptime(start_date, '%Y-%m-%d').date()
        t_end = datetime.strptime(end_date, '%Y-%m-%d').date()
    except ValueError:
        return JSONResponse(status_code=400, content={"detail": "Invalid date format. Use YYYY-MM-DD"})

    dt_start = datetime.combine(t_start, time.min)
    dt_end = datetime.combine(t_end, time.max)

    is_all_shops = str(shopkeeper_id).lower() in ["all", "0", "none", ""]
    target_id = None
    shop = None
    shop_role = "All"
    shop_name = "All Shops (Consolidated)"

    if not is_all_shops:
        try:
            target_id = int(shopkeeper_id)
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid shopkeeper_id"})
        shop = db.query(User).filter(User.id == target_id).first()
        shop_role = shop.role if shop else "Shopkeeper"
        shop_name = shop.username if shop else f"Shop #{target_id}"

    # Fetch bills with eager-loaded items and products to prevent N+1 queries
    bills_query = db.query(Bill).options(
        selectinload(Bill.items).joinedload(BillItem.product)
    ).filter(
        Bill.is_cancelled == False,
        Bill.timestamp >= dt_start,
        Bill.timestamp <= dt_end
    )
    if not is_all_shops:
        bills_query = bills_query.filter(Bill.cashier_id == target_id)
    bills = bills_query.all()

    bottle_counts = {}
    report_data = {}
    total_sales = 0.0

    for bill in bills:
        for item in bill.items:
            if item.packaging_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"] and item.bottle_type:
                if item.bottle_type not in bottle_counts:
                    bottle_counts[item.bottle_type] = 0
                bottle_counts[item.bottle_type] += int(item.bottle_count or item.quantity)
            product_name = item.product.name if item.product else "Unknown Product"
            pkg_type = item.packaging_type or "loose"
            btl_type = item.bottle_type or "N/A"
            
            key = (product_name, pkg_type, btl_type)
            if key not in report_data:
                report_data[key] = {
                    "product": product_name,
                    "packaging": pkg_type,
                    "bottle_type": btl_type if pkg_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"] else "N/A",
                    "total_quantity": 0.0,
                    "total_revenue": 0.0,
                    "bottle_count": 0
                }
            
            item_rev = item.quantity * item.price_at_sale
            report_data[key]["total_quantity"] += item.quantity
            report_data[key]["total_revenue"] += item_rev
            total_sales += item_rev
            if pkg_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"]:
                report_data[key]["bottle_count"] += (item.bottle_count or 0)

    revenue_breakdown = {
        "Cash": 0.0,
        "UPI": 0.0,
        "Card": 0.0,
        "Total": 0.0
    }
    for bill in bills:
        mode = bill.payment_mode or "Cash"
        if mode not in revenue_breakdown:
            revenue_breakdown[mode] = 0.0
        revenue_breakdown[mode] += bill.final_amount
        revenue_breakdown["Total"] += bill.final_amount

    results = list(report_data.values())
    # Sort for better presentation
    results.sort(key=lambda x: (x["packaging"], x["product"]))
    
    total_cash_in = 0.0
    total_cash_out = 0.0
    total_collected = 0.0
    
    tx_query = db.query(CashTransaction).options(
        joinedload(CashTransaction.shopkeeper)
    ).filter(
        CashTransaction.timestamp >= dt_start,
        CashTransaction.timestamp <= dt_end
    )
    if not is_all_shops:
        tx_query = tx_query.filter(CashTransaction.shopkeeper_id == target_id)
        
    range_cash_tx = tx_query.order_by(CashTransaction.timestamp.asc()).all()
    
    opening_txs = [tx for tx in range_cash_tx if tx.transaction_type == 'OPENING']
    # For a single day or date range, use the initial starting float (earliest opening balance in the range)
    opening_balance = opening_txs[0].amount if opening_txs else 0.0
    
    expense_txs = []
    for tx in range_cash_tx:
        if tx.transaction_type == 'IN':
            total_cash_in += tx.amount
        elif tx.transaction_type in ['OUT', 'EXPENSE']:
            total_cash_out += tx.amount
            expense_txs.append(tx)
        elif tx.transaction_type == 'COLLECTION':
            total_collected += tx.amount
            
    cash_sales = revenue_breakdown.get('Cash', 0.0)
    net_cash_generated = cash_sales + total_cash_in - total_cash_out
    expected_drawer_cash = opening_balance + net_cash_generated - total_collected

    total_revenue = round(revenue_breakdown.get('Total', 0.0), 2)
    total_expenses = round(total_cash_out, 2)
    net_profit = round(total_revenue - total_expenses, 2)

    # Detailed itemized expense transactions
    expense_transactions = []
    for tx in reversed(expense_txs): # Most recent first
        sk_name = tx.shopkeeper.username if tx.shopkeeper else f"Shop #{tx.shopkeeper_id}"
        date_str = tx.timestamp.strftime("%Y-%m-%d")
        expense_transactions.append({
            "id": tx.id,
            "date": date_str,
            "formatted_date": format_ist_date(tx.timestamp),
            "time": format_ist_time(tx.timestamp),
            "datetime": format_ist_datetime(tx.timestamp),
            "shopkeeper_id": tx.shopkeeper_id,
            "shop_name": sk_name,
            "reason": tx.description or "General Expense",
            "amount": round(float(tx.amount), 2)
        })

    # Group daily expenses (Day-by-Day summary)
    daily_expense_dict = {}
    for tx in expense_txs:
        date_str = tx.timestamp.strftime("%Y-%m-%d")
        if date_str not in daily_expense_dict:
            daily_expense_dict[date_str] = {
                "date": date_str,
                "formatted_date": format_ist_date(tx.timestamp),
                "day_name": tx.timestamp.strftime("%A"),
                "total_amount": 0.0,
                "count": 0,
                "reasons": []
            }
        daily_expense_dict[date_str]["total_amount"] += float(tx.amount)
        daily_expense_dict[date_str]["count"] += 1
        reason_clean = (tx.description or "").strip()
        if reason_clean and reason_clean not in daily_expense_dict[date_str]["reasons"]:
            daily_expense_dict[date_str]["reasons"].append(reason_clean)

    daily_expense_summary = list(daily_expense_dict.values())
    daily_expense_summary.sort(key=lambda x: x["date"]) # Chronological
    for d in daily_expense_summary:
        d["total_amount"] = round(d["total_amount"], 2)

    return {
        "status": "success", 
        "data": results, 
        "shop_id": "all" if is_all_shops else target_id,
        "shop_name": shop_name,
        "shop_role": shop_role, 
        "bottle_counts": bottle_counts, 
        "revenue_breakdown": revenue_breakdown,
        "total_revenue": total_revenue,
        "total_expenses": total_expenses,
        "net_profit": net_profit,
        "opening_balance": opening_balance,
        "total_cash_in": total_cash_in,
        "total_cash_out": total_cash_out,
        "total_collected": total_collected,
        "net_cash_generated": net_cash_generated,
        "expected_drawer_cash": expected_drawer_cash,
        "expense_transactions": expense_transactions,
        "daily_expense_summary": daily_expense_summary
    }

@router.get("/api/reports/daily/export")
async def export_daily_report(request: Request, shopkeeper_id: str, start_date: str, end_date: str, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    is_all_shops = str(shopkeeper_id).lower() in ["all", "0", "none", ""]
    if user.role not in ["Admin", "Manager", "Owner"]:
        if user.role in ["Shopkeeper", "Factory"]:
            if is_all_shops or str(user.id) != str(shopkeeper_id):
                return JSONResponse(status_code=403, content={"detail": "Unauthorized"})
        else:
            return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    try:
        t_start = datetime.strptime(start_date, '%Y-%m-%d').date()
        t_end = datetime.strptime(end_date, '%Y-%m-%d').date()
    except ValueError:
        return JSONResponse(status_code=400, content={"detail": "Invalid date format. Use YYYY-MM-DD"})

    dt_start = datetime.combine(t_start, time.min)
    dt_end = datetime.combine(t_end, time.max)

    target_id = None
    shop = None
    shop_name = "All Shops (Consolidated)"
    if not is_all_shops:
        try:
            target_id = int(shopkeeper_id)
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid shopkeeper_id"})
        shop = db.query(User).filter(User.id == target_id).first()
        shop_name = shop.username if shop else f"Shop #{target_id}"

    bills_query = db.query(Bill).options(
        selectinload(Bill.items).joinedload(BillItem.product)
    ).filter(
        Bill.is_cancelled == False,
        Bill.timestamp >= dt_start,
        Bill.timestamp <= dt_end
    )
    if not is_all_shops:
        bills_query = bills_query.filter(Bill.cashier_id == target_id)
    bills = bills_query.all()

    report_data = {}
    total_sales = 0.0
    bottle_counts = {}
    for bill in bills:
        for item in bill.items:
            if item.packaging_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"] and item.bottle_type:
                if item.bottle_type not in bottle_counts:
                    bottle_counts[item.bottle_type] = 0
                bottle_counts[item.bottle_type] += int(item.bottle_count or item.quantity)
            product_name = item.product.name if item.product else "Unknown Product"
            pkg_type = item.packaging_type or "loose"
            btl_type = item.bottle_type or "N/A"
            
            key = (product_name, pkg_type, btl_type)
            if key not in report_data:
                report_data[key] = {
                    "product": product_name,
                    "packaging": pkg_type,
                    "bottle_type": btl_type if pkg_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"] else "N/A",
                    "total_quantity": 0.0,
                    "total_revenue": 0.0,
                    "bottle_count": 0
                }
            
            item_rev = item.quantity * item.price_at_sale
            report_data[key]["total_quantity"] += item.quantity
            report_data[key]["total_revenue"] += item_rev
            if pkg_type in ["bottle", "1ltr", "5ltr", "1/2 ltr"]:
                report_data[key]["bottle_count"] += (item.bottle_count or 0)
            total_sales += item_rev

    revenue_breakdown = {
        "Cash": 0.0,
        "UPI": 0.0,
        "Card": 0.0,
        "Total": 0.0
    }
    for bill in bills:
        mode = bill.payment_mode or "Cash"
        if mode not in revenue_breakdown:
            revenue_breakdown[mode] = 0.0
        revenue_breakdown[mode] += bill.final_amount
        revenue_breakdown["Total"] += bill.final_amount

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Daily Sales Report"])
    writer.writerow(["Shop:", shop_name])
    writer.writerow(["Date Range:", f"{t_start.strftime('%Y-%m-%d')} to {t_end.strftime('%Y-%m-%d')}"])
    writer.writerow([])
    
    results = list(report_data.values())
    results.sort(key=lambda x: (x["packaging"], x["product"]))
    
    total_cash_in = 0.0
    total_cash_out = 0.0
    total_collected = 0.0
    
    tx_query = db.query(CashTransaction).options(
        joinedload(CashTransaction.shopkeeper)
    ).filter(
        CashTransaction.timestamp >= dt_start,
        CashTransaction.timestamp <= dt_end
    )
    if not is_all_shops:
        tx_query = tx_query.filter(CashTransaction.shopkeeper_id == target_id)
        
    range_cash_tx = tx_query.order_by(CashTransaction.timestamp.asc()).all()
    
    opening_txs = [tx for tx in range_cash_tx if tx.transaction_type == 'OPENING']
    opening_balance = opening_txs[0].amount if opening_txs else 0.0
    
    for tx in range_cash_tx:
        if tx.transaction_type == 'IN':
            total_cash_in += tx.amount
        elif tx.transaction_type in ['OUT', 'EXPENSE']:
            total_cash_out += tx.amount
        elif tx.transaction_type == 'COLLECTION':
            total_collected += tx.amount
            
    cash_sales = revenue_breakdown.get('Cash', 0.0)
    net_cash_generated = cash_sales + total_cash_in - total_cash_out
    expected_drawer_cash = opening_balance + net_cash_generated - total_collected

    total_revenue = round(revenue_breakdown.get('Total', 0.0), 2)
    total_expenses = round(total_cash_out, 2)
    
    # 1. Product Sales Section
    if shop and shop.role == "Factory":
        writer.writerow(["Product Name", "Bottle Type", "Packaging Type", "Total Quantity Sold", "Bottle Count", "Total Revenue (Rs)"])
        for r in results:
            writer.writerow([r["product"], r["bottle_type"], r["packaging"], f"{r['total_quantity']:.2f}", str(r.get("bottle_count", 0)), f"{r['total_revenue']:.2f}"])
        writer.writerow([])
        writer.writerow(["Total Revenue Summary", f"Rs {total_sales:.2f}"])
    else:
        writer.writerow(["Product Name", "Total Quantity Sold", "Total Revenue (Rs)"])
        shop_agg = {}
        for r in results:
            if r["product"] not in shop_agg:
                shop_agg[r["product"]] = {"qty": 0.0, "rev": 0.0}
            shop_agg[r["product"]]["qty"] += r["total_quantity"]
            shop_agg[r["product"]]["rev"] += r["total_revenue"]
        for prod, val in shop_agg.items():
            writer.writerow([prod, f"{val['qty']:.2f}", f"{val['rev']:.2f}"])
        writer.writerow([])
        writer.writerow(["Total Revenue Summary", f"Rs {total_sales:.2f}"])

    writer.writerow([])
    # 2. Revenue Breakdown
    writer.writerow(["Revenue Breakdown"])
    writer.writerow(["Cash", f"Rs {cash_sales:.2f}"])
    writer.writerow(["UPI", f"Rs {revenue_breakdown.get('UPI', 0.0):.2f}"])
    writer.writerow(["Card", f"Rs {revenue_breakdown.get('Card', 0.0):.2f}"])
    writer.writerow(["Total Revenue (Bills)", f"Rs {total_revenue:.2f}"])
    writer.writerow([])

    # 3. Cash Drawer Summary
    writer.writerow(["Cash Flow & Drawer Summary"])
    writer.writerow(["Starting Float (Opening Balance)", f"Rs {opening_balance:.2f}"])
    writer.writerow(["Cash Sales from Bills", f"+Rs {cash_sales:.2f}"])
    if total_cash_in > 0:
        writer.writerow(["Other Cash Added (Money IN)", f"+Rs {total_cash_in:.2f}"])
    writer.writerow(["Shop Expenses (Money OUT)", f"-Rs {total_cash_out:.2f}"])
    writer.writerow(["Net Cash Generated (Shop Earnings)", f"Rs {net_cash_generated:.2f}"])
    writer.writerow(["Cash Handover to Owner / Pickup", f"-Rs {total_collected:.2f}"])
    writer.writerow(["Expected Cash in Drawer", f"Rs {expected_drawer_cash:.2f}"])

    if bottle_counts:
        writer.writerow([])
        writer.writerow(["Bottle Counts"])
        for b_type, count in bottle_counts.items():
            if count > 0:
                writer.writerow([b_type, count])

    output.seek(0)
    
    clean_shop_name = "".join(c for c in shop_name if c.isalnum() or c in (' ', '_', '-')).strip().replace(' ', '_')
    headers = {
        'Content-Disposition': f'attachment; filename="Sales_Report_{clean_shop_name}_{t_start.strftime("%Y-%m-%d")}_to_{t_end.strftime("%Y-%m-%d")}.csv"'
    }
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers=headers)

@router.get("/api/reports/expenses")
async def get_expense_report(request: Request, shopkeeper_id: str, start_date: str, end_date: str, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role not in ["Admin", "Manager", "Owner"]:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    try:
        t_start = datetime.strptime(start_date, '%Y-%m-%d').date()
        t_end = datetime.strptime(end_date, '%Y-%m-%d').date()
    except ValueError:
        return JSONResponse(status_code=400, content={"detail": "Invalid date format. Use YYYY-MM-DD"})

    dt_start = datetime.combine(t_start, time.min)
    dt_end = datetime.combine(t_end, time.max)

    is_all_shops = str(shopkeeper_id).lower() in ["all", "0", "none", ""]
    target_id = None
    shop_name = "All Shops (Consolidated)"

    if not is_all_shops:
        try:
            target_id = int(shopkeeper_id)
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid shopkeeper_id"})
        shop = db.query(User).filter(User.id == target_id).first()
        shop_name = shop.username if shop else f"Shop #{target_id}"

    tx_query = db.query(CashTransaction).options(
        joinedload(CashTransaction.shopkeeper)
    ).filter(
        CashTransaction.transaction_type.in_(['OUT', 'EXPENSE']),
        CashTransaction.timestamp >= dt_start,
        CashTransaction.timestamp <= dt_end
    )
    if not is_all_shops:
        tx_query = tx_query.filter(CashTransaction.shopkeeper_id == target_id)

    expenses = tx_query.order_by(CashTransaction.timestamp.desc()).all()
    total_expenses = sum(exp.amount for exp in expenses)

    results = []
    for exp in expenses:
        sk_name = exp.shopkeeper.username if exp.shopkeeper else f"Shop #{exp.shopkeeper_id}"
        results.append({
            "id": exp.id,
            "date": exp.timestamp.strftime("%Y-%m-%d"),
            "formatted_date": format_ist_date(exp.timestamp),
            "time": format_ist_time(exp.timestamp),
            "datetime": format_ist_datetime(exp.timestamp),
            "shop_name": sk_name,
            "shopkeeper_id": exp.shopkeeper_id,
            "reason": exp.description or "Shop Expense",
            "amount": round(float(exp.amount), 2)
        })

    return {
        "status": "success",
        "shop_name": shop_name,
        "total_expenses": round(float(total_expenses), 2),
        "count": len(results),
        "data": results
    }

@router.get("/api/reports/expenses/export")
async def export_expense_report(request: Request, shopkeeper_id: str, start_date: str, end_date: str, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    is_all_shops = str(shopkeeper_id).lower() in ["all", "0", "none", ""]
    if user.role not in ["Admin", "Manager", "Owner"]:
        if user.role in ["Shopkeeper", "Factory"]:
            if is_all_shops or str(user.id) != str(shopkeeper_id):
                return JSONResponse(status_code=403, content={"detail": "Unauthorized"})
        else:
            return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    try:
        t_start = datetime.strptime(start_date, '%Y-%m-%d').date()
        t_end = datetime.strptime(end_date, '%Y-%m-%d').date()
    except ValueError:
        return JSONResponse(status_code=400, content={"detail": "Invalid date format. Use YYYY-MM-DD"})

    dt_start = datetime.combine(t_start, time.min)
    dt_end = datetime.combine(t_end, time.max)

    target_id = None
    shop_name = "All Shops (Consolidated)"
    if not is_all_shops:
        try:
            target_id = int(shopkeeper_id)
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid shopkeeper_id"})
        shop = db.query(User).filter(User.id == target_id).first()
        shop_name = shop.username if shop else f"Shop #{target_id}"

    tx_query = db.query(CashTransaction).options(
        joinedload(CashTransaction.shopkeeper)
    ).filter(
        CashTransaction.transaction_type.in_(['OUT', 'EXPENSE']),
        CashTransaction.timestamp >= dt_start,
        CashTransaction.timestamp <= dt_end
    )
    if not is_all_shops:
        tx_query = tx_query.filter(CashTransaction.shopkeeper_id == target_id)

    expenses = tx_query.order_by(CashTransaction.timestamp.desc()).all()
    total_expenses = sum(exp.amount for exp in expenses)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Daily Expense Report"])
    writer.writerow(["Shop:", shop_name])
    writer.writerow(["Date Range:", f"{t_start.strftime('%Y-%m-%d')} to {t_end.strftime('%Y-%m-%d')}"])
    writer.writerow([])
    writer.writerow(["Date", "Time", "Shop", "Reason / Description", "Amount (Rs)"])

    if expenses:
        for exp in expenses:
            sk_name = exp.shopkeeper.username if exp.shopkeeper else f"Shop #{exp.shopkeeper_id}"
            writer.writerow([
                exp.timestamp.strftime("%Y-%m-%d"),
                format_ist_time(exp.timestamp),
                sk_name,
                exp.description or "Shop Expense",
                f"{exp.amount:.2f}"
            ])
        writer.writerow([])
        writer.writerow(["Total Expenses", "", "", "", f"Rs {total_expenses:.2f}"])
    else:
        writer.writerow(["No expenses recorded for this period", "", "", "", "Rs 0.00"])

    output.seek(0)
    clean_shop_name = "".join(c for c in shop_name if c.isalnum() or c in (' ', '_', '-')).strip().replace(' ', '_')
    headers = {
        'Content-Disposition': f'attachment; filename="Expense_Report_{clean_shop_name}_{t_start.strftime("%Y-%m-%d")}_to_{t_end.strftime("%Y-%m-%d")}.csv"'
    }
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers=headers)

@router.get("/api/analytics/shop/{shop_id}")
async def get_shop_analytics(request: Request, shop_id: int, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role not in ["Admin", "Manager", "Owner"]:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})
        
    target_shop = db.query(User).filter(User.id == shop_id).first()
    if not target_shop:
        return JSONResponse(status_code=404, content={"detail": "Shop not found"})
        
    total_sales = db.query(func.count(Bill.id)).filter(Bill.cashier_id == shop_id, Bill.is_cancelled == False).scalar() or 0
    total_revenue = db.query(func.sum(Bill.final_amount)).filter(Bill.cashier_id == shop_id, Bill.is_cancelled == False).scalar() or 0.0
    
    items_query = db.query(
        Product.name,
        func.sum(BillItem.quantity).label("total_qty"),
        func.sum(BillItem.quantity * BillItem.price_at_sale).label("total_revenue")
    ).join(BillItem, Product.id == BillItem.product_id)\
     .join(Bill, Bill.id == BillItem.bill_id)\
     .filter(Bill.cashier_id == shop_id, Bill.is_cancelled == False)\
     .group_by(Product.name).all()
     
    breakdown = [{"product_name": row[0], "qty": row[1], "revenue": row[2]} for row in items_query]
    
    return {
        "status": "success",
        "shop_name": target_shop.username,
        "total_sales": total_sales,
        "total_revenue": total_revenue,
        "breakdown": breakdown
    }

@router.get("/api/analytics/shop/{shop_id}/today")
async def get_shop_analytics_today(request: Request, shop_id: int, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role not in ["Admin", "Manager", "Owner"]:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})
        
    target_shop = db.query(User).filter(User.id == shop_id).first()
    if not target_shop:
        return JSONResponse(status_code=404, content={"detail": "Shop not found"})
        
    today_start, today_end = get_ist_today_range()
        
    total_sales = db.query(func.count(Bill.id)).filter(
        Bill.cashier_id == shop_id, 
        Bill.is_cancelled == False,
        Bill.timestamp >= today_start,
        Bill.timestamp <= today_end
    ).scalar() or 0
    total_revenue = db.query(func.sum(Bill.final_amount)).filter(
        Bill.cashier_id == shop_id, 
        Bill.is_cancelled == False,
        Bill.timestamp >= today_start,
        Bill.timestamp <= today_end
    ).scalar() or 0.0

    mode_rows = db.query(
        Bill.payment_mode,
        func.sum(Bill.final_amount).label("amount")
    ).filter(
        Bill.cashier_id == shop_id,
        Bill.is_cancelled == False,
        Bill.timestamp >= today_start,
        Bill.timestamp <= today_end
    ).group_by(Bill.payment_mode).all()

    revenue_breakdown = {"Cash": 0.0, "UPI": 0.0}
    for mode, amt in mode_rows:
        key = mode or "Cash"
        val = round(float(amt or 0.0), 2)
        if key in revenue_breakdown:
            revenue_breakdown[key] = round(revenue_breakdown[key] + val, 2)
        elif val > 0:
            revenue_breakdown[key] = val
    
    items_query = db.query(
        Product.name,
        func.sum(BillItem.quantity).label("total_qty"),
        func.sum(BillItem.quantity * BillItem.price_at_sale).label("total_revenue")
    ).join(BillItem, Product.id == BillItem.product_id)\
     .join(Bill, Bill.id == BillItem.bill_id)\
     .filter(
        Bill.cashier_id == shop_id, 
        Bill.is_cancelled == False,
        Bill.timestamp >= today_start,
        Bill.timestamp <= today_end
     )\
     .group_by(Product.name).all()
     
    breakdown = [{"product_name": row[0], "qty": row[1], "revenue": row[2]} for row in items_query]
    
    return {
        "status": "success",
        "shop_name": target_shop.username + " (Today)",
        "total_sales": total_sales,
        "total_revenue": total_revenue,
        "revenue_breakdown": revenue_breakdown,
        "breakdown": breakdown
    }


