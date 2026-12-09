(() => {
  const SUPABASE_URL = "https://kpnkegrmeqxrxwafnaka.supabase.co";
  const SUPABASE_KEY = "sb_publishable_eQCvRkWLZ6zzYyxVyLojmQ_Ry5-BCDL";
  const BET_LABELS = {win:"単勝",place:"複勝",bracket_quinella:"枠連",quinella:"馬連",wide:"ワイド",exacta:"馬単",trio:"三連複",trifecta:"三連単"};
  let db = null, races = [], selectedRace = null;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const jstDate = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const fmtTime = (v) => v ? new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit"}).format(new Date(v)) : "--:--";
  const fmtOdds = (v) => Number.isFinite(Number(v)) ? Number(v).toFixed(1) : "—";
  function setStatus(msg, good=false){$("system-status").textContent=msg;$("system-status").style.color=good?"#5bd1a0":"#e4b85e";}
  function calcEv(prob, odds){ if(!(prob>=0&&prob<=1&&odds>0)) return null; return prob*odds-1; }
  function renderRaces(){
    const venue=$("venue-filter").value, status=$("status-filter").value;
    const rows=races.filter(r=>(!venue||r.venue_name===venue)&&(!status||r.status===status));
    $("race-list").innerHTML=rows.length?rows.map(r=>`<button class="race-item ${selectedRace?.race_key===r.race_key?"selected":""}" data-race="${esc(r.race_key)}"><span class="race-no">${String(r.race_no).padStart(2,"0")}R</span><span><span class="race-name">${esc(r.race_name||r.venue_name+" "+r.race_no+"R")}</span><span class="race-meta">${esc(r.venue_name)} · ${esc(r.surface||"")} ${r.distance_m?esc(r.distance_m)+"m":""} · ${r.field_size??"?"}頭</span></span><span class="race-time">${fmtTime(r.start_at)}<span class="status">${esc({scheduled:"発売前",open:"発売中",closed:"締切",finished:"確定",cancelled:"中止"}[r.status]||r.status)}</span></span></button>`).join(""):'<div class="empty-state">この日付のレース情報はまだ登録されていません。<br>データ取得元の接続後、自動で表示されます。</div>';
    document.querySelectorAll("[data-race]").forEach(b=>b.addEventListener("click",()=>loadRace(b.dataset.race)));
    $("stat-races").textContent=races.length;
  }
  async function loadRaceList(){
    if(!db) return;
    const day=$("race-date").value;
    let q=db.from("races").select("*").eq("race_date",day).order("start_at",{ascending:true});
    const {data,error}=await q;
    if(error) throw error;
    races=data||[];
    const venues=[...new Set(races.map(r=>r.venue_name))].sort();
    const old=$("venue-filter").value;
    $("venue-filter").innerHTML='<option value="">すべての競馬場</option>'+venues.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
    $("venue-filter").value=venues.includes(old)?old:"";
    renderRaces();
    $("stat-analyzed").textContent="0";
    $("stat-value").textContent="0";
    if(!races.length){$("race-detail").innerHTML='<div class="empty-state">対象日のレースデータは未取得です。<br>JRA公式・契約データの接続完了後に表示されます。</div>';selectedRace=null;}
  }
  async function loadRace(key){
    const race=races.find(r=>r.race_key===key); if(!race)return; selectedRace=race; renderRaces();
    $("race-detail").innerHTML='<div class="empty-state">詳細データを取得しています。</div>';
    const [entriesRes,oddsRes,recsRes,lapRes,resultRes]=await Promise.all([
      db.from("entries").select("*").eq("race_key",key).order("horse_number"),
      db.from("odds_snapshots").select("*").eq("race_key",key).order("captured_at",{ascending:false}).limit(100),
      db.from("recommendations").select("*").eq("race_key",key).order("expected_roi",{ascending:false}).limit(30),
      db.from("lap_splits").select("*").eq("race_key",key).order("split_no"),
      db.from("race_results").select("*").eq("race_key",key).maybeSingle()
    ]);
    for(const x of [entriesRes,oddsRes,recsRes,lapRes,resultRes])if(x.error)throw x.error;
    const entries=entriesRes.data||[],odds=oddsRes.data||[],recs=recsRes.data||[],laps=lapRes.data||[];
    $("race-detail").innerHTML=`
      <h3 class="detail-title">${esc(race.race_name||race.venue_name+" "+race.race_no+"R")}</h3>
      <div class="detail-meta">${esc(race.race_date)} · ${esc(race.venue_name)} · ${fmtTime(race.start_at)} · ${esc(race.surface||"")} ${race.distance_m??"—"}m · ${esc(race.going||"馬場未発表")}</div>
      <div class="notice">オッズ・推定確率の取得時刻を確認してから判断してください。現在はデータ供給元が未接続のため、買い目を推奨していません。</div>
      <div class="section-title">出走馬・基礎情報（${entries.length}頭）</div>
      ${entries.length?`<div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬番 / 馬名</th><th>騎手</th><th>斤量</th><th>馬体重</th><th>単勝</th></tr></thead><tbody>${entries.map(e=>`<tr><td>${esc(e.horse_number)}. ${esc(e.horse_name)}</td><td>${esc(e.jockey_name||"—")}</td><td>${esc(e.carried_weight??"—")}</td><td>${esc(e.body_weight??"—")}</td><td>${fmtOdds(e.odds_win)}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty-state">出馬表データ未取得</div>'}
      <div class="section-title">全券種・期待値分析</div>
      ${recs.length?`<table class="bet-table"><thead><tr><th>券種 / 買い目</th><th>オッズ</th><th>期待ROI</th><th>推奨額</th></tr></thead><tbody>${recs.map(x=>`<tr><td>${esc(BET_LABELS[x.bet_type]||x.bet_type)} · ${esc(JSON.stringify(x.selection))}</td><td>${fmtOdds(x.odds_at_calculation)}</td><td>${(Number(x.expected_roi)*100).toFixed(1)}%</td><td>¥${Number(x.recommended_stake_yen).toLocaleString("ja-JP")}</td></tr>`).join("")}</tbody></table>`:'<div class="empty-state">確率モデル・オッズデータが揃うまで期待値ランキングは表示しません。</div>'}
      <div class="section-title">レースラップ</div>
      ${laps.length?`<div class="filter-row">${laps.map(l=>`<span class="tag">${esc(l.distance_from_start_m??l.split_no*200)}m ${(l.split_ms/1000).toFixed(1)}秒</span>`).join("")}</div>`:'<div class="empty-state">ラップデータ未取得。レース全体ラップと各馬個別ラップは別データとして管理します。</div>'}
      <div class="section-title">オッズ更新履歴</div>
      <div class="subtle">${odds.length?esc(new Date(odds[0].captured_at).toLocaleString("ja-JP"))+" 時点のデータを取得":"オッズデータ未取得"}</div>
      <div class="section-title">確定結果</div><div class="subtle">${resultRes.data?"確定結果データあり":"未確定または結果未取得"}</div>`;
    $("last-updated").textContent="詳細取得 "+new Date().toLocaleTimeString("ja-JP");
  }
  async function loadSources(){
    const {data,error}=await db.from("source_registry").select("*").order("provider_name");
    if(error)throw error;
    const items=data||[];
    $("stat-sources").textContent=items.filter(s=>s.license_status==="approved").length+"/"+items.length;
    $("source-list").innerHTML=items.map(s=>`<article class="source-card"><strong>${esc(s.provider_name)}</strong><p>${esc(s.notes||"取得条件確認中")}</p><span class="source-state ${s.license_status==="approved"?"approved":""}">${esc({approved:"利用条件確認済み",review_required:"利用条件の確認が必要",restricted:"制限あり",blocked:"利用不可"}[s.license_status]||s.license_status)} · ${s.enabled?"取得有効":"未接続"}</span></article>`).join("");
  }
  async function refresh(){
    try{await loadRaceList();await loadSources();$("last-updated").textContent="画面更新 "+new Date().toLocaleTimeString("ja-JP");setStatus("DB接続正常",true);}
    catch(e){console.error(e);setStatus("データ取得エラー");$("race-list").innerHTML='<div class="empty-state">データベース接続または読み込みに失敗しました。設定とRLSを確認してください。</div>';}
  }
  window.addEventListener("DOMContentLoaded",async()=>{
    $("race-date").value=jstDate();
    $("venue-filter").addEventListener("change",renderRaces);
    $("status-filter").addEventListener("change",renderRaces);
    $("race-date").addEventListener("change",refresh);
    $("refresh-btn").addEventListener("click",refresh);
    if(!window.supabase){setStatus("Supabase SDK読込失敗");return;}
    db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
    await refresh();
    // UI refresh only; upstream collection cadence is controlled by each provider's license and delivery schedule.
    setInterval(()=>refresh(),60000);
  });
  window.KeibaAnalytics={calcEv,betLabels:BET_LABELS};
})();