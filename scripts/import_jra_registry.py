#!/usr/bin/env python3
"""OCR JRA's official age-2+ registered-horse PDFs and import a dated registry snapshot."""
import os, re, sys, json, time, subprocess, tempfile
from pathlib import Path
from datetime import date, datetime
from collections import defaultdict

import cv2
import numpy as np
import pytesseract
import requests
from bs4 import BeautifulSoup
from pytesseract import Output

JRA_INDEX = "https://www.jra.go.jp/datafile/resist/index.html"
SUPABASE_URL = "https://kpnkegrmeqxrxwafnaka.supabase.co"
SUPABASE_KEY = "sb_publishable_eQCvRkWLZ6zzYyxVyLojmQ_Ry5-BCDL"
IMPORT_URL = SUPABASE_URL + "/functions/v1/jra-current-registry-import"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": UA, "Accept-Language": "ja-JP,ja;q=0.9"})

# Ratios measured from the official JRA registry PDF table layout.
COL_BOUNDS = [0.0, 0.340, 0.415, 0.447, 0.482, 0.514, 0.571, 0.656, 0.739, 0.877, 1.0]
PDF_RE = re.compile(r"registration_(?:miho|ritto)(?:1|2|3-[1-3])\.pdf$")

def normalize_text(s):
    return re.sub(r"\s+", " ", str(s or "").replace("\u3000", " ")).strip()

def normalize_japanese_name(s):
    s = normalize_text(s)
    compact = s.replace(" ", "")
    if re.fullmatch(r"[\u3040-\u30ff\u3400-\u9fffー・々〆ヵヶ]+", compact):
        return compact
    return s

def get_snapshot_date(html):
    soup = BeautifulSoup(html, "html.parser")
    text = soup.get_text(" ", strip=True)
    m = re.search(r"(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日", text)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
    m = re.search(r"(\d{1,2})月\s*(\d{1,2})日", text)
    if not m:
        raise RuntimeError("Could not identify the official JRA registry snapshot date.")
    now = date.today()
    year = now.year - 1 if int(m.group(1)) > now.month else now.year
    return date(year, int(m.group(1)), int(m.group(2))).isoformat()

def get_pdf_links(html):
    soup = BeautifulSoup(html, "html.parser")
    found = {}
    for a in soup.find_all("a", href=True):
        href = a["href"]
        filename = href.split("/")[-1].split("?")[0]
        if PDF_RE.fullmatch(filename):
            url = requests.compat.urljoin(JRA_INDEX, href)
            found[filename] = url
    required = {
        f"registration_{stable}{age}.pdf"
        for stable in ("miho", "ritto") for age in ("1", "2")
    }
    required |= {
        f"registration_{stable}3-{part}.pdf"
        for stable in ("miho", "ritto") for part in (1, 2, 3)
    }
    missing = sorted(required - set(found))
    if missing:
        raise RuntimeError("Missing age-2+ JRA registry PDFs: " + ", ".join(missing))
    return [(name, found[name]) for name in sorted(required)]

def group_nearby(values, gap=2):
    groups = []
    for v in values:
        if not groups or v - groups[-1][-1] > gap:
            groups.append([int(v)])
        else:
            groups[-1].append(int(v))
    return [int(round(sum(g) / len(g))) for g in groups]

def horizontal_rules(gray):
    h, w = gray.shape
    x0, x1 = int(w * 0.075), int(w * 0.925)
    binary = cv2.threshold(gray, 175, 255, cv2.THRESH_BINARY_INV)[1]
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (max(40, int((x1-x0)*0.48)), 1))
    horizontal = cv2.morphologyEx(binary, cv2.MORPH_OPEN, kernel)
    projection = np.sum(horizontal[:, x0:x1] > 0, axis=1)
    ys = np.where(projection > (x1-x0)*0.48)[0]
    return group_nearby(ys, gap=3), x0, x1

def row_columns(row_img, table_width):
    data = pytesseract.image_to_data(
        row_img, lang="jpn+eng",
        config="--oem 1 --psm 6 -c preserve_interword_spaces=1",
        output_type=Output.DICT
    )
    groups = [defaultdict(list) for _ in range(10)]
    confidences = []
    for i, raw in enumerate(data["text"]):
        word = normalize_text(raw)
        if not word:
            continue
        try:
            conf = float(data["conf"][i])
        except Exception:
            conf = -1
        if conf >= 0:
            confidences.append(conf)
        left = float(data["left"][i])
        width = float(data["width"][i])
        center = (left + width/2) / max(1, table_width)
        col = next((j for j in range(10) if COL_BOUNDS[j] <= center < COL_BOUNDS[j+1]), 9)
        key = (int(data["block_num"][i]), int(data["par_num"][i]), int(data["line_num"][i]))
        groups[col][key].append((left, word, int(data["top"][i])))
    cols = []
    for group in groups:
        lines = sorted(group.values(), key=lambda parts: min(x[2] for x in parts))
        cols.append("\n".join(" ".join(x[1] for x in sorted(parts, key=lambda z:z[0])) for parts in lines))
    confidence = int(round(sum(confidences)/len(confidences))) if confidences else 0
    return cols, confidence

def page_registration_candidates(gray):
    data = pytesseract.image_to_data(
        gray, lang="jpn+eng",
        config="--oem 1 --psm 6 -c preserve_interword_spaces=1",
        output_type=Output.DICT
    )
    lines = defaultdict(list)
    for i, raw in enumerate(data["text"]):
        word = normalize_text(raw)
        if not word:
            continue
        key = (int(data["block_num"][i]), int(data["par_num"][i]), int(data["line_num"][i]))
        lines[key].append((int(data["left"][i]), int(data["top"][i]), int(data["height"][i]), word))
    found = {}
    for parts in lines.values():
        parts = sorted(parts, key=lambda x:x[0])
        line_text = " ".join(x[3] for x in parts)
        m = re.search(r"(20\d{2})\s*[-ー－]\s*(\d{4,6})", line_text)
        if not m:
            continue
        reg = m.group(1)+"-"+m.group(2)
        y = int(round(sum(x[1]+x[2]/2 for x in parts)/len(parts)))
        if reg not in found or y < found[reg]:
            found[reg] = y
    return sorted([(reg,y) for reg,y in found.items()],key=lambda x:x[1])

def parse_row(cols, confidence, page, doc_name):
    if len(cols) != 10:
        return None
    horse_cell, price_cell, breed_cell, sex_cell, color_cell, sire_cell, dam_cell, damsire_cell, farm_cell, owner_cell = cols
    reg_match = re.search(r"(20\d{2})\s*[-ー－]\s*(\d{4,6})", horse_cell)
    if not reg_match:
        return None
    reg = reg_match.group(1) + "-" + reg_match.group(2)
    name_raw = re.sub(r"20\d{2}\s*[-ー－]\s*\d{4,6}", "", horse_cell)
    name_raw = re.sub(r"※?\s*市場取引馬|初出走\s*JRA|初出走JRA|市場取引馬", "", name_raw)
    name = normalize_japanese_name(name_raw.replace("\n", " "))
    name = re.sub(r"^[外地]\s*", "", name)
    name = re.sub(r"^[\W_]+|[\W_]+$", "", name)
    name = "".join(re.findall(r"[\u3040-\u30ff\u3400-\u9fffー・々〆ヵヶ]", name))
    if len(name) < 2:
        return None

    sex_text = normalize_text(sex_cell)
    sex_match = re.search(r"(牡|牝|騸|せん|セン|騙)", sex_text)
    age_match = re.search(r"(?:牡|牝|騸|せん|セン|騙)\s*([1-9]|1[0-5])", sex_text)
    if not age_match:
        age_match = re.search(r"\b([1-9]|1[0-5])\b", sex_text)
    sex = None
    if sex_match:
        sex = "騸" if sex_match.group(1) in ("騸", "せん", "セン", "騙") else sex_match.group(1)
    age = int(age_match.group(1)) if age_match else None
    color_text = normalize_text(color_cell)
    color_match = re.search(r"(黒鹿|青鹿|栃栗|青毛|芦毛|鹿毛|栗毛|白毛|鹿|栗|青|芦|白)", color_text)
    color = color_match.group(1) if color_match else None

    def first_nonempty(cell):
        lines = [normalize_text(x) for x in cell.splitlines() if normalize_text(x)]
        return normalize_japanese_name(lines[0]) if lines else None

    sire = first_nonempty(sire_cell)
    dam = first_nonempty(dam_cell)
    damsire = first_nonempty(damsire_cell)

    birth_match = re.search(r"(20\d{2})\s*[.．/\-]\s*(\d{1,2})\s*[.．/\-]\s*(\d{1,2})", farm_cell)
    birth_date = None
    if birth_match:
        try:
            birth_date = date(int(birth_match.group(1)), int(birth_match.group(2)), int(birth_match.group(3))).isoformat()
        except ValueError:
            birth_date = None
    farm_lines = [normalize_text(x) for x in farm_cell.splitlines() if normalize_text(x)]
    if birth_match:
        farm_lines = [x for x in farm_lines if not re.search(r"20\d{2}.*\d{1,2}.*\d{1,2}", x)]
    breeder = normalize_text(" ".join(farm_lines)) or None

    owner_text = normalize_text(owner_cell)
    trainer_match = re.search(r"[（(]\s*([^）)]+)\s*[）)]", owner_text)
    trainer = normalize_text(trainer_match.group(1)) if trainer_match else None
    owner = normalize_text(re.sub(r"[（(]\s*[^）)]+\s*[）)]", "", owner_text)) or None

    return {
        "registration_number": reg, "horse_name": name, "sex": sex, "age": age,
        "color": color, "sire_name": sire, "dam_name": dam, "damsire_name": damsire,
        "breeder": breeder, "owner_name": owner, "trainer_name": trainer,
        "birth_date": birth_date, "page": page, "confidence": confidence,
        "ocr_text": " | ".join(normalize_text(x) for x in cols if normalize_text(x))[:700],
        "doc_name": doc_name
    }

def parse_pdf(pdf_path, doc_name):
    prefix = str(pdf_path.with_suffix("")) + "-page"
    subprocess.run(["pdftoppm", "-r", "300", "-png", str(pdf_path), prefix], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    pages = sorted(pdf_path.parent.glob(pdf_path.stem + "-page-*.png"), key=lambda p:int(re.search(r"-(\d+)\.png$",p.name).group(1)))
    records = {}
    candidate_rows = 0
    skipped_rows = 0
    for page_no, page_path in enumerate(pages, start=1):
        img = cv2.imread(str(page_path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        rules, x0, x1 = horizontal_rules(img)
        candidates = page_registration_candidates(img)
        if not candidates:
            continue
        candidate_rows += len(candidates)
        gaps = [candidates[i+1][1]-candidates[i][1] for i in range(len(candidates)-1)
                if candidates[i+1][1]-candidates[i][1] > 30]
        row_gap = float(np.median(gaps)) if gaps else 140.0
        for reg, y in candidates:
            # Registration number is printed near the bottom of each horse row.
            top = max(0,int(y-row_gap*0.82))
            bottom = min(img.shape[0],int(y+row_gap*0.18))
            crop = img[top:bottom,x0:x1]
            if crop.size == 0:
                skipped_rows += 1
                continue
            crop = cv2.resize(crop,None,fx=1.35,fy=1.35,interpolation=cv2.INTER_CUBIC)
            cols, confidence = row_columns(crop,crop.shape[1])
            if not re.search(r"20\d{2}\s*[-ー－]\s*\d{4,6}",cols[0]):
                cols[0] = (cols[0]+"\n"+reg).strip()
            row = parse_row(cols,confidence,page_no,doc_name)
            if row is None:
                right = int(crop.shape[1]*COL_BOUNDS[1])
                name_crop = crop[:,0:max(1,right)]
                name_crop = cv2.resize(name_crop,None,fx=1.8,fy=1.8,interpolation=cv2.INTER_CUBIC)
                fallback = pytesseract.image_to_string(name_crop,lang="jpn+eng",config="--oem 1 --psm 6")
                cols[0] = fallback+"\n"+reg
                row = parse_row(cols,confidence,page_no,doc_name)
            if row:
                row["registration_number"] = reg
                old = records.get(reg)
                if old is None or row["confidence"] > old["confidence"]:
                    records[reg] = row
            else:
                skipped_rows += 1
    return list(records.values()), len(pages), candidate_rows, skipped_rows

def post_json(payload):
    r = SESSION.post(IMPORT_URL, json=payload, headers={"apikey":SUPABASE_KEY,"Authorization":"Bearer "+os.environ["JRA_OIDC_TOKEN"],"Content-Type":"application/json"}, timeout=180)
    try:
        data = r.json()
    except Exception:
        data = {"raw":r.text[:1000]}
    if not r.ok:
        raise RuntimeError(f"Registry import failed HTTP {r.status_code}: {data}")
    return data

def main():
    langs = subprocess.check_output(["tesseract","--list-langs"], text=True, stderr=subprocess.STDOUT)
    if "jpn" not in langs or "eng" not in langs:
        raise RuntimeError("Tesseract jpn and eng language packs are required.")
    page = SESSION.get(JRA_INDEX, timeout=45)
    page.raise_for_status()
    page.encoding = page.apparent_encoding or "cp932"
    snapshot = get_snapshot_date(page.text)
    links = get_pdf_links(page.text)
    print(f"JRA registry snapshot: {snapshot}; age-1+ PDFs: {len(links)}")

    # If a complete official snapshot is already present, avoid reprocessing the same PDFs.
    view = SESSION.get(SUPABASE_URL+"/rest/v1/jra_current_registry_snapshot?select=snapshot_date,registered_horses",
                       headers={"apikey":SUPABASE_KEY}, timeout=30)
    if view.ok:
        rows = view.json()
        if rows and rows[0].get("registered_horses",0)>0 and rows[0].get("snapshot_date")==snapshot:
            print("Current official registry snapshot already imported; skipping.")
            return

    with tempfile.TemporaryDirectory(prefix="jra-registry-") as tmp:
        root=Path(tmp)
        for doc_name, url in links:
            print(f"Downloading {doc_name}")
            response=SESSION.get(url, timeout=90)
            response.raise_for_status()
            pdf_path=root/doc_name
            pdf_path.write_bytes(response.content)
            records,page_count,candidate_rows,skipped_rows=parse_pdf(pdf_path,doc_name)
            print(f"{doc_name}: {len(records)} rows / {candidate_rows} candidate rows / {skipped_rows} skipped / {page_count} pages")
            if len(records)<50 or candidate_rows < page_count*5:
                raise RuntimeError(f"Too few OCR rows from {doc_name}; refusing partial registry import.")
            payload={
                "snapshot_date":snapshot,"source_url":url,"doc_name":doc_name,
                "page_count":page_count,"candidate_rows":candidate_rows,"rows_skipped_by_parser":skipped_rows,"records":records
            }
            result=post_json(payload)
            print(json.dumps(result,ensure_ascii=False))
            time.sleep(11)
        final=post_json({"finalize":True,"snapshot_date":snapshot})
        print("Finalized official registry snapshot:",json.dumps(final,ensure_ascii=False))

if __name__=="__main__":
    main()
