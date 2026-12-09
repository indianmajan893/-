#!/usr/bin/env python3
"""Reconcile JRA official horse-registration cancellation notices against the current registry."""
import os,re,time,json
from datetime import date
from urllib.parse import quote
import requests
from bs4 import BeautifulSoup

BASE="https://www.jra.go.jp"
SUPABASE_URL="https://kpnkegrmeqxrxwafnaka.supabase.co"
SUPABASE_KEY="sb_publishable_eQCvRkWLZ6zzYyxVyLojmQ_Ry5-BCDL"
IMPORT_URL=SUPABASE_URL+"/functions/v1/jra-registry-event-import"
S=requests.Session()
S.headers.update({"User-Agent":"Mozilla/5.0 (compatible; JRA-registry-event-sync/1.0)","Accept-Language":"ja-JP,ja;q=0.9"})

def norm(x):
    return re.sub(r"\s+"," ",str(x or "").replace("\u3000"," ")).strip()

def get(url):
    r=S.get(url,timeout=45);r.raise_for_status();r.encoding=r.apparent_encoding or "cp932";return r.text

def parse_date(text,url):
    m=re.search(r"(20\d{2})年\s*(\d{1,2})月\s*(\d{1,2})日",text)
    if m:
        try:return date(int(m.group(1)),int(m.group(2)),int(m.group(3)))
        except ValueError:pass
    m=re.search(r"/news/(20\d{2})(\d{2})/(\d{2})\d{2}\.html$",url)
    if m:
        try:return date(int(m.group(1)),int(m.group(2)),int(m.group(3)))
        except ValueError:pass
    m=re.search(r"/news/(20\d{2})(\d{2})/(\d{2})\.html$",url)
    if m:
        try:return date(int(m.group(1)),int(m.group(2)),int(m.group(3)))
        except ValueError:pass
    return None

def lookup_birth_year(name):
    url=SUPABASE_URL+"/rest/v1/jra_horse_registry?select=birth_year&horse_name=eq."+quote(name)+"&limit=3"
    r=S.get(url,headers={"apikey":SUPABASE_KEY},timeout=25)
    if not r.ok:return None
    years={x.get("birth_year") for x in r.json() if x.get("birth_year")}
    return next(iter(years)) if len(years)==1 else None

def main():
    today=date.today()
    months=[]
    for delta in (0,1):
        y=today.year;m=today.month-delta
        if m<=0:y-=1;m+=12
        months.append((y,m))
    links={}
    for y,m in months:
        url=f"{BASE}/news/{y}{m:02d}/index.html"
        try:soup=BeautifulSoup(get(url),"html.parser")
        except Exception as e:
            print(f"Index unavailable {url}: {e}");continue
        for a in soup.find_all("a",href=True):
            title=norm(a.get_text(" ",strip=True))
            if "競走馬登録抹消" not in title:continue
            target=requests.compat.urljoin(url,a["href"])
            if re.match(r"https://www\.jra\.go\.jp/news/20\d{4}/\d{6}\.html$",target):
                name=re.sub(r"^レース関連\s*","",title)
                name=re.sub(r"の競走馬登録抹消.*$","",name).strip()
                if len(name)>=2:links[target]=name
        time.sleep(.5)
    print(f"Found {len(links)} JRA horse deregistration notices")
    inserted=0
    for url,name in sorted(links.items()):
        try:
            html=get(url);soup=BeautifulSoup(html,"html.parser");text=norm(soup.get_text(" ",strip=True))
            event_date=parse_date(text,url)
            if not event_date:print(f"Date not parsed: {url}");continue
            # Compare notice dates with the latest fully finalized official registry snapshot.
            snapshot_resp=S.get(SUPABASE_URL+"/rest/v1/jra_horse_registry",params={"select":"registration_snapshot_date","raw_payload->>status_scope":"eq.current_official_registry","order":"registration_snapshot_date.desc","limit":"1"},headers={"apikey":SUPABASE_KEY},timeout=25)
            snapshot=date(2026,11,30)
            if snapshot_resp.ok and snapshot_resp.json():
                snapshot=date.fromisoformat(snapshot_resp.json()[0]["registration_snapshot_date"])
            if event_date<=snapshot:continue
            birth=re.search(r"生年月日\s*(20\d{2})年",text)
            if not birth: birth=re.search(r"(20\d{2})年\s*\d{1,2}月\s*\d{1,2}日生まれ",text)
            birth_year=int(birth.group(1)) if birth else lookup_birth_year(name)
            if not birth_year:
                print(f"Birth year not verified; leaving event pending: {name} {event_date}")
                continue
            profile_links=[requests.compat.urljoin(url,a["href"]) for a in soup.find_all("a",href=True) if "accessU.html" in a["href"]]
            payload={
                "article_title":norm(soup.find("h1").get_text(" ",strip=True) if soup.find("h1") else name),
                "article_excerpt":text[:1400],
                "profile_urls":profile_links[:3],
                "stable_area":"美浦" if "美浦" in text else ("栗東" if "栗東" in text else None),
                "sync_method":"official_jra_news_monthly_index"
            }
            event={"horse_name":name,"birth_year":birth_year,"event_type":"retired",
                   "event_date":event_date.isoformat(),"source_url":url,"payload":payload}
            r=S.post(IMPORT_URL,json={"events":[event]},headers={
                "apikey":SUPABASE_KEY,"Authorization":"Bearer "+os.environ["JRA_OIDC_TOKEN"],
                "Content-Type":"application/json"
            },timeout=60)
            data=r.json()
            if not r.ok:raise RuntimeError(f"HTTP {r.status_code}: {data}")
            print(json.dumps(data,ensure_ascii=False));inserted+=1
        except Exception as e:print(f"Event import failed {name}: {e}")
        time.sleep(1.0)
    print(f"Official retirement events reconciled: {inserted}")

if __name__=="__main__":main()
