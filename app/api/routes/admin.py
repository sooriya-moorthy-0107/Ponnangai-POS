from fastapi import APIRouter, Depends, Request, Form, HTTPException, UploadFile, File, Response, status
from fastapi.responses import HTMLResponse, RedirectResponse, JSONResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from datetime import datetime, date, time
from typing import List, Optional
import os, csv, io, uuid, secrets

from app.models.database import get_db, SessionLocal
from app.models.domain import User, Product, ShopInventory, Bill, BillItem, CashTransaction
from app.utils.helpers import get_product_sort_key, clean_csv_val, parse_csv_int
from app.core.config import SECRET_KEY
from app.core.security import pwd_context
from app.api.dependencies import get_current_user

router = APIRouter()
from app.core.templates import templates

def seed_db():
    db = SessionLocal()
    admin_pw = os.getenv("DEFAULT_ADMIN_PASSWORD", "Somuponn")
    manager_pw = os.getenv("DEFAULT_MANAGER_PASSWORD", "manager123")
    owner_pw = os.getenv("DEFAULT_OWNER_PASSWORD", "owner123")
    
    if db.query(User).count() == 0:
        # Create initial users
        admin = User(username="admin", password=pwd_context.hash(admin_pw), role="Admin")
        manager = User(username="manager", password=pwd_context.hash(manager_pw), role="Manager")
        owner = User(username="owner", password=pwd_context.hash(owner_pw), role="Owner")
        db.add_all([admin, manager, owner])
        db.commit()
    else:
        owner = db.query(User).filter(User.role == "Owner").first()
        if not owner:
            owner = User(username="owner", password=pwd_context.hash(owner_pw), role="Owner")
            db.add(owner)
            db.commit()

        admin = db.query(User).filter(User.username == "admin").first()
        if admin:
            # Only hash if it's currently the plaintext password
            if not admin.password.startswith("$2"):
                admin.password = pwd_context.hash(admin_pw)
                db.commit()
    db.close()

@router.post("/api/system/reset")
async def reset_system(request: Request, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    # ONLY Admin
    if not user or user.role != "Admin":
        return JSONResponse(status_code=403, content={"detail": "Unauthorized. Only Admin can reset the system."})
        
    # Delete all operational data (preserving users) and reset auto-increment IDs
    db.execute(text("TRUNCATE TABLE bill_items, bills, shop_inventories, products, cash_transactions RESTART IDENTITY CASCADE"))
    db.query(User).filter(User.is_deleted == True).delete()
    
    # Also clean up any uploaded product image files starting with "product_" to free disk space
    try:
        if os.path.exists("photos"):
            for filename in os.listdir("photos"):
                if filename.startswith("product_"):
                    os.remove(os.path.join("photos", filename))
    except Exception:
        pass
        
    db.commit()
    return {"status": "success", "detail": "System, products, and sales successfully reset."}

@router.get("/api/debug/photos")
async def debug_photos(request: Request, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role not in ["Admin", "Manager", "Owner"]:
        return JSONResponse(status_code=403, content={"detail": "Unauthorized"})

    try:
        import os
        files = os.listdir("photos") if os.path.exists("photos") else []
    except Exception as e:
        files = str(e)
    
    db_products = db.query(Product.id, Product.name, Product.image_filename).all()
    
    return {
        "photos_directory_contents": files,
        "database_products": [{"id": p.id, "name": p.name, "image": p.image_filename} for p in db_products]
    }

@router.get("/api/system/fix_photos")
async def fix_all_photos(request: Request, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role != "Admin":
        return JSONResponse(status_code=403, content={"detail": "Unauthorized. Only Admin can run photo repairs."})

    import os
    import re
    
    results = {"fixed_links": 0, "cleared_links": 0, "logs": []}
    
    try:
        files_on_disk = os.listdir("photos") if os.path.exists("photos") else []
    except Exception as e:
        return {"error": str(e)}
        
    # Step 1: Re-link any existing product_ID images
    for file in files_on_disk:
        match = re.match(r'^product_(\d+)(?:_.*)?\.(?:png|jpg|jpeg|gif|webp)$', file, re.IGNORECASE)
        if match:
            product_id = int(match.group(1))
            product = db.query(Product).filter(Product.id == product_id).first()
            if product and product.image_filename != file:
                product.image_filename = file
                results["fixed_links"] += 1
                results["logs"].append(f"Linked Product {product_id} to file {file}")
                
    # Step 2: Clear missing images
    all_products = db.query(Product).all()
    for product in all_products:
        if product.image_filename and product.image_filename not in files_on_disk:
            results["logs"].append(f"Cleared missing image {product.image_filename} from Product {product.id}")
            product.image_filename = None
            results["cleared_links"] += 1
            
    db.commit()
    return {"status": "success", "results": results}

@router.get("/api/system/map_photos")
async def map_all_wobg_photos(request: Request, db: Session = Depends(get_db)):
    user = get_current_user(request, db)
    if not user or user.role != "Admin":
        return JSONResponse(status_code=403, content={"detail": "Unauthorized. Only Admin can run photo mapping."})

    mapping = {
        "Mop base": "o_Mop_base.webp",
        "Mat": "o_Mat.webp",
        "Toilet brush double side": "o_Toiletbrush.webp",
        "Napthelene balls pkt": "o_Napthelene balls.webp",
        "Green Scrubber": "o_Greenscrubber.webp",
        "Steel Scrubber": "o_Steelscrubber.webp",
        "Bleaching powder": "o_Bleaching.webp",
        "Ant chalk": "o_Antchalk.webp",
        "Soft broom": "o_Softbroom.webp",
        "Tissue pkt": "o_Tissuepacket.webp",
        "Box Room Spray": "o_RoomSpray_box.webp",
        "Bathing Soap": "o_Bathsoap.webp",
        "Sambrani pcs": "o_sambrani_pcs.webp",
        "Eytex Zipper": "o_eyetex_zipper.webp",
        "Eytex Cake": "o_eyetex_zipper.webp",
        "Soapoil": "o_Rat_poison.webp",
        "Multi purpose": "o_multicake.webp",
        "Peethambari": "o_Sambrani.webp",
        "Odonil zipper": "o_odonil_zipper.webp",
        "Checked cloth": "o_checked_cloth.webp",
        "Odonil cake": "o_odonil_Airfreshner.webp",
        "Dustbin cover small": "o_Garbage_cover_Small.webp",
        "Dustbin cover medium": "o_Garbage_cover_Medium.webp",
        "Dustbin cover large": "o_Garbage_cover_Large.webp",
        "Dustbin cover Extra large": "o_Garbage_cover_Extra_large.webp",
        "Silver polish": "o_Silvershine.webp",
        "Mini scent": "o_MiniScent.webp",
        "Dish wash soap": "o_Dishsoap.webp",
        "Multi cake": "o_multicake.webp",
        "Sambrani Box": "o_Sambrani.webp",
        "Agarbatthi": "o_oodubathi1.webp",
        "Sink cleaner drainex powder": "o_Drain_cleaner.webp",
        "Mop stick": "o_MopStick.webp",
        "Sambrani pkt": "o_Sambrani.webp",
        "Naphthalene balls pkt": "o_Napthelene balls.webp",
        "Multi Loose": "o_multicake.webp",
        "Soap oil Loose": "o_Rat_poison.webp"
    }

    group_map = {
        'clothwash': 'Clothwash',
        'comfort': 'Comfort_pink',
        'dishwash': 'Dishwash',
        'floorwash': 'Floorwash_pink',
        'toilet cleaner': 'Toiletcleaner',
        'tiles cleaner': 'Tilescleaner',
        'handwash': 'Handwash_pink',
        'phenoyl': 'Phenyol',
        'phenoyl compound': 'Phenyol_Compund',
        'glass cleaner': 'Glasscleaner'
    }

    logs = []
    mapped = 0
    import os
    files = os.listdir("photos") if os.path.exists("photos") else []
    
    products = db.query(Product).all()
    
    for product in products:
        name_exact = product.name.strip()
        name_lower = name_exact.lower()
        
        # 1. Exact custom overrides
        if name_exact in mapping:
            product.image_filename = mapping[name_exact]
            mapped += 1
            logs.append(f"Mapped exact {name_exact} to {mapping[name_exact]}")
            continue
            
        # 2. Dynamic Parsing logic
        prefix = None
        group_name = name_lower
        
        if name_lower.endswith(' 5 ltr') or name_lower.endswith(' 5 ltr can'):
            prefix = '5L_'
            group_name = name_lower.replace(' 5 ltr can', '').replace(' 5 ltr', '').strip()
        elif name_lower.endswith(' sticker'):
            prefix = 'S_'
            group_name = name_lower.replace(' sticker', '').strip()
        elif name_lower.endswith(' 1 ltr'):
            prefix = 'WOS_'
            group_name = name_lower.replace(' 1 ltr', '').strip()
        elif name_lower.endswith(' water bottle'):
            prefix = 'WOS_'
            group_name = name_lower.replace(' water bottle', '').strip()
        elif name_lower.endswith(' loose'):
            prefix = 'WOS_'
            group_name = name_lower.replace(' loose', '').strip()

        if prefix:
            mapped_group = group_map.get(group_name, group_name.capitalize().replace(' ', ''))
            
            # Exceptional hardcodes
            if group_name == 'floorwash' and prefix == '5L_':
                filename = '5L_Floorcleaner_yellow.webp'
            elif group_name == 'glass cleaner' and prefix == 'WOS_':
                filename = 'S_Glasscleaner.webp'
            elif group_name == 'handwash' and prefix == 'WOS_':
                filename = 'S_Handwash_pink.webp'
            elif group_name == 'phenoyl compound' and prefix == 'WOS_':
                filename = '5L_Phenyol_Compund.webp'
            elif group_name == 'phenoyl compound' and prefix == 'S_':
                filename = '5L_Phenyol_Compund.webp'
            elif group_name == 'phenoyl compound' and prefix == '5L_':
                filename = '5L_Phenyol_Compund.webp'
            elif group_name == 'phenoyl' and prefix == 'WOS_':
                filename = 'C_Phenyol.webp'
            elif group_name == 'tiles cleaner' and prefix == 'WOS_':
                filename = 'C_Tilescleaner.webp'
            else:
                filename = f'{prefix}{mapped_group}.webp'

            if filename not in files and files:
                if prefix == 'WOS_' and f'C_{mapped_group}.webp' in files:
                    filename = f'C_{mapped_group}.webp'
                elif prefix == 'WOS_' and f'S_{mapped_group}.webp' in files:
                    filename = f'S_{mapped_group}.webp'
                elif prefix == 'S_' and f'C_{mapped_group}.webp' in files:
                    filename = f'C_{mapped_group}.webp'
                
            product.image_filename = filename
            mapped += 1
            logs.append(f"Mapped parsed {name_exact} to {filename}")

    db.commit()
    return {"status": "success", "mapped_count": mapped, "logs": logs}


