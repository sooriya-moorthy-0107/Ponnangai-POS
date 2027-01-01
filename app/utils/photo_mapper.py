import os
import re

KNOWN_PHOTO_MAP = {
    # 5L Cans
    "comfort 5 ltr": "5L_Comfort_blue.webp",
    "comfort 5 ltr can": "5L_Comfort_blue.webp",
    "comfort 5l": "5L_Comfort_blue.webp",
    "dishwash 5 ltr": "5L_Dishwash.webp",
    "dish wash 5 ltr": "5L_Dishwash.webp",
    "dishwash 5 liter": "5L_Dishwash.webp",
    "toilet cleaner 5 ltr": "5L_Toiletcleaner.webp",
    "toilet cleaner 5 liter": "5L_Toiletcleaner.webp",
    "floorwash 5 ltr": "5L_Floowcelaner_pink.webp",
    "floor cleaner 5 ltr": "5L_Floorcleaner_yellow.webp",
    "clothwash 5 ltr": "5L_Clothwash.webp",
    "cloth wash 5 ltr": "5L_Clothwash.webp",
    "tiles cleaner 5 ltr": "5L_Tilescleaner.webp",
    "glass cleaner 5 ltr": "5L_Glasscleaner.webp",
    "phenoyl 5 ltr": "5L_Phenyol.webp",
    "phenoyl compound 5 ltr": "5L_Phenyol_Compund.webp",
    "handwash 5 ltr": "S_Handwash_green.webp",

    # 1 Ltr Can / Bottle Variants (C_...)
    "comfort 1 ltr": "C_Comfort_blue.webp",
    "toilet cleaner 1 ltr": "C_Toiletcleaner.webp",
    "tiles cleaner 1 ltr": "C_Tilescleaner.webp",
    "glass cleaner 1 ltr": "C_glasscleaner.webp",
    "phenoyl 1 ltr": "C_Phenyol.webp",
    "phenoyl compound 1 ltr": "C_Phenyol_compound.webp",
    "clothwash 1 ltr": "C_Clothwash.webp",
    "dishwash 1 ltr": "C_Dishwash.webp",
    "floorwash 1 ltr": "C_Floorwash_pink.webp",
    "handwash 1 ltr": "S_Handwash_pink.webp",

    # Loose Variants (WOS_...)
    "comfort loose": "WOS_Comfort_blue.webp",
    "toilet cleaner loose": "WOS_Toiletcleaner.webp",
    "clothwash loose": "WOS_Clothwash.webp",
    "dishwash loose": "WOS_Dishwash.webp",
    "floorwash loose": "WOS_Floorwash_pink.webp",
    "handwash loose": "S_Handwash_yellow.webp",
    "tiles cleaner loose": "C_Tilescleaner.webp",
    "glass cleaner loose": "C_glasscleaner.webp",
    "phenoyl loose": "C_Phenyol.webp",
    "phenoyl compound loose": "C_Phenyol_compound.webp",
    "soap oil loose": "professional.webp",
    "multi loose": "o_multicake.webp",

    # Sticker Variants (S_...)
    "comfort sticker": "S_Comfort_blue.webp",
    "toilet cleaner sticker": "S_Toiletcleaner.webp",
    "tiles cleaner sticker": "S_Tilescleaner.webp",
    "glass cleaner sticker": "S_Glasscleaner.webp",
    "phenoyl sticker": "S_Phenyol.webp",
    "phenoyl compound sticker": "S_Phenyol_compound.webp",
    "clothwash sticker": "S_Clothwash.webp",
    "dishwash sticker": "S_Dishwash.webp",
    "floorwash sticker": "S_Floorwash_pink.webp",
    "handwash sticker": "S_Handwash_pink.webp",

    # Cleaning Essentials & Hardware (o_...)
    "peethambari": "o_Silvershine.webp",
    "odonil zipper": "o_odonil_zipper.webp",
    "checked cloth": "o_checked_cloth.webp",
    "odonil cake": "o_odonil_Airfreshner.webp",
    "dustbin cover small": "o_Garbage_cover_Small.webp",
    "dustbin cover medium": "o_Garbage_cover_Medium.webp",
    "dustbin cover large": "o_Garbage_cover_Large.webp",
    "dustbin cover extra large": "o_Garbage_cover_Extra_large.webp",
    "silver polish": "o_Silvershine.webp",
    "mini scent": "o_MiniScent.webp",
    "dish wash soap": "o_Dishsoap.webp",
    "multi cake": "o_multicake.webp",
    "agarbatthi": "o_oodubathi1.webp",
    "sink cleaner drainex powder": "o_Drain_cleaner.webp",
    "mop stick": "o_MopStick.webp",
    "mop base": "o_Mop_base.webp",
    "mat": "o_Mat.webp",
    "toilet brush double side": "o_Toiletbrush.webp",
    "green scrubber": "o_Greenscrubber.webp",
    "steel scrubber": "o_Steelscrubber.webp",
    "bleaching powder": "o_Bleaching.webp",
    "ant chalk": "o_Antchalk.webp",
    "soft broom": "o_Softbroom.webp",
    "hard broom": "o_Hardbroom.webp",
    "tissue pkt": "o_Tissuepacket.webp",
    "box room spray": "o_RoomSpray_box.webp",
    "bathing soap": "o_Bathsoap.webp",
    "sambrani pcs": "o_sambrani_pcs.webp",
    "sambrani pkt": "o_Sambrani.webp",
    "naphthalene balls pkt": "o_Napthelene balls.webp",
    "napthelene balls pkt": "o_Napthelene balls.webp"
}


def _resolve_existing_photo(filename: str) -> str | None:
    """Returns filename (preferring .webp) if it actually exists in photos/, else None."""
    if not filename:
        return None
    base, _ = os.path.splitext(filename.strip())
    for cand in (f"{base}.webp", filename.strip()):
        if os.path.isfile(os.path.join("photos", cand)):
            return cand
    return None


def _smart_variant_match(clean_name: str) -> str | None:
    """
    Flexible token matcher for shopkeeper-typed product names (typos, word order,
    '5 L' vs '5L', '1/2' vs 'half', '(sticker)', etc.).
    """
    # Normalize punctuation and spacing
    n = re.sub(r"[()\-_/]+", " ", clean_name)
    n = re.sub(r"\s+", " ", n).strip()
    compact = n.replace(" ", "")

    # Detect size/packaging variant
    is_5l = bool(re.search(r"\b5\s*(l|ltr|litre|liter|lt)\b", n)) or compact.startswith("5l")
    is_sticker = "sticker" in n
    is_loose = "loose" in n or "waterbottle" in compact or "water bottle" in n
    is_half = "half" in n or "1 2" in n or "500" in n or "small" in n

    def pick(five_l=None, sticker=None, loose=None, one_l=None, default=None):
        order = []
        if is_5l and five_l:
            order.append(five_l)
        if is_sticker and sticker:
            order.append(sticker)
        if is_loose and loose:
            order.append(loose)
        if not is_5l and not is_sticker and not is_loose:
            if is_half and loose:
                order.append(loose)
            if one_l:
                order.append(one_l)
        for c in (default, one_l, sticker, loose, five_l):
            if c:
                order.append(c)
        for cand in order:
            res = _resolve_existing_photo(cand)
            if res:
                return res
        return None

    # --- Specific solids / non-liquids first (avoid colliding with liquid rules) ---
    if "soap" in n and ("dw" in n or "dish" in n or "x pert" in n or "xpert" in n):
        return _resolve_existing_photo("o_Dishsoap.webp")
    if "bathing" in n or "bath soap" in n or "beauty soap" in n or "lexe" in n:
        return _resolve_existing_photo("o_Bathsoap.webp")
    if "black" in n and ("phen" in n):
        return _resolve_existing_photo("S_Blackphenyol.webp")
    if "dustbin" in n or "garbage" in n:
        if "extra" in n or "x large" in n or "xl" in n:
            return _resolve_existing_photo("o_Garbage_cover_Extra_large.webp")
        if "large" in n:
            return _resolve_existing_photo("o_Garbage_cover_Large.webp")
        if "med" in n:
            return _resolve_existing_photo("o_Garbage_cover_Medium.webp")
        if "small" in n:
            return _resolve_existing_photo("o_Garbage_cover_Small.webp")
        return _resolve_existing_photo("o_Garbage_cover.webp")
    if "chalk" in n:
        return _resolve_existing_photo("o_Antchalk.webp")
    if "napth" in n or "nap " in n or "nap ball" in n:
        return _resolve_existing_photo("o_Napthelene balls.webp")
    if "tissue" in n or "tissur" in n:
        return _resolve_existing_photo("o_Tissuepacket.webp")
    if "sambar" in n or "sambr" in n:
        if "cup" in n or "pcs" in n:
            return _resolve_existing_photo("o_sambrani_pcs.webp")
        return _resolve_existing_photo("o_Sambrani.webp")
    if "agarb" in n or "oodu" in n:
        if "small" in n:
            return _resolve_existing_photo("o_oodubathi2.webp")
        return _resolve_existing_photo("o_oodubathi1.webp")
    if "coconut broom" in n or "hard broom" in n:
        return _resolve_existing_photo("o_Hardbroom.webp")
    if "soft broom" in n:
        return _resolve_existing_photo("o_Softbroom.webp")
    if "mop stick" in n:
        return _resolve_existing_photo("o_MopStick.webp")
    if "mop base" in n:
        return _resolve_existing_photo("o_Mop_base.webp")
    if "drain" in n:
        return _resolve_existing_photo("o_Drain_cleaner.webp")
    if "pethamb" in n or "peethamb" in n or "pitamb" in n or "silver" in n:
        return _resolve_existing_photo("o_Silvershine.webp")
    if "multi" in n:
        return _resolve_existing_photo("o_multicake.webp")
    if "soft cloth" in n or "checked cloth" in n:
        return _resolve_existing_photo("o_checked_cloth.webp")
    if "scrubber" in n:
        if "green" in n:
            return _resolve_existing_photo("o_Greenscrubber.webp")
        return _resolve_existing_photo("o_Steelscrubber.webp")
    if "odonil" in n or "odolin" in n or "air fresh" in n or "room fresh" in n:
        if "spray" in n:
            return _resolve_existing_photo("o_odonil_roomSpray.webp")
        if "gel" in n or "zipper" in n:
            return _resolve_existing_photo("o_odonil_zipper.webp")
        if "box" in n:
            return _resolve_existing_photo("o_RoomSpray_box.webp")
        return _resolve_existing_photo("o_odonil_Airfreshner.webp")
    if "box spray" in n or "ponnangai" in n and "spray" in n or "room spray" in n:
        return _resolve_existing_photo("o_RoomSpray_box.webp")
    if "bathroom spray" in n:
        return _resolve_existing_photo("o_odonil_roomSpray.webp")
    if "mini" in n and ("perfume" in n or "scent" in n):
        return _resolve_existing_photo("o_MiniScent.webp")
    if "bleach" in n:
        return _resolve_existing_photo("o_Bleaching.webp")
    if re.search(r"\bala\b", n):
        return _resolve_existing_photo("WOS_Ala.webp")
    if "soap oil" in n or "soapoil" in compact:
        return _resolve_existing_photo("professional.webp")

    # --- Liquid categories ---
    if "phen" in n and "compound" in n:
        return pick("5L_Phenyol_Compund.webp", "S_Phenyol_compound.webp", "C_Phenyol_compound.webp", "C_Phenyol_compound.webp")
    if "phen" in n:
        return pick("5L_Phenyol.webp", "S_Phenyol.webp", "C_Phenyol.webp", "C_Phenyol.webp")
    if "comfort" in n:
        return pick("5L_Comfort_blue.webp", "S_Comfort_blue.webp", "WOS_Comfort_blue.webp", "C_Comfort_blue.webp")
    if "clothwash" in compact or "cloth wash" in n:
        return pick("5L_Clothwash.webp", "S_Clothwash.webp", "WOS_Clothwash.webp", "C_Clothwash.webp")
    if "dishwash" in compact or "dish wash" in n:
        return pick("5L_Dishwash.webp", "S_Dishwash.webp", "WOS_Dishwash.webp", "C_Dishwash.webp")
    if "floor" in n and ("clean" in n or "wash" in n):
        return pick("5L_Floorcleaner_yellow.webp", "S_Floorwash_pink.webp", "WOS_Floorwash_pink.webp", "C_Floorwash_pink.webp")
    if "toilet" in n and "clean" in n:
        return pick("5L_Toiletcleaner.webp", "S_Toiletcleaner.webp", "WOS_Toiletcleaner.webp", "C_Toiletcleaner.webp")
    if "tiles" in n and "clean" in n:
        return pick("5L_Tilescleaner.webp", "S_Tilescleaner.webp", "C_Tilescleaner.webp", "C_Tilescleaner.webp")
    if "glass" in n and "clean" in n:
        return pick("5L_Glasscleaner.webp", "S_Glasscleaner.webp", "S_Glasscleaner.webp", "C_glasscleaner.webp")
    if "hand" in n and "wash" in n:
        return pick("S_Handwash_green.webp", "S_Handwash_pink.webp", "S_Handwash_yellow.webp", "S_Handwash_pink.webp")

    return None


def auto_map_product_photo(product_name: str, requested_image: str = None) -> str | None:
    """
    Given a product name (e.g. 'Comfort 1 Ltr') and an optional requested image from CSV/form,
    returns the best matching existing image filename (preferring .webp), or None if no file matches.
    """
    # 1. Prioritize an explicit requested image if it actually exists on disk
    if requested_image and requested_image.strip():
        resolved = _resolve_existing_photo(requested_image)
        if resolved:
            return resolved

    clean_name = product_name.strip().lower()

    # 2. Check exact match in known dictionary
    if clean_name in KNOWN_PHOTO_MAP:
        resolved = _resolve_existing_photo(KNOWN_PHOTO_MAP[clean_name])
        if resolved:
            return resolved

    # 3. Smart token/variant match (handles shopkeeper typos, '5 L' vs '5L', '1/2' vs 'half', etc.)
    smart = _smart_variant_match(clean_name)
    if smart:
        return smart

    # 4. Check substring match
    for key, filename in KNOWN_PHOTO_MAP.items():
        if key in clean_name or clean_name in key:
            resolved = _resolve_existing_photo(filename)
            if resolved:
                return resolved

    # 5. Never invent a broken filename that doesn't exist in photos/
    return None
