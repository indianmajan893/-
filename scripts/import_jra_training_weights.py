#!/usr/bin/env python3
"""Import JRA's publicly released post-training body-weight measurements."""
import os, re, json, time
from datetime import date
import requests
from bs4 import BeautifulSoup

BASE="https://www.jra.go.jp"
SUPABASE_URL="https://kpnkegrmeqxrxwafnaka.supabase.co"
SUPABASE_KEY="sb_publishable_eQCvRkWLZ6zzYyxVyLojmQ_Ry5-BCDL"
IMPORT_URL=SUPABASE_URL+"/functions/v1/jra-training-weight-import"
UA="Mozilla/5.0 (compatible; JRA-public-training-weight-import/1.0)"
S=requests.Session()
S.headers.update({"User-Agent":UA,"Accept-Language":"ja-JP,ja;q=0.9"})

def norm(x):
    return re.sub(r"\s+"," ",str(x or "").replace("\u3000"," ")).strip()

def get(url):
    r=S.get(url,timeout=45)
    r.raise_for_status()
    r.encoding=r.apparent_encoding or "cp932"
    return r.text

def parse_article(url,html,link_title=""):
    soup=BeautifulSoup(html,"html.parser")
    title=norm(soup.find("h1").get_text(" ",strip=True) if soup.find("h1") else soup.title.get_text(" ",strip=True))
    text=norm(soup.get_text(" ",strip=True))
    pm=re.search(r"(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日",text)
    if not pm:
        m=re.search(r"/news/(20\d{2})(\d{2})/\d{6}\.html$",url)
        if not m: return None
        pub=date(int(m.group(1)),int(m.group(2)),1)
    else:
        pub=date(int(pm.group(1)),int(pm.group(2)),int(pm.group(3)))
    race_name=norm(link_title)
    race_name=re.sub(r"^レース関連\s*","",race_name)
    race_name=re.sub(r"\s*出走馬の?「?調教後の馬体重」?.*$","",race_name).strip()
    if not race_name:
        race_name=re.sub(r"\s*出走馬の?「?調教後の馬体重」?.*$","",title).strip()
    records=[]
    for table in soup.find_all("table"):
        trs=table.find_all("tr")
        if len(trs)<2: continue
        header=None
        for tr in trs[:3]:
            cells=[norm(c.get_text(" ",strip=True)) for c in tr.find_all(["th","td"])]
            if any("馬名" in c for c in cells) and any("体重" in c for c in cells):
                header=cells
                break
        # JRA table order: frame, horse number, horse name, post-training weight,
        # measurement date, measurement location, trainer, stable, previous-race weight.
        if header:
            hidx=next((i for i,c in enumerate(header) if "馬名" in c),2)
            widx=next((i for i,c in enumerate(header) if "体重" in c and ("調教" in c or "後" in c)),3)
            didx=next((i for i,c in enumerate(header) if "計量日" in c or "測定日" in c),4)
            lidx=next((i for i,c in enumerate(header) if "場所" in c or "計量場所" in c),5)
            tidx=next((i for i,c in enumerate(header) if "調教師" in c),6)
            sidx=next((i for i,c in enumerate(header) if "所属" in c),7)
            pidx=next((i for i,c in enumerate(header) if "前走" in c),8)
        else:
            # Some JRA pages render the table without explicit header cells.
            # Support both the 9-column and 8-column variants.
            hidx,widx,didx,lidx,tidx,sidx,pidx=(2,3,4,5,6,7,8)
        for tr in trs:
            cells=[norm(c.get_text(" ",strip=True)) for c in tr.find_all(["td","th"])]
            if not header and len(cells)==8:
                hi,wi,di,li,ti,si,pi=(1,2,3,4,5,6,7)
            else:
                hi,wi,di,li,ti,si,pi=(hidx,widx,didx,lidx,tidx,sidx,pidx)
            if len(cells)<=max(hi,wi,di,li,ti,si): continue
            name=cells[hi]
            weight_match=re.search(r"\b([2-8]\d{2})\b",cells[wi])
            dm=re.search(r"(\d{1,2})月\s*(\d{1,2})日",cells[di])
            if not name or len(name)<2 or not weight_match or not dm: continue
            try:
                training=date(pub.year,int(dm.group(1)),int(dm.group(2)))
            except ValueError:
                continue
            if (training-pub).days>1 or (training-pub).days < -7:
                # JRA announces the measurement after the workout; keep only the same
                # week and reject malformed OCR/table dates.
                continue
            prev=None
            if pi<len(cells):
                pmatch=re.search(r"\b([2-8]\d{2})\b",cells[pi])
                if pmatch: prev=int(pmatch.group(1))
            if prev is None:
                # Some JRA table variants have an extra header cell; the
                # previous-race weight is the last remaining 3-digit cell.
                for ci in range(len(cells)-1,-1,-1):
                    if ci==wi: continue
                    pmatch=re.fullmatch(r"\s*([2-8]\d{2})\s*",cells[ci])
                    if pmatch:
                        prev=int(pmatch.group(1));break
            location=cells[li] if li<len(cells) else ""
            trainer=cells[ti] if ti<len(cells) else ""
            stable=cells[si] if si<len(cells) else ""
            stable_area="美浦" if "美浦" in stable else ("栗東" if "栗東" in stable else None)
            records.append({
                "horse_name":name,"race_name":race_name,"training_date":training.isoformat(),
                "measured_weight_kg":int(weight_match.group(1)),
                "previous_race_weight_kg":prev,
                "measurement_location":location,"stable_area":stable_area,
                "trainer_name":trainer,"race_date":None,
                "raw_payload":{"table_cells":cells,"article_title":title,"index_link_title":link_title,"published_date":pub.isoformat()}
            })
    # Fallback for JRA pages whose responsive markup does not expose a normal table.
    if not records:
        tokens=[norm(t) for t in soup.get_text(" | ",strip=True).split("|")]
        for i in range(max(0,len(tokens)-8)):
            frame,number,name,weight,day,location,trainer,stable,previous=tokens[i:i+9]
            if not frame.isdigit() or not number.isdigit() or len(name)<2:
                continue
            wm=re.fullmatch(r"(\d{3})(?:kg)?",weight.replace(" ",""))
            dm=re.search(r"(\d{1,2})月\s*(\d{1,2})日",day)
            if not wm or not dm or not (("美浦" in location or "栗東" in location or "東京" in location) and ("美浦" in stable or "栗東" in stable)):
                continue
            try:
                training=date(pub.year,int(dm.group(1)),int(dm.group(2)))
            except ValueError:
                continue
            if (training-pub).days>1 or (training-pub).days < -7:
                continue
            pm=re.search(r"(\d{3})",previous)
            records.append({
                "horse_name":name,"race_name":race_name,"training_date":training.isoformat(),
                "measured_weight_kg":int(wm.group(1)),
                "previous_race_weight_kg":int(pm.group(1)) if pm else None,
                "measurement_location":location,"stable_area":"美浦" if "美浦" in stable else "栗東",
                "trainer_name":trainer,"race_date":None,
                "raw_payload":{"fallback_tokens":tokens[i:i+9],"article_title":title,"index_link_title":link_title,"published_date":pub.isoformat()}
            })
    if not records:
        print(f"DEBUG no table rows: {url}; tables={len(soup.find_all('table'))}; tr={len(soup.find_all('tr'))}; text={text[:800]}")
    # Deduplicate horse names within the same official article.
    unique={r["horse_name"]:r for r in records}
    return {"source_url":url,"source_published_at":pub.isoformat(),"records":list(unique.values())} if unique else None

def main():
    existing=S.get(SUPABASE_URL+"/rest/v1/jra_training_body_weights?select=source_url,race_name&limit=2000",
        headers={"apikey":SUPABASE_KEY},timeout=30)
    known=set()
    if existing.ok:
        known={x["source_url"]:x.get("race_name") for x in existing.json()}
    articles={}
    for year in (2025,2026):
        for month in range(1,13):
            if year==2026 and month>date.today().month: continue
            url=f"{BASE}/news/{year}{month:02d}/index.html"
            try:
                soup=BeautifulSoup(get(url),"html.parser")
            except Exception as e:
                print(f"Index unavailable {url}: {e}")
                continue
            for a in soup.find_all("a",href=True):
                title=norm(a.get_text(" ",strip=True))
                href=a["href"]
                if "調教後の馬体重" not in title: continue
                target=requests.compat.urljoin(url,href)
                if re.match(r"https://www\.jra\.go\.jp/news/20\d{4}/\d{6}\.html$",target):
                    articles[target]=title
            time.sleep(.4)
    print(f"Found {len(articles)} official training-weight articles; already imported {sum(1 for u in articles if u in known and known[u])}")
    imported=0
    for url,title in sorted(articles.items()):
        if url in known and known[url]: continue
        try:
            parsed=parse_article(url,get(url),title)
            if not parsed:
                print(f"No parsable table: {url} | {title}")
                continue
            response=S.post(IMPORT_URL,json=parsed,headers={
                "apikey":SUPABASE_KEY,
                "Authorization":"Bearer "+os.environ["JRA_OIDC_TOKEN"],
                "Content-Type":"application/json"
            },timeout=90)
            data=response.json()
            if not response.ok: raise RuntimeError(f"HTTP {response.status_code}: {data}")
            print(json.dumps(data,ensure_ascii=False))
            imported+=int(data.get("records_upserted",0))
        except Exception as e:
            print(f"Import failed {url}: {e}")
        time.sleep(1.2)
    print(f"Training-weight records imported/updated: {imported}")

if __name__=="__main__":
    main()
