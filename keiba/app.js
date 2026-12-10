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
  const fmtRaceTime = (ms) => { if(!Number.isFinite(Number(ms))||Number(ms)<=0)return "—"; const n=Number(ms); return Math.floor(n/60000)+":"+String(((n%60000)/1000).toFixed(1)).padStart(4,"0"); };
  function setStatus(msg, good=false){$("system-status").textContent=msg;$("system-status").style.color=good?"#5bd1a0":"#e4b85e";}
  function calcEv(prob, odds){ if(!(prob>=0&&prob<=1&&odds>0)) return null; return prob*odds-1; }
  function renderRaces(){
    const venue=$("venue-filter").value, status=$("status-filter").value;
    const rows=races.filter(r=>(!venue||r.venue_name===venue)&&(!status||r.status===status));
    $("race-list").innerHTML=rows.length?rows.map(r=>`<button class="race-item ${selectedRace?.race_key===r.race_key?"selected":""}" data-race="${esc(r.race_key)}"><span class="race-no">${String(r.race_no).padStart(2,"0")}R</span><span><span class="race-name">${esc(r.race_name||r.venue_name+" "+r.race_no+"R")}</span><span class="race-meta">${esc(r.venue_name)} · ${esc(r.surface||"")} ${r.distance_m?esc(r.distance_m)+"m":""} · ${r.field_size??"?"}頭</span></span><span class="race-time">${fmtTime(r.start_at)}<span class="status">${esc({scheduled:"発売前",open:"発売中",closed:"締切",finished:"確定",cancelled:"中止"}[r.status]||r.status)}</span></span></button>`).join(""):'<div class="empty-state">この日付のレース情報はまだ登録されていません。<br>データ取得元の接続後、自動で表示されます。</div>';
    document.querySelectorAll("[data-race]").forEach(b=>b.addEventListener("click",()=>loadRace(b.dataset.race)));
    $("stat-races").textContent=races.length;
  }
  async function loadAvailableRaceDates(preferredDate){
    if(!db)throw new Error("Supabaseクライアントが初期化されていません");
    if(typeof window.flatpickr!=="function")throw new Error("日付カレンダーの読み込みに失敗しました");
    const datesSet=new Set();
    for(let offset=0;offset<100000;offset+=1000){
      const page=await db.from("races").select("race_date").order("race_date",{ascending:false}).range(offset,offset+999);
      if(page.error)throw page.error;
      const rows=page.data||[];
      for(const row of rows)if(row.race_date)datesSet.add(String(row.race_date));
      if(rows.length<1000)break;
    }
    const dates=[...datesSet].sort((a,b)=>b.localeCompare(a));
    if(!dates.length)throw new Error("JRA中央競馬の開催日がまだ登録されていません");
    const selected=dates.includes(preferredDate)?preferredDate:dates[0];
    const enableDates=[...dates];
    for(const id of ["race-date"]){
      const control=$(id);if(!control)continue;
      if(control._flatpickr)control._flatpickr.destroy();
      window.flatpickr(control,{
        mode:"single",
        dateFormat:"Y-m-d",
        altInput:true,
        altFormat:"Y年m月d日（D）",
        locale:window.flatpickr.l10ns.ja,
        enable:enableDates,
        defaultDate:selected,
        allowInput:false,
        clickOpens:true,
        disableMobile:true,
        monthSelectorType:"static",
        onReady:(_,__,instance)=>{instance.input.readOnly=true;if(instance.altInput)instance.altInput.readOnly=true;}
      });
      control.value=selected;
    }
    return selected;
  }

  async function loadRaceList(){
    if(!db) throw new Error("Supabaseクライアントが初期化されていません");
    const day=$("race-date").value;
    $("race-list").innerHTML='<div class="empty-state">レース情報を読み込んでいます。</div>';
    const request=db.from("races").select("*").eq("race_date",day).order("start_at",{ascending:true});
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error("レース一覧の取得が15秒でタイムアウトしました。Supabase接続・通信設定を確認してください。")),15000));
    const {data,error}=await Promise.race([request,timeout]);
    if(error) throw error;
    races=data||[];
    const venues=[...new Set(races.map(r=>r.venue_name))].sort();
    const old=$("venue-filter").value;
    $("venue-filter").innerHTML='<option value="">すべての競馬場</option>'+venues.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
    $("venue-filter").value=venues.includes(old)?old:"";
    renderRaces();
    $("stat-analyzed").textContent=races.filter(r=>r.status==="finished").length;
    $("stat-value").textContent="集計中";
    if(!races.length){$("race-detail").innerHTML='<div class="empty-state">対象日のレースデータは未取得です。</div>';selectedRace=null;}
  }
  async function loadRace(key){
    const race=races.find(r=>r.race_key===key); if(!race)return; selectedRace=race; renderRaces();
    $("race-detail").innerHTML='<div class="empty-state">詳細データを取得しています。</div>';
    const [entriesRes,horseResultRes,oddsRes,recsRes,lapRes,horseLapRes,resultRes,payoutRes,ledgerRes,paceRes,routeRes,top3Res,pedigreeRes,featuredRes]=await Promise.all([
      db.from("entries").select("*").eq("race_key",key).order("horse_number"),
      db.from("race_horse_results").select("*").eq("race_key",key).order("finish_position",{ascending:true,nullsFirst:false}),
      db.from("odds_snapshots").select("*").eq("race_key",key).neq("source_id","jra_official_final_odds").order("captured_at",{ascending:false}).limit(100),
      db.from("recommendations").select("*").eq("race_key",key).order("expected_roi",{ascending:false}).limit(30),
      db.from("lap_splits").select("*").eq("race_key",key).order("split_no"),
      db.from("horse_lap_sections").select("*").eq("race_key",key).eq("source_id","jra_individual_lap_pdf").order("horse_number").order("section_no"),
      db.from("race_results").select("*").eq("race_key",key).maybeSingle(),
      db.from("race_payouts").select("bet_type,selection,payout_yen,popularity,payout_rank,source_url,parsed_at").eq("race_key",key).order("bet_type").order("payout_rank"),
      db.from("bet_recommendation_ledger").select("*").eq("race_key",key).order("locked_at",{ascending:false}),
      db.from("race_pace_scenarios").select("*").eq("race_key",key).order("probability",{ascending:false}),
      db.from("horse_route_assessments").select("*").eq("race_key",key).order("route_fit_score",{ascending:false}),
      db.from("live_top3_evaluations").select("snapshot_id,race_key,horse_id,horse_number,horse_name,evaluation_stage,evaluation_rank,score,confidence,model_version,feature_snapshot,input_cutoff_at,cutoff_at,evaluated_at,finalized_at").eq("race_key",key).order("evaluated_at",{ascending:false}).limit(1000),
      Promise.resolve({data:[],error:null}),
      db.from("jra_featured_horse_notes").select("*").eq("race_key",key).order("horse_name")
    ]);
    for(const x of [entriesRes,horseResultRes,oddsRes,recsRes,lapRes,horseLapRes,resultRes,payoutRes,ledgerRes,paceRes,routeRes,pedigreeRes,featuredRes])if(x.error)throw x.error;
    if(top3Res.error)console.warn("Top-3 model history unavailable; race detail remains usable:",top3Res.error);
    const entries=entriesRes.data||[],horseResults=horseResultRes.data||[],horseLapSections=horseLapRes.data||[],entryByNo=new Map(entries.map(e=>[e.horse_number,e])),odds=oddsRes.data||[],recs=recsRes.data||[],laps=lapRes.data||[],payouts=payoutRes.data||[],ledger=ledgerRes.data||[],paces=paceRes.data||[],routes=routeRes.data||[],pedigrees=pedigreeRes.data||[],featuredNotes=featuredRes.data||[];
     const top3Rows=top3Res.error?[]:(top3Res.data||[]),finalTop3Rows=top3Rows.filter(p=>p.evaluation_stage==="final"),top3SnapshotId=(finalTop3Rows[0]||top3Rows[0])?.snapshot_id,top3Predictions=top3Rows.filter(p=>p.snapshot_id===top3SnapshotId).sort((a,b)=>Number(a.evaluation_rank)-Number(b.evaluation_rank));
    // Pedigree performance aggregation is not yet connected to this detail query.
    // Keep the section safely in its explicit "not available" state instead of throwing.
    const pedigreeNames=[],pedigreeStats=[];
    let finalOdds=[];
    for(let offset=0;offset<6000;offset+=1000){const page=await db.from("odds_snapshots").select("*").eq("race_key",key).eq("source_id","jra_official_final_odds").order("id",{ascending:true}).range(offset,offset+999);if(page.error)throw page.error;const batch=page.data||[];finalOdds.push(...batch);if(batch.length<1000)break;}
    const finalOddsTypes=Object.keys(BET_LABELS).filter(t=>finalOdds.some(x=>x.bet_type===t));
    const result=resultRes.data||null;
    const entryNames=[...new Set(entries.map(x=>x.horse_name).filter(Boolean))];
    let verifiedHistoryRows=[],verifiedHistoryError=null;
    const verifiedHorseIds=[...new Set(entries.filter(e=>e.horse_id&&e.horse_id_identity_verified).map(e=>e.horse_id))];
    if(verifiedHorseIds.length){
      const historyResults=await Promise.all(verifiedHorseIds.map(horseId=>
        db.from("verified_horse_race_history")
          .select("race_key,horse_id,horse_name,race_date,venue_name,surface,distance_m,field_size,finish_position,finish_status,final_3f_ms,corner_positions,running_style,gate_number,jockey_name,carried_weight,sire_name,damsire_name,pedigree_verified,source_url")
          .eq("horse_id",horseId).lt("race_date",race.race_date)
          .order("race_date",{ascending:false}).limit(5)
      ));
      const failed=historyResults.find(x=>x.error);
      if(failed){verifiedHistoryError=failed.error.message;console.warn("Verified JRA five-start history unavailable",failed.error);}
      else verifiedHistoryRows=historyResults.flatMap(x=>x.data||[]);
    }
    const trainingSinceDate=new Date(race.race_date+"T00:00:00Z");trainingSinceDate.setUTCDate(trainingSinceDate.getUTCDate()-45);
    const trainingSince=trainingSinceDate.toISOString().slice(0,10);
    const trainingRes=entryNames.length?await db.from("training_records").select("*").in("horse_name",entryNames).gte("training_date",trainingSince).lte("training_date",race.race_date).order("training_date",{ascending:false}).limit(500):{data:[],error:null};
    if(trainingRes.error)throw trainingRes.error;
    const trainingByName=new Map();
    for(const t of trainingRes.data||[])if(!trainingByName.has(t.horse_name))trainingByName.set(t.horse_name,t);
    const trainingWeightRes=entryNames.length?await db.from("jra_training_body_weights").select("*").in("horse_name",entryNames).lte("training_date",race.race_date).order("training_date",{ascending:false}).limit(500):{data:[],error:null};
    if(trainingWeightRes.error)throw trainingWeightRes.error;
    const raceNameKey=String(race.race_name||"").normalize("NFKC").replace(/[\s　]/g,"");
    const trainingWeightRows=(trainingWeightRes.data||[]).filter(t=>{const n=String(t.race_name||"").normalize("NFKC").replace(/[\s　]/g,"");return n&&(raceNameKey.includes(n)||n.includes(raceNameKey));});
    const trainerNames=[...new Set(entries.map(x=>x.trainer_name).filter(Boolean))],jockeyNames=[...new Set(entries.map(x=>x.jockey_name).filter(Boolean))];
    if(trainerNames.length&&jockeyNames.length){
      const pairQueries=[
        db.from("trainer_jockey_pair_stats").select("*").in("trainer_name",trainerNames).in("jockey_name",jockeyNames).is("surface",null).is("venue_name",null).eq("model_version","observed_raw_current"),
        race.surface&&race.venue_name?db.from("trainer_jockey_pair_stats").select("*").in("trainer_name",trainerNames).in("jockey_name",jockeyNames).eq("surface",race.surface).eq("venue_name",race.venue_name).eq("model_version","observed_raw_current"):Promise.resolve({data:[],error:null})
      ];
      const [po,pc]=await Promise.all(pairQueries);
      if(po.error)throw po.error;if(pc.error)throw pc.error;
      pairOverallRows=po.data||[];pairCourseRows=pc.data||[];
    }
    $("race-detail").innerHTML=`
      <h3 class="detail-title">${esc(race.race_name||race.venue_name+" "+race.race_no+"R")}</h3>
      <div class="detail-meta">${esc(race.race_date)} · ${esc(race.venue_name)} · ${fmtTime(race.start_at)} · ${esc(race.surface||"")} ${race.distance_m??"—"}m · ${esc(race.going||"馬場未発表")} · ${result?.result_payload?.source_url?'<a href="'+esc(result.result_payload.source_url)+'" target="_blank" rel="noopener">JRA公式結果</a>':"出典URL未登録"}</div>
      <div class="notice">3着以内評価は実験モデルの順位スコアです。確率・期待ROIとして校正済みではなく、買い目を推奨するものではありません。オッズ・データの取得時刻も確認してください。</div>
      ${race.official_training_video_status?'<div class="source-card"><strong>JRA公式調教動画：'+((race.official_training_video_page_publish_date&&race.official_training_video_page_publish_date>jstDate())?"公開予定":race.official_training_video_status==="published"?"JRAページ掲載済み":race.official_training_video_status==="scheduled"?"公開予定":race.official_training_video_status==="not_published"?"未公開":"掲載状況確認中")+'</strong><p>'+(race.official_training_video_publish_date?'YouTube公開予定：'+esc(race.official_training_video_publish_date)+' · ':'')+(race.official_training_video_page_publish_date?'JRAページ掲載予定：'+esc(race.official_training_video_page_publish_date):'')+'</p><a href="'+esc(race.official_training_video_source_url||"https://www.jra.go.jp/")+'" target="_blank" rel="noopener">JRA公式調教動画ページ</a>'+(race.official_training_video_url&&(race.official_training_video_url.includes("youtu.be/")||race.official_training_video_url.includes("youtube.com/watch?v="))?' · <a href="'+esc(race.official_training_video_url)+'" target="_blank" rel="noopener">動画を開く</a>':'')+'</div>':''}
      <div class="section-title">調教情報・調教後馬体重</div>
      ${trainingWeightRows.length?'<div class="subtle">JRA公式ニュース掲載の調教後馬体重です。レース当日の馬体重とは異なります。</div><div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬名</th><th>計量日</th><th>調教後馬体重</th><th>前走体重</th><th>増減</th><th>計量場所・所属</th><th>調教師</th><th>出典</th></tr></thead><tbody>'+trainingWeightRows.map(t=>'<tr><td>'+esc(t.horse_name)+'</td><td>'+esc(t.training_date)+'</td><td>'+esc(t.measured_weight_kg)+'kg</td><td>'+esc(t.previous_race_weight_kg??"—")+'kg</td><td>'+esc(t.weight_delta_kg==null?"—":(Number(t.weight_delta_kg)>0?"+":"")+t.weight_delta_kg)+'kg</td><td>'+esc(t.measurement_location||"—")+' · '+esc(t.stable_area||"—")+'</td><td>'+esc(t.trainer_name||"—")+'</td><td><a href="'+esc(t.source_url)+'" target="_blank" rel="noopener">JRA公式</a></td></tr>').join("")+'</tbody></table></div>':'<div class="subtle">調教後馬体重：このレースのJRA公式発表は未取得または発表待ちです。対象レースで発表され次第、自動取り込みします。</div>'}
      ${trainingRes.data?.length?'<div class="subtle">取得済みの調教時計・調教コメント</div><div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬名</th><th>日付・コース</th><th>距離・時計</th><th>区間</th><th>状態・騎乗者・コメント</th></tr></thead><tbody>'+trainingRes.data.map(t=>'<tr><td>'+esc(t.horse_name)+'</td><td>'+esc(t.training_date)+' · '+esc(t.training_course||"—")+'</td><td>'+esc(t.distance_m??"—")+'m · '+(t.total_time_ms?esc((t.total_time_ms/1000).toFixed(1))+"秒":"—")+'</td><td>'+esc((t.section_times_ms||[]).map(x=>(Number(x)/1000).toFixed(1)).join("-")||"—")+'</td><td>'+esc(t.condition||"—")+' · '+esc(t.rider||"—")+' · '+esc(t.comment||"—")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="subtle">全頭の追い切り時計・短評はJRA公式一般出馬表では未掲載のため未取得として扱います。公式調教動画が公開される対象レースは上のリンクから確認できます。</div>'}
      <div class="section-title">${horseResults.length?"確定成績・血統・通過順位":"出走馬・基礎情報"}（${horseResults.length||entries.length}頭）</div>
      ${race.registered_count?'<div class="subtle">JRA公式特別登録：'+esc(race.registered_count)+'頭 · 出走可能頭数：'+esc(race.entry_capacity??"未公表")+'頭 · 第'+esc(race.registration_round??"—")+'回登録。出走確定前の登録情報です。</div>':''}
      ${horseResults.length?'<div class="subtle">JRA公式結果・出馬表から取得。脚質表示は通過順位を用いた簡易分類で、映像による実際の進路判定ではありません。</div><div style="overflow:auto"><table class="horse-table"><thead><tr><th>着順 / 馬番・馬名</th><th>騎手</th><th>斤量</th><th>通過順位</th><th>推定上り3F</th><th>走破時計</th><th>単勝オッズ</th><th>血統（父 / 母 / 母父）</th></tr></thead><tbody>'+horseResults.map(x=>{const e=entryByNo.get(x.horse_number)||{};const corners=x.corner_positions?.positions||[];return '<tr><td>'+(x.finish_position?x.finish_position+'着':esc(x.finish_status))+' · '+esc(x.horse_number)+'. '+esc(e.horse_name||x.horse_name||"")+'</td><td>'+esc(x.jockey_name||e.jockey_name||"—")+'</td><td>'+esc(x.carried_weight??e.carried_weight??"—")+'</td><td>'+esc(corners.join("-")||"—")+'</td><td>'+(x.final_3f_ms?(x.final_3f_ms/1000).toFixed(1):"—")+'</td><td>'+fmtRaceTime(x.finish_time_ms)+'</td><td>'+fmtOdds(e.odds_win)+'</td><td>'+ '父：'+esc(x.raw_payload?.pedigree_verified?x.sire_name:"未照合")+'<br>母：'+esc(x.raw_payload?.pedigree_verified?x.dam_name:"未照合")+'<br>母父：'+esc(x.raw_payload?.pedigree_verified?x.damsire_name:"未照合")+'<br>'+(x.raw_payload?.pedigree_verified?'<a href="'+esc(x.raw_payload.pedigree_source_url||"https://www.jra.go.jp/")+'" target="_blank" rel="noopener">JRA公式照合済み</a>':'<span class="subtle">血統未照合</span>')+'</td></tr>';}).join("")+'</tbody></table></div>':entries.length?'<div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬番 / 馬名・登録段階</th><th>騎手</th><th>斤量</th><th>血統（父 / 母 / 母父）</th><th>調教</th><th>馬体重</th><th>単勝</th></tr></thead><tbody>'+entries.map(e=>{const t=trainingByName.get(e.horse_name),ped=e.pedigree_verified;const training=t?(esc(t.training_date)+' · '+esc(t.training_course||"調教コース未記録")+' '+(t.distance_m?esc(t.distance_m)+'m ':'')+(t.total_time_ms?esc((t.total_time_ms/1000).toFixed(1))+'秒':'')+(t.section_times_ms?.length?' · '+t.section_times_ms.map(x=>(Number(x)/1000).toFixed(1)).join('-'):'')+(t.comment?' · '+esc(t.comment):'')):'公式調教時計未取得';return '<tr><td>'+(e.horse_number!=null?esc(e.horse_number)+'. ':(e.entry_stage==="registered"?'特別登録 · ':e.entry_stage==="provisional"?'馬番未確定 · ':'') )+esc(e.horse_name)+'<br><span class="subtle">'+(e.entry_stage==="registered"?'JRA公式特別登録（出走確定前）':e.entry_stage==="provisional"?'JRA公式出馬表（枠順確定前）':'JRA公式出馬表（枠順確定後）')+'</span></td><td>'+esc(e.jockey_name||"未定")+'</td><td>'+esc(e.carried_weight??"—")+'</td><td>'+(ped?'父：'+esc(e.sire_name||"—")+'<br>母：'+esc(e.dam_name||"—")+'<br>母父：'+esc(e.damsire_name||"—"):'血統未照合')+'</td><td>'+training+'</td><td>'+esc(e.body_weight??"—")+'</td><td>'+fmtOdds(e.odds_win)+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">出馬表データ未取得</div>'}
      <div class="section-title">各馬200mラップ（JRA公式掲載対象レース）</div>
      ${horseLapSections.length?'<div class="subtle">各馬の200mごとの区間タイム。JRA公式PDFで公開された対象レースのみ表示します。<a href="'+esc(result?.result_payload?.individual_lap_pdf_url||"")+'" target="_blank" rel="noopener">公式ラップ資料</a></div><div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬番 / 馬名</th>'+[...new Set(horseLapSections.map(x=>x.section_no))].sort((a,b)=>a-b).map(n=>'<th>'+(n*200)+'m</th>').join("")+'</tr></thead><tbody>'+[...new Set(horseLapSections.map(x=>x.horse_number))].sort((a,b)=>a-b).map(no=>{const e=entryByNo.get(no)||{};const rows=horseLapSections.filter(x=>x.horse_number===no);const by=new Map(rows.map(x=>[x.section_no,x.split_ms]));return '<tr><td>'+esc(no)+'. '+esc(e.horse_name||"")+'</td>'+[...new Set(horseLapSections.map(x=>x.section_no))].sort((a,b)=>a-b).map(n=>'<td>'+(by.has(n)?(by.get(n)/1000).toFixed(1):"—")+'</td>').join("")+'</tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">各馬ラップはJRA公式掲載対象レースのみ取得できます。現レースの個別ラップ資料は未取得です。</div>'}
      <div class="section-title">リアルタイム3着以内評価ランキング</div>
       ${top3Predictions.length?'<div class="subtle">'+(top3Predictions[0].evaluation_stage==="final"?'本評価（締切15分前までに固定）':'仮評価（発走前に随時更新）')+'。順位スコアは馬の相対評価であり、3着以内の確率ではありません。父・母父の数値はJRA公式情報で照合できた産駒の観測値です。全産駒を網羅した率ではなく、少数標本や未照合は断定に使いません。評価時刻：'+esc(new Date(top3Predictions[0].evaluated_at).toLocaleString("ja-JP"))+' · 本評価締切：'+esc(new Date(top3Predictions[0].cutoff_at).toLocaleTimeString("ja-JP"))+'。後から確定結果で過去評価を変更しません。</div><div class="source-card"><strong>レースの堅さ・荒れやすさ：'+esc(top3Predictions[0].feature_snapshot?.race_assessment?.label||"判定保留")+'</strong><p>'+esc(top3Predictions[0].feature_snapshot?.race_assessment?.reason||"発走前オッズの時系列検証が完了するまで判定しません。")+'</p></div><div style="overflow:auto"><table class="bet-table"><thead><tr><th>順位</th><th>馬番 / 馬名</th><th>順位スコア</th><th>信頼度</th><th>本人確認・過去走</th><th>条件変化・コース実績（参考）</th><th>当日の前後位置傾向</th><th>父・年齢/年度別勝ち上がり</th><th>母父・年齢/年度別勝ち上がり</th><th>騎手・調教後馬体重・直前オッズ（参考）</th><th>実着順</th></tr></thead><tbody>'+top3Predictions.map(p=>{const e=p.horse_number!=null?(entryByNo.get(p.horse_number)||{}):{},f=p.feature_snapshot||{},s=f.sire||{},d=f.damsire||{},b=f.same_day_position_bias||{},j=f.jockey||{},t=f.trainer||{},w=f.official_post_training_weight||{},m=f.market_odds||{},actual=p.horse_number!=null?horseResults.find(x=>Number(x.horse_number)===Number(p.horse_number)):null;const progeny=(x)=>x.verified?('年齢までの勝ち上がり '+(x.maiden_winners_by_age??0)+' / '+(x.progeny_started_by_age??0)+'頭 ('+(x.raw_maiden_win_up_rate_by_age==null?'—':(Number(x.raw_maiden_win_up_rate_by_age)*100).toFixed(1)+'%')+')<br>'+esc(String(race.race_date||"").slice(0,4))+'年度・同年齢 '+(x.same_age_year_maiden_winners??0)+' / '+(x.same_age_year_progeny_started??0)+'頭 ('+(x.raw_maiden_win_up_rate_same_age_year==null?'—':(Number(x.raw_maiden_win_up_rate_same_age_year)*100).toFixed(1)+'%')+')'+((Number(x.same_age_year_progeny_started||0)<10)?'・少数標本':'')+'<br>モデル採用値 '+(x.maiden_win_up_rate_model_input==null?'—':(Number(x.maiden_win_up_rate_model_input)*100).toFixed(1)+'%')+' · 年度重み '+(Number(x.age_year_blend_weight||0)*100).toFixed(1)+'%<br>新馬 '+(x.debut_wins_same_age_condition??0)+'勝 / '+(x.debut_starters_same_age_condition??0)+'走・3着内率 '+(x.debut_top3_rate_same_age_condition==null?'—':(Number(x.debut_top3_rate_same_age_condition)*100).toFixed(1)+'%')+'<br>未勝利 '+(x.maiden_wins_same_age_condition??0)+'勝 / '+(x.maiden_starts_same_age_condition??0)+'走・3着内率 '+(x.maiden_top3_rate_same_age_condition==null?'—':(Number(x.maiden_top3_rate_same_age_condition)*100).toFixed(1)+'%')+'<br>適性傾向 '+(x.debut_vs_maiden_orientation==="debut_oriented"?"新馬向き":x.debut_vs_maiden_orientation==="maiden_oriented"?"未勝利向き":x.debut_vs_maiden_orientation==="balanced"?"新馬・未勝利の差小":"判定保留")+'（新馬−未勝利 '+(x.debut_vs_maiden_top3_delta==null?'—':(Number(x.debut_vs_maiden_top3_delta)*100).toFixed(1)+'pt')+'・各10走以上で判定）'):'未照合';const cnd=f.condition_change||{},courseStats=cnd.course_stats||{},nearCourse=courseStats.same_venue_distance||{};const conditionHtml=!f.identity_verified?'個体照合待ち<br><small>公式プロフィール未照合のため過去走・コース適性は表示しません</small>':'クラス '+esc(cnd.class_change_label||"判定保留")+'<br>条件 '+esc(cnd.surface_change_label||"—")+' · '+esc(cnd.distance_change_label||"—")+'<br>同場・近距離 '+esc(nearCourse.starts??0)+'走 '+esc(nearCourse.top3??0)+'回 / '+(nearCourse.smoothed_top3_rate==null?'—':(Number(nearCourse.smoothed_top3_rate)*100).toFixed(1)+'%')+'<br>適性 '+esc(cnd.course_fit_label||"判定保留")+'<br>騎手 '+esc(cnd.jockey_change_label||"判定保留")+' · 斤量 '+esc(cnd.carried_weight_change_label||"判定保留")+'<br><small>参考・順位スコア未反映</small>';return '<tr><td>'+(f.ranking_evidence_status==="ranked"?esc(p.evaluation_rank):"判定保留")+'</td><td>'+esc(p.horse_number??e.horse_number??"—")+'. '+esc(e.horse_name||p.horse_name||"")+'</td><td>'+(f.ranking_evidence_status==="ranked"?Number(p.score).toFixed(1):"—")+'</td><td>'+esc(({high:"高",medium:"中",low:"低"})[p.confidence]||p.confidence||"—")+'</td><td>'+(f.identity_verified?'JRA本人確認済み':'個体履歴未確認')+'<br>確認済み過去走 '+esc(f.observed_partial_history_rows??0)+'件<br>'+(f.career_history_coverage==="complete"?'履歴完全':f.career_history_coverage==="partial"?'一部履歴（低ウェイト）':'過去走未取得')+'</td><td>'+conditionHtml+'</td><td>'+((b.direction==="front")?"前方有利":(b.direction==="rear")?"後方有利":(b.direction==="neutral")?"前後差小":"先行レース不足")+'<br>先行 '+(b.front_top3_rate==null?'—':(Number(b.front_top3_rate)*100).toFixed(1)+'%')+' / 最後方 '+(b.rear_top3_rate==null?'—':(Number(b.rear_top3_rate)*100).toFixed(1)+'%')+'<br>'+esc(b.sample_races??0)+'レース · '+esc(b.distance_scope||"—")+'<br>後方4・5着傾向 '+(b.direction==="insufficient"?"標本不足":b.rear_fourth_fifth_heavy?"あり":"なし")+' · 補正 '+(Number(f.same_day_score_adjustment||0)*100>=0?"+":"")+(Number(f.same_day_score_adjustment||0)*100).toFixed(2)+'点</td><td>'+esc(s.name||"—")+'<br>'+progeny(s)+'</td><td>'+esc(d.name||"—")+'<br>'+progeny(d)+'</td><td>'+'騎手 '+esc(j.name||"未確定")+' · '+(Number(j.starts)>0&&j.raw_top3_rate!=null?(Number(j.raw_top3_rate)*100).toFixed(1)+'% (n='+esc(j.starts)+')':"過去成績未取得")+'<br>調教師 '+esc(t.name||"未確定")+' · '+(Number(t.starts)>0&&t.raw_top3_rate!=null?(Number(t.raw_top3_rate)*100).toFixed(1)+'% (n='+esc(t.starts)+')':"過去成績未取得")+'<br>JRA調教後馬体重 '+(w.status==="available"?esc(w.measured_weight_kg)+'kg (前走比 '+(w.weight_delta_kg==null?"—":(Number(w.weight_delta_kg)>=0?"+":"")+esc(w.weight_delta_kg))+'kg)':w.status==="identity_unverified"?"個体照合待ち":"未公表")+'<br>直前オッズ '+(m.status==="fresh"?"単勝 "+esc(m.win_odds??"—")+" / 複勝 "+esc(m.place_odds_min??"—")+"–"+esc(m.place_odds_max??"—")+" · "+(m.implied_win_probability==null?"—":(Number(m.implied_win_probability)*100).toFixed(1)+"%市場単勝率"):m.status==="stale"?"取得済み・更新待ち":"未取得")+'<br><small>参考データ・順位スコア未反映</small></td><td>'+(actual?.finish_position?actual.finish_position+'着':"—")+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">有効なリアルタイム評価はまだありません。出馬表・馬プロフィール・過去走が揃い次第、仮評価を作成します。</div>'}
       ${featuredNotes.length?'<div class="section-title">JRA公式 出走馬情報（掲載馬のみ）</div><div class="subtle">JRAが掲載した注目馬の情報です。全登録馬一覧ではなく、出走確定を意味しません。個体照合済みの馬は公式プロフィールから血統・過去走を補完します。</div><div style="overflow:auto"><table class="horse-table"><thead><tr><th>馬名・性齢</th><th>調教師</th><th>父 / 母 / 母父</th><th>JRA公式コメント</th></tr></thead><tbody>'+featuredNotes.map(n=>'<tr><td>'+esc(n.horse_name)+'<br>'+esc(n.sex_age||"—")+'<br>'+(n.horse_id_identity_verified?'JRA個体照合済み':'プロフィール照合待ち')+'</td><td>'+esc(n.trainer_name||"—")+'</td><td>父：'+esc(n.sire_name||"—")+'<br>母：'+esc(n.dam_name||"—")+'<br>母父：'+esc(n.damsire_name||"プロフィール照合待ち")+'</td><td><details><summary>コメントを表示</summary>'+esc(n.comment_text||"—")+'</details><a href="'+esc(n.source_url)+'" target="_blank" rel="noopener">JRA公式出走馬情報</a></td></tr>').join("")+'</tbody></table></div>':''}
      <div class="section-title">血統の条件別実績（父・母父）</div>
      ${pedigreeNames.length?'<div class="subtle">今回の芝/ダート・距離帯・馬場状態に近い条件での産駒成績です。競馬場別データがあれば優先し、なければ全場集計を表示します。少数サンプルは参考値です。</div><div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>父系の3着内率</th><th>母父系の3着内率</th></tr></thead><tbody>'+horseResults.map(x=>{const e=entryByNo.get(x.horse_number)||{};const findStat=(role,name)=>{if(!name)return null;const rows=pedigreeStats.filter(s=>s.pedigree_role===role&&s.pedigree_name===name);return rows.find(s=>s.venue_name===race.venue_name)||rows.find(s=>s.venue_name===null)||null;};const format=s=>s?'n='+s.starts+' · '+(Number(s.top3_rate)*100).toFixed(1)+'% / 基準'+(Number(s.condition_baseline_rate)*100).toFixed(1)+'% · '+(Number(s.delta_vs_baseline)>=0?'+':'')+(Number(s.delta_vs_baseline)*100).toFixed(1)+'pt · '+esc(s.confidence):'条件別データなし';return '<tr><td>'+esc(x.horse_number)+'. '+esc(e.horse_name||"")+'</td><td>'+esc(x.sire_name||"—")+'<br>'+format(findStat("sire",x.sire_name))+'</td><td>'+esc(x.damsire_name||"—")+'<br>'+format(findStat("damsire",x.damsire_name))+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">JRA公式出馬表との照合が完了するまで、血統の条件別実績は非表示です。未照合の血統データは分析に使いません。</div>'}
      <div class="section-title">厩舎×騎手の観測成績</div>
      ${entries.length?'<div class="subtle">登録済みレースでの実測集計です。馬の能力・人気・斤量などを補正していないため、組み合わせの因果的な相性を示すものではありません。nが少ない成績は判断材料にしません。</div><div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>厩舎 / 騎手</th><th>全体</th><th>今回の競馬場・馬場</th></tr></thead><tbody>'+entries.map(e=>{const find=(rows)=>rows.find(p=>p.trainer_name===e.trainer_name&&p.jockey_name===e.jockey_name);const all=find(pairOverallRows),course=find(pairCourseRows);const fmt=p=>p?'n='+p.rides+' · 3着内'+(Number(p.top3_rate)*100).toFixed(1)+'% · '+esc(p.confidence):'未集計';return '<tr><td>'+esc(e.horse_number)+'. '+esc(e.horse_name)+'</td><td>'+esc(e.trainer_name||"—")+' / '+esc(e.jockey_name||"—")+'</td><td>'+fmt(all)+'</td><td>'+fmt(course)+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">出走馬データ未取得</div>'}
      <div class="section-title">展開・ペース予測</div>
      ${paces.length?paces.map(p=>'<article class="source-card"><strong>'+esc(p.scenario_label)+' · '+esc(p.pace_label)+'</strong><p>シナリオ確率 '+(Number(p.probability)*100).toFixed(1)+'%</p><span class="source-state">'+esc(p.golden_route_summary||"ゴールデンルート未設定")+' · '+esc(p.model_version)+'</span></article>').join(""):'<div class="empty-state">展開シナリオ未算出。出走馬の脚質・先行意欲・枠順データを取得後に予測します。</div>'}
      <div class="section-title">このレースのゴールデンルート適性</div>
      ${routes.length?'<div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>ルート適合</th><th>実行確率</th><th>リスク</th></tr></thead><tbody>'+routes.map(x=>'<tr><td>'+esc(x.horse_number)+'. '+esc(x.horse_name)+'</td><td>'+(x.route_fit_score===null?"—":Number(x.route_fit_score).toFixed(1))+'</td><td>'+(x.route_execution_probability===null?"—":(Number(x.route_execution_probability)*100).toFixed(1)+"%")+'</td><td>'+esc(x.traffic_risk||"未評価")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state">馬ごとの進路実現性は未算出です。脚質だけでルート適性を断定しません。</div>'}
      <div class="section-title">血統の条件替わり</div>
      ${pedigrees.length?'<div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>評価</th><th>条件変更</th><th>根拠・件数</th></tr></thead><tbody>'+pedigrees.map(x=>'<tr><td>'+esc(x.horse_number)+'. '+esc(x.horse_name)+'</td><td>'+esc(({positive:"プラス",negative:"マイナス",neutral:"中立",insufficient:"材料不足"})[x.signal_type]||x.signal_type)+'</td><td>'+esc(JSON.stringify(x.condition_change))+'</td><td>'+esc(x.confidence)+' · '+x.sample_size+'件</td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state">JRA公式出馬表との照合・再集計が完了するまで、血統条件替わりの評価は表示しません。</div>'}
      <div class="section-title">発走前に固定した推奨買い目</div>
      ${ledger.length?`<div style="overflow:auto"><table class="bet-table"><thead><tr><th>券種 / 買い目</th><th>購入額</th><th>事前オッズ</th><th>状態 / 払戻</th></tr></thead><tbody>${ledger.map(x=>`<tr><td>${esc(BET_LABELS[x.bet_type]||x.bet_type)} · ${esc(JSON.stringify(x.selection))}<div class="subtle">固定 ${new Date(x.locked_at).toLocaleString("ja-JP")}</div></td><td>¥${Number(x.stake_yen).toLocaleString("ja-JP")}</td><td>${fmtOdds(x.odds_at_recommendation)}</td><td>${esc(x.settlement_status)} / ¥${Number(x.payout_yen).toLocaleString("ja-JP")}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty-state">このレースの事前確定買い目はまだありません。発走前の予測とオッズを固定してから記録します。</div>'}
      <div class="section-title">全券種・期待値分析</div>
      ${recs.length?`<table class="bet-table"><thead><tr><th>券種 / 買い目</th><th>オッズ</th><th>期待ROI</th><th>推奨額</th></tr></thead><tbody>${recs.map(x=>`<tr><td>${esc(BET_LABELS[x.bet_type]||x.bet_type)} · ${esc(JSON.stringify(x.selection))}</td><td>${fmtOdds(x.odds_at_calculation)}</td><td>${(Number(x.expected_roi)*100).toFixed(1)}%</td><td>¥${Number(x.recommended_stake_yen).toLocaleString("ja-JP")}</td></tr>`).join("")}</tbody></table>`:'<div class="empty-state">確率モデル・オッズデータが揃うまで期待値ランキングは表示しません。</div>'}
      <div class="section-title">レースラップ</div>
      ${laps.length?`<div class="filter-row">${laps.map(l=>`<span class="tag">${esc(l.distance_from_start_m??l.split_no*200)}m ${(l.split_ms/1000).toFixed(1)}秒</span>`).join("")}</div>`:'<div class="empty-state">ラップデータ未取得。レース全体ラップと各馬個別ラップは別データとして管理します。</div>'}
      <div class="section-title">JRA公式 最終オッズ（全券種）</div><div id="final-odds-panel"></div>
      <div class="section-title">発走前オッズ更新履歴</div><div class="subtle">${odds.length?esc(new Date(odds[0].captured_at).toLocaleString("ja-JP"))+" 時点のデータを取得":"発走前の時系列オッズは未取得"}</div>
      <div class="section-title">確定結果</div><div class="subtle">${resultRes.data?"確定結果データあり":"未確定または結果未取得"}</div>
      <div class="section-title">確定払戻金（全8券種・JRA公式）</div>
      ${payouts.length?'<div class="subtle">100円あたりの公式払戻金です。複数的中組合せはすべて表示します。</div><div style="overflow:auto"><table class="bet-table"><thead><tr><th>券種</th><th>的中組合せ</th><th>払戻金</th><th>人気</th></tr></thead><tbody>'+payouts.map(x=>'<tr><td>'+esc(BET_LABELS[x.bet_type]||x.bet_type)+'</td><td>'+esc(x.selection)+'</td><td>¥'+Number(x.payout_yen).toLocaleString("ja-JP")+'</td><td>'+(x.popularity?esc(x.popularity)+'人気':'—')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state">公式払戻データ未登録です。未発売・該当なしとは判定せず、取得待ちとして扱います。</div>'}`;
    if(window.JRAAnalysisEngine)window.JRAAnalysisEngine.mount({
      race,entries,history:verifiedHistoryRows,error:verifiedHistoryError,
      onLoadAllHistory:async horseId=>{
        const allRows=[];
        for(let offset=0;offset<10000;offset+=1000){
          const page=await db.from("verified_horse_race_history")
            .select("race_key,horse_id,horse_name,race_date,venue_name,surface,distance_m,going,field_size,finish_position,finish_status,finish_time_ms,final_3f_ms,corner_positions,running_style,gate_number,jockey_name,carried_weight,source_url")
            .eq("horse_id",horseId).lt("race_date",race.race_date)
            .order("race_date",{ascending:false}).range(offset,offset+999);
          if(page.error)throw page.error;
          allRows.push(...(page.data||[]));
          if((page.data||[]).length<1000)break;
        }
        const master=await db.from("horses").select("profile").eq("horse_id",horseId).maybeSingle();
        if(master.error)throw master.error;
        const profile=master.data?.profile||{};
        return {rows:allRows,complete:profile.jra_career_history_complete===true,
          expectedStarts:profile.jra_career_history_expected_starts??null};
      },
      onRequestFullHistory:async horseId=>{
        const sessionResult=await db.auth.getSession();
        if(!sessionResult.data?.session){
          const login=await db.auth.signInAnonymously();
          if(login.error)throw new Error("全走取得依頼には匿名ログインが必要です。SupabaseのAnonymous Sign-Ins設定を確認してください。 "+login.error.message);
        }
        const response=await db.functions.invoke("jra-horse-history-request",{body:{horse_id:horseId}});
        if(response.error)throw response.error;
        return response.data;
      }
    });
    if(finalOdds.length){
      let activeType=finalOddsTypes[0],showAll=false;
      const renderFinalOdds=()=>{
        const rows=finalOdds.filter(x=>x.bet_type===activeType).sort((a,b)=>Number(a.odds_min??a.odds_value??Infinity)-Number(b.odds_min??b.odds_value??Infinity));
        const visible=showAll?rows:rows.slice(0,100),isFrame=activeType==="bracket_quinella";
        $("final-odds-panel").innerHTML='<div class="subtle">JRA公式・最終オッズ（取得できた式別のみ。未取得は推測で補完しません） · '+finalOdds.length.toLocaleString("ja-JP")+'件 · '+rows.length.toLocaleString("ja-JP")+'組合せ</div><div class="odds-type-tabs">'+finalOddsTypes.map(t=>'<button type="button" class="odds-type-tab '+(t===activeType?'active':'')+'" data-final-odds-type="'+esc(t)+'">'+esc(BET_LABELS[t]||t)+'</button>').join("")+'</div><div style="overflow:auto"><table class="bet-table"><thead><tr><th>組合せ</th><th>最終オッズ</th><th>人気</th></tr></thead><tbody>'+visible.map(x=>'<tr><td>'+(x.selection||[]).map(n=>(isFrame?'枠':'馬')+esc(n)).join('-')+'</td><td>'+(x.odds_min!=null&&x.odds_max!=null?fmtOdds(x.odds_min)+'〜'+fmtOdds(x.odds_max):fmtOdds(x.odds_value))+'</td><td>'+(x.popularity?esc(x.popularity)+'人気':'—')+'</td></tr>').join("")+'</tbody></table></div>'+(rows.length>100?'<button type="button" class="odds-show-all" id="final-odds-toggle">'+(showAll?'上位100件に戻す':'全'+rows.length.toLocaleString("ja-JP")+'件を表示')+'</button>':'');
        $("final-odds-panel").querySelectorAll("[data-final-odds-type]").forEach(b=>b.addEventListener("click",()=>{activeType=b.dataset.finalOddsType;showAll=false;renderFinalOdds();}));
        const toggle=$("final-odds-toggle");if(toggle)toggle.addEventListener("click",()=>{showAll=!showAll;renderFinalOdds();});
      };
      renderFinalOdds();
    }
    $("last-updated").textContent="詳細取得 "+new Date().toLocaleTimeString("ja-JP");
  }
  async function loadDbTotals(){
    if(!db)return;
    const [r,e,h,l,hl,ped,pair,pair5,run,roster,payouts,gates,officialRoster,registryImporting,trainingWeights,historyDays,historyMonths,historyImported]=await Promise.all([
      db.from("races").select("race_key",{count:"exact",head:true}),
      db.from("entries").select("id",{count:"exact",head:true}),
      db.from("race_horse_results").select("id",{count:"exact",head:true}),
      db.from("lap_splits").select("id",{count:"exact",head:true}),
      db.from("horse_lap_sections").select("id",{count:"exact",head:true}),
      db.from("horses").select("horse_id",{count:"exact",head:true}).eq("profile->>pedigree_verified","true").not("sire_name","is",null),
      db.from("trainer_jockey_pair_stats").select("id",{count:"exact",head:true}).eq("model_version","observed_raw_current").is("surface",null).is("venue_name",null),
      db.from("trainer_jockey_pair_stats").select("id",{count:"exact",head:true}).eq("model_version","observed_raw_current").is("surface",null).is("venue_name",null).gte("rides",5),
      db.from("source_sync_runs").select("*").eq("source_id","jra_public_html").order("started_at",{ascending:false}).limit(1),
      db.from("jra_horse_registry").select("registry_key",{count:"exact",head:true}).eq("raw_payload->>status_scope","registered_on_snapshot_date_not_currently_verified"),
      db.from("race_payouts").select("id",{count:"exact",head:true}),
      db.from("entries").select("id",{count:"exact",head:true}).not("gate_number","is",null),
      db.from("jra_current_registry_snapshot").select("*").maybeSingle(),
      db.from("jra_horse_registry").select("registry_key",{count:"exact",head:true}).in("raw_payload->>status_scope",["official_registry_import_in_progress","official_registry_needs_review"]),
      db.from("jra_training_body_weights").select("id",{count:"exact",head:true}),
      db.from("jra_history_day_queue").select("id",{count:"exact",head:true}).in("status",["discovered","partial"]),
      db.from("jra_history_month_queue").select("id",{count:"exact",head:true}).in("status",["pending","partial","failed"]),
      db.from("jra_history_day_queue").select("id",{count:"exact",head:true}).eq("status","imported")
    ]);
    for(const x of [r,e,h,l,hl,ped,pair,pair5,run,roster,payouts,gates,officialRoster,registryImporting,trainingWeights,historyDays,historyMonths,historyImported])if(x.error)throw x.error;
    $("data-total-races").textContent=Number(r.count||0).toLocaleString("ja-JP");
    $("data-total-entries").textContent=Number(e.count||0).toLocaleString("ja-JP");
    $("data-total-results").textContent=Number(h.count||0).toLocaleString("ja-JP");
    $("data-total-laps").textContent=Number(l.count||0).toLocaleString("ja-JP");
    $("data-total-horse-laps").textContent=Number(hl.count||0).toLocaleString("ja-JP");
    $("data-total-pedigree").textContent=Number(ped.count||0).toLocaleString("ja-JP");
    $("data-total-pairs").textContent=Number(pair.count||0).toLocaleString("ja-JP");
    $("data-total-pairs-stable").textContent=Number(pair5.count||0).toLocaleString("ja-JP");
    // This is a dated JRA starter snapshot, not a complete live registration census.
    $("data-current-roster").textContent=Number(roster.count||0).toLocaleString("ja-JP");
    const registry=officialRoster.data||{};
    $("data-official-roster").textContent=Number(registry.registered_horses||0)>0?Number(registry.registered_horses).toLocaleString("ja-JP"):"未取得";
    $("data-official-roster-note").textContent=Number(registry.registered_horses||0)>0?("JRA公式名簿 "+registry.snapshot_date+" · 要確認 "+Number(registry.needs_review_horses||0)+"頭"):("JRA公式名簿PDFは未取得。出走実績スナップショット "+Number(registry.dated_starter_snapshot_horses||0)+"頭のみ");
    $("data-registry-importing").textContent=Number(registryImporting.count||0).toLocaleString("ja-JP");
    $("data-training-weights").textContent=Number(trainingWeights.count||0).toLocaleString("ja-JP");
    $("data-history-days").textContent=Number(historyDays.count||0).toLocaleString("ja-JP");
    $("data-history-months").textContent=Number(historyMonths.count||0).toLocaleString("ja-JP");
    $("data-history-imported").textContent=Number(historyImported.count||0).toLocaleString("ja-JP");
    $("data-total-payouts").textContent=Number(payouts.count||0).toLocaleString("ja-JP");
    $("data-total-gates").textContent=Number(gates.count||0).toLocaleString("ja-JP");
    const latest=(run.data||[])[0];
    if(latest)$("import-status").textContent="最終取得 "+new Date(latest.started_at).toLocaleString("ja-JP")+" · "+({success:"成功",partial:"一部成功",failed:"失敗",running:"実行中"}[latest.status]||latest.status)+" · "+latest.pages_scanned+"レースページ";
  }

  async function importJraResults(){
    const btn=$("import-jra-btn");btn.disabled=true;btn.textContent="公式データを取得中…";
    let totalRaces=0,totalRunners=0,totalLaps=0,totalPedigree=0;
    try{
      const raw=$("jra-result-url").value.trim(),parsed=new URL(raw),cname=parsed.searchParams.get("CNAME");
      if(!cname||!/^pw01sde\d{4}\d{4}\d{2}\d{2}\d{2}\d{8}\/[A-F0-9]{2}$/.test(cname))throw new Error("JRA公式のレース結果ページURLを入力してください。");
      const venue=cname.match(/^pw01sde\d{2}(\d{2})/)?.[1];if(!venue)throw new Error("競馬場コードを読み取れませんでした。");
      for(const startRace of [1]){
        $("import-status").textContent="JRA公式ページを取得中… "+(startRace===1?"前半6レース":"後半6レース");
        const endpoint=SUPABASE_URL+"/functions/v1/jra-results-html-import?seed="+encodeURIComponent(cname)+"&venue="+venue+"&startRace="+startRace+"&limit=12";
        const response=await fetch(endpoint,{headers:{apikey:SUPABASE_KEY}}),data=await response.json();
        if(!response.ok)throw new Error(data.error||"取り込みに失敗しました。");
        totalRaces+=Number(data.races_imported||0);totalRunners+=Number(data.runners_imported||0);totalLaps+=Number(data.lap_splits_imported||0);totalPedigree+=Number(data.pedigree_horses||0);
        $("import-status").textContent="JRA公式の全12レースを取り込み中…";
      }
      $("import-status").textContent="取り込み完了 · "+totalRaces+"レース / "+totalRunners+"頭 / 血統"+totalPedigree+"頭 / ラップ"+totalLaps+"区間";
      await refresh();
    }catch(e){console.error(e);$("import-status").textContent=(totalRaces?"一部取り込み済み · "+totalRaces+"レース / ":"取り込み失敗 · ")+e.message;await loadDbTotals().catch(()=>{});}
    finally{btn.disabled=false;btn.textContent="この開催日の公式結果を取り込む";}
  }

  async function loadSources(){
    const [sources,catalog,runs] = await Promise.all([
      db.from("source_registry").select("*").order("provider_name"),
      db.from("source_catalog_entries").select("title,canonical_url,document_type,category,last_seen_at").eq("source_id","jra_public").order("last_seen_at",{ascending:false}).limit(12),
      db.from("source_sync_runs").select("*").eq("source_id","jra_public").order("started_at",{ascending:false}).limit(1)
    ]);
    for(const x of [sources,catalog,runs])if(x.error)throw x.error;
    const items=sources.data||[];
    $("stat-sources").textContent=items.filter(s=>s.license_status==="approved").length+"/"+items.length;
    $("source-list").innerHTML=items.map(s=>`<article class="source-card"><strong>${esc(s.provider_name)}</strong><p>${esc(s.notes||"取得条件確認中")}</p><span class="source-state ${s.license_status==="approved"?"approved":""}">${esc({approved:"利用条件確認済み",review_required:"利用条件の確認が必要",restricted:"制限あり",blocked:"利用不可"}[s.license_status]||s.license_status)} · ${s.enabled?"取得有効":"未接続"}</span></article>`).join("");
    const docs=catalog.data||[];
    $("catalog-list").innerHTML=docs.length?docs.map(x=>`<article class="source-card"><strong>${esc(x.title||"JRA公開資料")}</strong><p>${esc(x.category||"official")} · ${esc(x.document_type)}</p><a href="${esc(x.canonical_url)}" target="_blank" rel="noopener noreferrer" style="color:#e4b85e;font-size:10px">JRA公式ページを開く ↗</a></article>`).join(""):'<div class="empty-state">まだ公式リンクは同期されていません。</div>';
    const latest=(runs.data||[])[0];
    $("sync-status").textContent=latest?`最終同期: ${new Date(latest.started_at).toLocaleString("ja-JP")} · ${latest.status} · ${latest.pages_scanned}ページ / ${latest.links_discovered}リンク`:"同期履歴なし";
  }

  function biasSortMode(){return $("daily-bias-sort")?.value||"top3";}
  function renderBiasCards(target, rows, labelFn) {
    const el=$(target),mode=biasSortMode();
    if(!rows.length){el.innerHTML='<div class="empty-state">当日データがまだありません。確定レースの結果を取り込むと自動集計します。</div>';return;}
    const sorted=[...rows].sort((a,b)=>{
      const ar=Number(a.top3_rate)||0,br=Number(b.top3_rate)||0;
      const ad=ar-Number(a.baseline_top3_rate||0),bd=br-Number(b.baseline_top3_rate||0);
      if(mode==="sample")return Number(b.runners||0)-Number(a.runners||0);
      if(mode==="delta")return bd-ad;
      if(mode==="venue")return String(a.venue_name).localeCompare(String(b.venue_name),"ja")||Number(a.distance_m)-Number(b.distance_m);
      return br-ar||Number(b.runners||0)-Number(a.runners||0);
    });
    el.innerHTML='<details class="bias-detail" style="grid-column:1/-1"><summary>詳細データを見る（'+sorted.length+'区分）</summary><div style="overflow:auto;grid-column:1/-1"><table class="bet-table"><thead><tr><th>競馬場・条件</th><th>脚質 / 枠</th><th>対象頭数</th><th>3着以内</th><th>3着以内率</th><th>当日基準比</th><th>標本</th></tr></thead><tbody>'+sorted.map(r=>{
      const n=Number(r.runners||0),rate=Number(r.top3_rate)*100,base=Number(r.baseline_top3_rate)*100,delta=rate-base;
      return '<tr><td>'+esc(r.venue_name)+' · '+(r.surface==="turf"?"芝":r.surface==="dirt"?"ダート":esc(r.surface))+' '+esc(r.distance_m||"—")+'m</td><td>'+esc(labelFn(r))+'</td><td>'+n+'頭</td><td>'+esc(r.top3)+'頭</td><td>'+rate.toFixed(1)+'%</td><td>'+(Number.isFinite(delta)?(delta>=0?"+":"")+delta.toFixed(1)+"pt":"—")+'</td><td>'+ (n<8?"参考":n<20?"暫定":"比較可能")+'</td></tr>';
    }).join("")+'</tbody></table></div></details>';
  }
  function renderCornerPositionOutcomes(rows){
    const el=$("daily-corner-bias"),mode=biasSortMode();
    if(!rows.length){el.innerHTML='<div class="empty-state">選択日・競馬場のコーナー通過順位データがありません。結果取り込み後に自動集計します。</div>';return;}
    const groups=new Map(),maxCornerByCourse=new Map();
    for(const r of rows){
      const courseKey=[r.venue_name,r.surface,r.distance_m].join("|");
      maxCornerByCourse.set(courseKey,Math.max(Number(r.corner_no),maxCornerByCourse.get(courseKey)||0));
      const key=[r.venue_name,r.surface,r.distance_m,r.corner_no].join("|");
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(r);
    }
    const sumBands=(g,bands)=>{
      const z=g.filter(x=>bands.includes(Number(x.relative_position_band)));
      const starters=z.reduce((n,x)=>n+Number(x.starters||0),0);
      const top3=z.reduce((n,x)=>n+Number(x.top3_count||0),0);
      const fourth=z.reduce((n,x)=>n+Number(x.fourth_fifth_count||0),0);
      const fastest=z.reduce((n,x)=>n+Number(x.fastest_final3f_count||0),0);
      const fastestMiss=z.reduce((n,x)=>n+Number(x.fastest_final3f_missed_top3||0),0);
      return {starters,top3,fourth,fastest,fastestMiss,top3Rate:starters?top3/starters*100:null,fourthRate:starters?fourth/starters*100:null};
    };
    const list=[...groups.values()].map(g=>{
      const first=g[0],samples=Math.min(...g.map(x=>Number(x.sample_races||0)));
      const front=sumBands(g,[1,2]),middle=sumBands(g,[3]),rear=sumBands(g,[4,5]),last=sumBands(g,[5]);
      const enough=samples>=3&&front.starters>=15&&rear.starters>=15;
      const delta=front.top3Rate!==null&&rear.top3Rate!==null?front.top3Rate-rear.top3Rate:null;
      let verdict="判定保留（標本不足）";
      if(enough&&delta!==null){
        if(delta>=15)verdict="前方有利：前寄りの3着以内率が後方より"+delta.toFixed(1)+"pt高い";
        else if(delta<=-15)verdict="後方有利：後方の3着以内率が前寄りより"+Math.abs(delta).toFixed(1)+"pt高い";
        else verdict="前後の明確な優劣は未確認";
      }
      const rearStalls=enough&&rear.fourthRate!==null&&rear.top3Rate!==null&&rear.fourthRate>rear.top3Rate;
      const fastestMissRate=last.fastest?last.fastestMiss/last.fastest*100:null;
      const best=[...g].filter(x=>Number(x.starters)>=5).sort((x,y)=>Number(y.top3_rate_percent)-Number(x.top3_rate_percent))[0]||null;
      const total=g.reduce((n,x)=>n+Number(x.starters||0),0);
      return {g,first,samples,front,middle,rear,last,enough,delta,verdict,rearStalls,fastestMissRate,best,total};
    });
    list.sort((a,b)=>{
      if(mode==="sample")return b.total-a.total;
      if(mode==="rear")return (b.rear.top3Rate??-1)-(a.rear.top3Rate??-1);
      if(mode==="delta")return (b.delta??-999)-(a.delta??-999);
      if(mode==="venue")return String(a.first.venue_name).localeCompare(String(b.first.venue_name),"ja")||String(a.first.surface).localeCompare(String(b.first.surface))||Number(a.first.distance_m)-Number(b.first.distance_m)||Number(a.first.corner_no)-Number(b.first.corner_no);
      return (b.front.top3Rate??-1)-(a.front.top3Rate??-1);
    });
    el.innerHTML=list.map(x=>{
      const first=x.first,surface=first.surface==="turf"?"芝":first.surface==="dirt"?"ダート":first.surface;
      const bestText=x.best?x.best.position_band_label+"（"+Number(x.best.top3_rate_percent).toFixed(1)+"%・"+x.best.top3_count+"/"+x.best.starters+"頭）":"比較できる位置データなし";
      const rearText=x.rear.top3Rate===null?"後方の馬券内率なし":"後方20〜40%＋最後方の3着以内率 "+x.rear.top3Rate.toFixed(1)+"%（"+x.rear.top3+"/"+x.rear.starters+"頭）";
      const fourthText=x.rear.fourthRate===null?"4・5着率なし":"後方20〜40%＋最後方の4・5着率 "+x.rear.fourthRate.toFixed(1)+"%（"+x.rear.fourth+"/"+x.rear.starters+"頭）";
      const fastestText=x.last.fastest?"最後方20%で上がり最速 "+x.last.fastest+"頭中、馬券外 "+x.last.fastestMiss+"頭（"+(x.fastestMissRate??0).toFixed(1)+"%）":"最後方20%の上がり最速データなし";
      const rearConclusion=!x.enough?"前後の有利不利は保留（3レース・各15頭以上が目安）":x.rearStalls?"後方は3着以内より4・5着止まりが多い。後方一気は割引材料。":x.delta!==null&&x.delta>=15?"前寄りが優勢。後方勢は中団〜後寄りのどこまで押し上げられるかを確認。":x.delta!==null&&x.delta<=-15?"後方からも届く傾向。差し・追込を評価できる。":"前後差は小さく、脚質だけでは決めにくい。";
      return '<article class="source-card" style="grid-column:1/-1"><strong>'+esc(first.venue_name)+' · '+surface+' '+esc(first.distance_m)+'m · '+esc(first.corner_no)+'コーナー'+(Number(first.corner_no)===maxCornerByCourse.get([first.venue_name,first.surface,first.distance_m].join("|"))?'（最終コーナー）':'')+'</strong><p>'+esc(x.verdict)+'</p><span class="source-state">'+x.samples+'レース・'+x.total+'頭 · 前寄り3着内 '+(x.front.top3Rate===null?'—':x.front.top3Rate.toFixed(1)+'%')+' · 後方3着内 '+(x.rear.top3Rate===null?'—':x.rear.top3Rate.toFixed(1)+'%')+'</span><p>'+esc(rearConclusion)+'</p><span class="source-state">'+esc(rearText)+' · '+esc(fourthText)+'</span><span class="source-state">'+esc(fastestText)+' · 位置別の最高到達率：'+esc(bestText)+'</span><details class="bias-detail"><summary>通過位置ごとの詳細を見る</summary><div style="overflow:auto"><table class="bet-table"><thead><tr><th>通過位置</th><th>平均通過順位</th><th>頭数</th><th>3着以内</th><th>4・5着</th><th>6着以下</th><th>3着以内率</th><th>4・5着率</th><th>上がり最速→馬券外</th><th>平均着順</th></tr></thead><tbody>'+x.g.sort((a,b)=>Number(a.relative_position_band)-Number(b.relative_position_band)).map(r=>{
        const fast=Number(r.fastest_final3f_count||0),miss=Number(r.fastest_final3f_missed_top3||0);
        return '<tr><td>'+esc(r.position_band_label)+'</td><td>'+esc(r.avg_passing_position)+'</td><td>'+Number(r.starters||0)+'</td><td>'+Number(r.top3_count||0)+'</td><td>'+Number(r.fourth_fifth_count||0)+'</td><td>'+Number(r.sixth_or_lower_count||0)+'</td><td>'+Number(r.top3_rate_percent).toFixed(1)+'%</td><td>'+Number(r.fourth_fifth_rate_percent).toFixed(1)+'%</td><td>'+(fast?miss+'/'+fast:'—')+'</td><td>'+esc(r.avg_finish_position)+'</td></tr>';
      }).join("")+'</tbody></table></div></details></article>';
    }).join("");
  }
  const TRACK_STABILITY_LIMITS={cushionValue:0.5,moisturePercentagePoints:1.0};
  function dailyTrackGoing(snapshot){
    const value=String(snapshot?.going||"").trim();
    return value&&value!=="複数"&&value!=="未取得"?value:null;
  }
  function numberOrNull(value){
    if(value===null||value===undefined||value==="")return null;
    const n=Number(value);
    return Number.isFinite(n)?n:null;
  }
  function buildTrackObservationSnapshots(rows,notes){
    const map=new Map();
    const get=(date,venue,surface)=>{
      const key=[date,venue,surface].join("|");
      if(!map.has(key))map.set(key,{
        race_date:date,venue_name:venue,surface,going:null,weather:null,
        rainfallMm:null,sprinkling:null,cushionValue:null,cushionMeasuredAt:null,
        moistureFinishLine:null,moistureFourthCorner:null,moistureMeasuredAt:null,
        measurementNotes:[],sourceUrl:null,sourceIds:[]
      });
      return map.get(key);
    };
    const ordered=[...(rows||[])].sort((a,b)=>String(b.observed_at||"").localeCompare(String(a.observed_at||"")));
    for(const row of ordered){
      const snapshot=get(row.race_date,row.venue_name,row.surface);
      if(!snapshot.sourceUrl&&row.source_url)snapshot.sourceUrl=row.source_url;
      if(row.going&&!snapshot.going)snapshot.going=row.going;
      if(row.weather_condition&&!snapshot.weather)snapshot.weather=row.weather_condition;
      if(row.rainfall_mm!==null&&row.rainfall_mm!==undefined&&snapshot.rainfallMm===null)snapshot.rainfallMm=numberOrNull(row.rainfall_mm);
      if(row.sprinkling_status!==null&&row.sprinkling_status!==undefined&&snapshot.sprinkling===null)snapshot.sprinkling=row.sprinkling_status;
      if(row.observation_kind==="cushion_measurement"&&snapshot.cushionValue===null){
        snapshot.cushionValue=numberOrNull(row.cushion_value);
        snapshot.cushionMeasuredAt=row.cushion_measured_at||row.observed_at||null;
      }
      if(row.observation_kind==="moisture_measurement"&&snapshot.moistureFinishLine===null&&snapshot.moistureFourthCorner===null){
        snapshot.moistureFinishLine=numberOrNull(row.surface==="turf"?row.moisture_finish_line_turf:row.moisture_finish_line_dirt);
        snapshot.moistureFourthCorner=numberOrNull(row.surface==="turf"?row.moisture_fourth_corner_turf:row.moisture_fourth_corner_dirt);
        snapshot.moistureMeasuredAt=row.moisture_measured_at||row.observed_at||null;
        if(row.raw_payload?.measurement_note)snapshot.measurementNotes.push(row.raw_payload.measurement_note);
      }
      if(row.source_id&&!snapshot.sourceIds.includes(row.source_id))snapshot.sourceIds.push(row.source_id);
    }
    for(const note of notes||[]){
      const snapshot=get(note.race_date,note.venue_name,note.surface);
      const observation=note.observation||{};
      if(!snapshot.going&&note.going&&note.going!=="複数")snapshot.going=note.going;
      if(!snapshot.weather&&note.weather)snapshot.weather=note.weather;
      if(snapshot.cushionValue===null)snapshot.cushionValue=numberOrNull(observation.cushion_value??observation.cushion_value_mean);
      if(snapshot.moistureFinishLine===null)snapshot.moistureFinishLine=numberOrNull(observation.moisture_finish_line??observation.moisture_finish);
      if(snapshot.moistureFourthCorner===null)snapshot.moistureFourthCorner=numberOrNull(observation.moisture_fourth_corner??observation.moisture_4c_inside??observation.moisture_4c);
      if(!snapshot.sourceUrl&&Array.isArray(observation.source_urls))snapshot.sourceUrl=observation.source_urls[0]||null;
    }
    return map;
  }
  function sameDailyTrackCondition(sunday,saturday){
    const sg=dailyTrackGoing(sunday),tg=dailyTrackGoing(saturday);
    if(!sg||!tg||sg!==tg)return false;
    const weather=[sunday.weather,saturday.weather].filter(Boolean).join(" ");
    if(/雨|雪/.test(weather))return false;
    const rainNow=numberOrNull(sunday.rainfallMm),rainPrior=numberOrNull(saturday.rainfallMm);
    if(rainNow===null||rainPrior===null||rainNow>0||rainPrior>0)return false;
    const surface=sunday.surface||saturday.surface;
    if(surface==="turf"){
      if(sunday.sprinkling===null||sunday.sprinkling===undefined||saturday.sprinkling===null||saturday.sprinkling===undefined)return false;
      if(String(sunday.sprinkling)!==String(saturday.sprinkling))return false;
      const c1=numberOrNull(sunday.cushionValue),c0=numberOrNull(saturday.cushionValue);
      if(c1===null||c0===null||Math.abs(c1-c0)>TRACK_STABILITY_LIMITS.cushionValue)return false;
    }
    const finishNow=numberOrNull(sunday.moistureFinishLine),finishPrior=numberOrNull(saturday.moistureFinishLine);
    const fourthNow=numberOrNull(sunday.moistureFourthCorner),fourthPrior=numberOrNull(saturday.moistureFourthCorner);
    if(finishNow===null||finishPrior===null||fourthNow===null||fourthPrior===null)return false;
    if(Math.abs(finishNow-finishPrior)>TRACK_STABILITY_LIMITS.moisturePercentagePoints)return false;
    if(Math.abs(fourthNow-fourthPrior)>TRACK_STABILITY_LIMITS.moisturePercentagePoints)return false;
    return true;
  }
  function renderDailyBiasHighlights(signals){
    const el=$("daily-bias-highlights");
    if(!el)return;
    const eligible=signals.filter(s=>s.sampleRaces>=3&&s.runners>=15&&Number.isFinite(s.delta));
    const hot=eligible.filter(s=>s.delta>0).sort((a,b)=>b.delta-a.delta).slice(0,4);
    const cold=eligible.filter(s=>s.delta<0).sort((a,b)=>a.delta-b.delta).slice(0,4);
    const item=s=>'<li><strong>'+esc(s.venue_name)+' · '+(s.surface==="turf"?"芝":s.surface==="dirt"?"ダート":esc(s.surface))+' '+esc(s.distance_m)+'m</strong><br>'+esc(s.category)+'：'+esc(s.condition)+'<br><span class="source-state">'+s.top3Rate.toFixed(1)+'%（'+s.top3+'/'+s.runners+'頭） · 当日基準比 '+(s.delta>=0?"+":"")+s.delta.toFixed(1)+'pt · '+s.sampleRaces+'レース</span></li>';
    const list=(rows,empty)=>rows.length?'<ol>'+rows.map(item).join("")+'</ol>':'<p class="subtle">'+empty+'</p>';
    el.innerHTML='<article class="source-card"><strong>熱い条件</strong><p class="subtle">当日の同競馬場・芝ダート・距離の基準率を上回った条件。3レース・15頭以上のみ。</p>'+list(hot,"基準率を上回る条件は、標本条件を満たしていません。")+'</article><article class="source-card"><strong>寒い条件</strong><p class="subtle">当日の同条件基準率を下回った条件。実績・人気だけで安全とは判断しません。</p>'+list(cold,"基準率を下回る条件は、標本条件を満たしていません。")+'</article>';
  }
  function buildPreRaceConditionSignals(targetRace, allRaces, resultRows, entryByRaceHorse) {
    const cutoff=targetRace?.start_at?new Date(targetRace.start_at).getTime():NaN;
    if(!Number.isFinite(cutoff))return [];
    const priorRaceKeys=new Set(allRaces.filter(r=>
      r.venue_name===targetRace.venue_name&&r.surface===targetRace.surface&&Number(r.distance_m)===Number(targetRace.distance_m)&&
      r.start_at&&new Date(r.start_at).getTime()<cutoff
    ).map(r=>r.race_key));
    const priorRows=resultRows.filter(h=>priorRaceKeys.has(h.race_key)&&h.finish_status==="finished"&&h.finish_position!=null);
    if(!priorRows.length)return [];
    const baselineTop3=priorRows.filter(h=>Number(h.finish_position)<=3).length;
    const baselineRate=baselineTop3/priorRows.length;
    const groups=new Map();
    const add=(type,category,condition,matchType,matchValue,h)=>{
      if(matchValue===null||matchValue===undefined||String(matchValue).trim()==="")return;
      const cornerNo=type==="position"&&Array.isArray(h.corner_positions?.positions)?h.corner_positions.positions.length:null;
      const key=[type,String(matchValue),cornerNo??""].join("|");
      if(!groups.has(key))groups.set(key,{type,category,condition,matchType,matchValue:String(matchValue),cornerNo,runners:0,top3:0,fourthFifth:0,sixthPlus:0,raceKeys:new Set()});
      const g=groups.get(key);g.runners++;
      const pos=Number(h.finish_position);
      if(pos<=3)g.top3++;else if(pos<=5)g.fourthFifth++;else g.sixthPlus++;
      g.raceKeys.add(h.race_key);
    };
    const bandFor=(passing,fieldSize)=>{
      if(!Number.isFinite(passing)||!Number.isFinite(fieldSize)||fieldSize<=1)return null;
      return Math.min(5,Math.max(1,Math.floor((passing-1)/(fieldSize-1)*5)+1));
    };
    for(const h of priorRows){
      const e=entryByRaceHorse.get(h.race_key+"|"+h.horse_number)||{};
      const style=h.running_style||e.running_style;
      if(style)add("style","脚質",style,"style",style,h);
      const gate=h.gate_number??e.gate_number;
      if(gate!=null){
        const gateBand=Number(gate)<=3?"内":Number(gate)<=6?"中":"外";
        add("gate","枠",gateBand,"gate",gateBand,h);
      }
      const pedigreeVerified=String(h.raw_payload?.pedigree_verified??"") === "true";
      if(pedigreeVerified){
        if(h.sire_name)add("pedigree","父",h.sire_name,"sire",h.sire_name,h);
        if(h.damsire_name)add("pedigree","母父",h.damsire_name,"damsire",h.damsire_name,h);
      }
      const race=allRaces.find(r=>r.race_key===h.race_key);
      const corners=h.corner_positions?.positions;
      if(race&&Array.isArray(corners)&&corners.length){
        const last=Number(corners[corners.length-1]);
        const band=bandFor(last,Number(race.field_size));
        if(band===1||band===2)add("position","コーナー位置","前方（前20〜40%）","position","front",h);
        if(band===4||band===5)add("position","コーナー位置","後方（後20〜40%）","position","rear",h);
      }
    }
    return [...groups.values()].map(g=>{
      const top3Rate=g.top3/g.runners;
      return { ...g, sampleRaces:g.raceKeys.size, baselineRate, top3Rate, delta:top3Rate-baselineRate,
        cornerNo:g.cornerNo??null, fourthFifthRate:g.fourthFifth/g.runners, sixthPlusRate:g.sixthPlus/g.runners };
    }).filter(g=>g.sampleRaces>=3&&g.runners>=15);
  }
  function renderDailyBiasMatches(entries,raceByKey,signalsByRace,historiesByHorse){
    const el=$("daily-bias-matches");
    if(!el)return;
    const ranked=globalThis.JRAConditionMatchEngine.rank(entries,raceByKey,signalsByRace,historiesByHorse);
    if($("stat-value"))$("stat-value").textContent=String(ranked.length);
    if(!entries.length){
      el.innerHTML='<div class="empty-state">選択日の未発走レースに照合可能な出走馬データがありません。JRA公式出馬表の公開後に照合します。</div>';
      return;
    }
    if(!ranked.length){
      const gateUnknown=entries.filter(e=>e.gate_number==null).length,styleUnknown=entries.filter(e=>!e.running_style).length;
      el.innerHTML='<div class="empty-state">当日実測から確定した好条件に一致する馬はいません。該当馬を無理におすすめへ掲載していません。全馬の馬柱は各レース詳細から確認できます。枠順未確定 '+gateUnknown+'頭・脚質未取得 '+styleUnknown+'頭。</div>';
      return;
    }
    const rankLabel={4:"★",3:"◎",2:"〇",1:"▲"};
    const rankName={4:"全条件一致",3:"高一致",2:"複数条件一致",1:"部分一致"};
    el.innerHTML='<div class="subtle" style="grid-column:1/-1">当日基準を上回り、標本条件を満たした好条件だけを照合。冷えた条件は加点しません。血統・脚質・枠・過去の過去走の脚質・コーナー位置を含む4分類で評価し、同じ分類の複数一致は二重加点しません。</div>'+ranked.map(x=>{
      const e=x.entry;
      const detail=x.details.map(s=>{
        const rate=Number(s.top3Rate).toFixed(1),base=Number(s.baselineRate).toFixed(1),delta=Number(s.delta).toFixed(1);
        const evidence=s.criterion==="脚質"&&s.styleEvidenceCount?" / 過去走"+s.styleEvidenceCount+"件から推定":"";
        return '<li><strong>'+esc(s.category)+'：'+esc(s.condition)+'</strong>（3着内 '+rate+'% / 基準 '+base+'% / 差 '+(Number(s.delta)>=0?"+":"")+delta+'pt、'+s.runners+'頭・'+s.sampleRaces+'レース'+esc(evidence)+'）</li>';
      }).join("");
      const stage=e.entry_stage==="registered"?"特別登録（出走未確定）":e.entry_stage==="provisional"?"出馬表・枠順確定前":"JRA出馬表";
      return '<article class="source-card condition-match-card"><div class="condition-match-head"><strong>'+esc(x.race.venue_name)+' '+esc(x.race.race_no)+'R · '+esc(e.horse_number??"馬番未確定")+'. '+esc(e.horse_name)+'</strong><span class="condition-rank rank-'+x.count+'">'+rankLabel[x.count]+'</span></div><span class="source-state">'+stage+' · '+rankName[x.count]+' · '+x.count+'/4条件</span><details><summary>一致した条件と実測根拠を見る</summary><ul>'+detail+'</ul>'+(x.positionEvidenceCount?'<p class="source-state">脚質は同芝ダート・近い距離の確認済み過去走、コーナー位置は同競馬場・同芝ダート・近い距離の確認済み過去走'+x.positionEvidenceCount+'件を照合。</p>':"")+'</details></article>';
    }).join("");
  }
  async function loadDailyBias(){
    if(!db)return;
    const day=$("race-date")?.value||jstDate();
    const selectedVenue=$("daily-bias-venue-filter")?.value||"";
    const dateObj=new Date(day+"T00:00:00Z");
    const isSunday=dateObj.getUTCDay()===0;
    const saturdayDate=new Date(dateObj);saturdayDate.setUTCDate(saturdayDate.getUTCDate()-1);
    const saturday=saturdayDate.toISOString().slice(0,10);
    const targetDates=isSunday?[day,saturday]:[day];
    const [styleRes,gateRes,cornerRes,pedigreeRes,raceRes,trackRes,trackObservationRes]=await Promise.all([
      db.from("daily_running_style_bias").select("*").in("race_date",targetDates),
      db.from("daily_gate_bias").select("*").in("race_date",targetDates),
      db.from("daily_corner_position_outcomes").select("*").in("race_date",targetDates).order("venue_name").order("surface").order("distance_m").order("corner_no").order("relative_position_band").range(0,4999),
      db.from("daily_pedigree_bias").select("*").in("race_date",targetDates).order("runners",{ascending:false}).range(0,1999),
      db.from("races").select("race_key,race_date,venue_name,race_no,status,surface,distance_m,field_size,start_at").in("race_date",targetDates),
      db.from("daily_track_notes").select("*").in("race_date",targetDates).order("calculated_at",{ascending:false}).limit(200),
      db.from("track_weather_observations").select("race_date,venue_name,surface,observed_at,observation_kind,cushion_value,moisture_finish_line_turf,moisture_fourth_corner_turf,moisture_finish_line_dirt,moisture_fourth_corner_dirt,cushion_measured_at,moisture_measured_at,track_condition_measured_at,going,rainfall_mm,weather_condition,sprinkling_status,source_id,source_url,raw_payload").in("race_date",targetDates).order("observed_at",{ascending:false}).limit(800)
    ]);
    for(const x of [styleRes,gateRes,cornerRes,pedigreeRes,raceRes,trackRes,trackObservationRes])if(x.error)throw x.error;
    const allRaces=raceRes.data||[],notes=trackRes.data||[],trackObservationRows=trackObservationRes.data||[];
    const trackSnapshots=buildTrackObservationSnapshots(trackObservationRows,notes);
    const saturdayIncluded=new Set();
    if(isSunday){
      for(const current of [...trackSnapshots.values()].filter(x=>x.race_date===day)){
        const prior=trackSnapshots.get([saturday,current.venue_name,current.surface].join("|"));
        if(prior&&sameDailyTrackCondition(current,prior))saturdayIncluded.add([current.venue_name,current.surface].join("|"));
      }
    }
    const dateAllowed=(venue,surface,date)=>date===day||(date===saturday&&saturdayIncluded.has([venue,surface].join("|")));
    const venueNames=[...new Set(allRaces.filter(x=>x.race_date===day).map(x=>x.venue_name).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"));
    const venueSelect=$("daily-bias-venue-filter");
    if(venueSelect){
      const old=venueSelect.value;
      const options='<option value="">全競馬場</option>'+venueNames.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
      if(venueSelect.dataset.options!==options){venueSelect.innerHTML=options;venueSelect.dataset.options=options;}
      if(venueNames.includes(old))venueSelect.value=old;
      else if(selectedVenue)venueSelect.value="";
    }
    const venue=venueSelect?.value||"";
    const inScopeRace=r=>dateAllowed(r.venue_name,r.surface,r.race_date)&&(!venue||r.venue_name===venue);
    const scopedRaces=allRaces.filter(inScopeRace);
    const scopedKeys=scopedRaces.map(x=>x.race_key);
    const raceByKey=new Map(allRaces.filter(r=>r.race_date===day).map(r=>[r.race_key,r]));
    const candidateRaces=[...raceByKey.values()].filter(r=>(!venue||r.venue_name===venue)&&r.status!=="finished"&&r.status!=="cancelled"&&r.start_at&&new Date(r.start_at).getTime()>Date.now());
    const selectedRaceKeys=candidateRaces.map(r=>r.race_key);
    const [resultRes,entryRes]=await Promise.all([
      scopedKeys.length?db.from("race_horse_results").select("race_key,horse_number,finish_position,finish_status,gate_number,running_style,final_3f_ms,corner_positions,sire_name,damsire_name,raw_payload").in("race_key",scopedKeys).eq("finish_status","finished").not("finish_position","is",null):Promise.resolve({data:[],error:null}),
      scopedKeys.length?db.from("entries").select("race_key,horse_id,horse_id_identity_verified,horse_number,gate_number,horse_name,running_style,sire_name,damsire_name,pedigree_verified,status,entry_stage").in("race_key",scopedKeys):Promise.resolve({data:[],error:null})
    ]);
    if(resultRes.error)throw resultRes.error;if(entryRes.error)throw entryRes.error;
    const resultRows=resultRes.data||[],allEntries=entryRes.data||[];
    const entries=allEntries.filter(e=>selectedRaceKeys.includes(e.race_key));
    const completedRaceKeys=new Set(resultRows.map(x=>x.race_key));
    const totalRaces=completedRaceKeys.size,totalRunners=resultRows.length;
    const officialFinishedRaceCount=scopedRaces.filter(r=>r.status==="finished").length;
    const totalTop3=resultRows.filter(x=>Number(x.finish_position)<=3).length;
    const trackNotes=notes.filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue));
    const visibleTrackSnapshots=[...trackSnapshots.values()].filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue)).sort((a,b)=>String(b.race_date).localeCompare(String(a.race_date))||String(a.venue_name).localeCompare(String(b.venue_name),"ja")||String(a.surface).localeCompare(String(b.surface)));
    const raceMetaByKey=new Map(allRaces.map(r=>[r.race_key,r]));
    const entryByRaceHorse=new Map(allEntries.map(e=>[e.race_key+"|"+e.horse_number,e]));
    const verifiedIds=[...new Set(entries.filter(e=>e.horse_id&&e.horse_id_identity_verified).map(e=>e.horse_id))];
    let positionHistoryRows=[];
    if(verifiedIds.length){
      const historyResults=await Promise.all(verifiedIds.map(horseId=>
        db.from("verified_horse_race_history")
          .select("race_key,horse_id,race_date,venue_name,surface,distance_m,field_size,corner_positions,running_style")
          .eq("horse_id",horseId).lt("race_date",day)
          .order("race_date",{ascending:false}).limit(5)
      ));
      const failedHistory=historyResults.find(x=>x.error);
      if(failedHistory)console.warn("Condition-match five-start history unavailable:",failedHistory.error);
      else positionHistoryRows=historyResults.flatMap(x=>x.data||[]);
    }
    const historiesByHorse=new Map();
    for(const h of positionHistoryRows){
      if(!historiesByHorse.has(h.horse_id))historiesByHorse.set(h.horse_id,[]);
      historiesByHorse.get(h.horse_id).push(h);
    }
    const baselineByCourse=new Map();
    for(const h of resultRows){
      const race=raceMetaByKey.get(h.race_key);if(!race)continue;
      const key=[race.venue_name,race.surface,race.distance_m].join("|");
      if(!baselineByCourse.has(key))baselineByCourse.set(key,{runners:0,top3:0});
      const b=baselineByCourse.get(key);b.runners++;if(Number(h.finish_position)<=3)b.top3++;
    }
    const baseFor=row=>baselineByCourse.get([row.venue_name,row.surface,row.distance_m].join("|"))||{runners:0,top3:0};
    const groupRows=(rows,keyFields,sumFields,averageFields=[])=>{
      const map=new Map();
      for(const row of rows){
        const key=keyFields.map(k=>String(row[k]??"")).join("|");
        if(!map.has(key)){
          const item={...row};
          for(const field of sumFields)item[field]=0;
          item.__avgSums={};item.__avgWeights={};
          for(const field of averageFields){item.__avgSums[field]=0;item.__avgWeights[field]=0;}
          map.set(key,item);
        }
        const item=map.get(key);
        for(const field of sumFields)item[field]+=Number(row[field]||0);
        const weight=Number(row.runners??row.starters??0);
        for(const field of averageFields){
          if(row[field]!==null&&row[field]!==undefined&&Number.isFinite(Number(row[field]))){
            item.__avgSums[field]+=Number(row[field])*weight;item.__avgWeights[field]+=weight;
          }
        }
      }
      return [...map.values()].map(item=>{
        for(const field of averageFields)item[field]=item.__avgWeights[field]?item.__avgSums[field]/item.__avgWeights[field]:null;
        delete item.__avgSums;delete item.__avgWeights;
        item.race_date=day;
        return item;
      });
    };
    const rawStyles=(styleRes.data||[]).filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue));
    const rawGates=(gateRes.data||[]).filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue));
    const rawCornerRows=(cornerRes.data||[]).filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue));
    const rawPedigreeRows=(pedigreeRes.data||[]).filter(x=>dateAllowed(x.venue_name,x.surface,x.race_date)&&(!venue||x.venue_name===venue));
    const styles=groupRows(rawStyles,["venue_name","surface","distance_m","running_style"],["runners","top3"]);
    for(const r of styles){const b=baseFor(r);r.top3_rate=r.runners?r.top3/r.runners:0;r.baseline_top3_rate=b.runners?b.top3/b.runners:0;}
    const gates=groupRows(rawGates,["venue_name","surface","distance_m","gate_band"],["runners","top3"]);
    for(const r of gates){const b=baseFor(r);r.top3_rate=r.runners?r.top3/r.runners:0;r.baseline_top3_rate=b.runners?b.top3/b.runners:0;}
    const pedigreeRows=groupRows(rawPedigreeRows,["venue_name","surface","distance_m","pedigree_role","pedigree_name"],["runners","top3","fourth_fifth","sample_races"],["avg_final_3f_seconds"]);
    for(const r of pedigreeRows){const b=baseFor(r);r.top3_rate_percent=r.runners?100*r.top3/r.runners:0;r.fourth_fifth_rate_percent=r.runners?100*r.fourth_fifth/r.runners:0;r.baseline_runners=b.runners;r.baseline_top3_rate_percent=b.runners?100*b.top3/b.runners:0;}
    const cornerRows=groupRows(rawCornerRows,["venue_name","surface","distance_m","corner_no","relative_position_band"],["starters","top3_count","fourth_fifth_count","sixth_or_lower_count","winners","fastest_final3f_count","fastest_final3f_top3","fastest_final3f_missed_top3","sample_races"],["avg_passing_position","avg_finish_position"]);
    for(const r of cornerRows){r.top3_rate_percent=r.starters?100*r.top3_count/r.starters:0;r.fourth_fifth_rate_percent=r.starters?100*r.fourth_fifth_count/r.starters:0;}
    const styleRaceKeys=new Map(),gateRaceKeys=new Map();
    const addRace=(map,key,raceKey)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(raceKey);};
    for(const h of resultRows){
      const race=raceMetaByKey.get(h.race_key);if(!race)continue;
      const entry=entryByRaceHorse.get(h.race_key+"|"+h.horse_number);
      const style=h.running_style||entry?.running_style;
      if(style)addRace(styleRaceKeys,[race.venue_name,race.surface,race.distance_m,style].join("|"),h.race_key);
      if(h.gate_number!=null){
        const band=Number(h.gate_number)<=3?"内":Number(h.gate_number)<=6?"中":"外";
        addRace(gateRaceKeys,[race.venue_name,race.surface,race.distance_m,band].join("|"),h.race_key);
      }
    }
    const signals=[];
    const addSignal=(type,category,condition,matchType,matchValue,row,races)=>{
      const runners=Number(row.runners??row.starters??0),top3=Number(row.top3??row.top3_count??0);
      const top3Rate=type==="pedigree"?Number(row.top3_rate_percent):Number(row.top3_rate)*100;
      const baseline=type==="pedigree"?Number(row.baseline_top3_rate_percent):Number(row.baseline_top3_rate)*100;
      const sampleRaces=Number(row.sample_races??races??0);
      if(!Number.isFinite(top3Rate)||!Number.isFinite(baseline))return;
      signals.push({type,category,condition,matchType,matchValue,venue_name:row.venue_name,surface:row.surface,distance_m:row.distance_m,cornerNo:row.corner_no??null,runners,top3,top3Rate,baseline,baselineRate:baseline,delta:top3Rate-baseline,sampleRaces});
    };
    for(const r of styles)addSignal("style","脚質",r.running_style,"style",r.running_style,r,styleRaceKeys.get([r.venue_name,r.surface,r.distance_m,r.running_style].join("|"))?.size||0);
    for(const r of gates)addSignal("gate","枠",r.gate_band,"gate",r.gate_band,r,gateRaceKeys.get([r.venue_name,r.surface,r.distance_m,r.gate_band].join("|"))?.size||0);
    for(const r of pedigreeRows)addSignal("pedigree",r.pedigree_role,r.pedigree_name,r.pedigree_role==="父"?"sire":"damsire",r.pedigree_name,r,r.sample_races);
    const cornerGroups=new Map();
    for(const r of cornerRows){const key=[r.venue_name,r.surface,r.distance_m,r.corner_no].join("|");if(!cornerGroups.has(key))cornerGroups.set(key,[]);cornerGroups.get(key).push(r);}
    for(const group of cornerGroups.values()){
      const first=group[0],total=group.reduce((n,r)=>n+Number(r.starters||0),0),totalTop3=group.reduce((n,r)=>n+Number(r.top3_count||0),0);
      const baseline=total?totalTop3/total*100:null;
      for(const [label,bands] of [["前方（前20〜40%）",[1,2]],["後方（後20〜40%）",[4,5]]]){
        const rows=group.filter(r=>bands.includes(Number(r.relative_position_band)));
        const runners=rows.reduce((n,r)=>n+Number(r.starters||0),0),top3=rows.reduce((n,r)=>n+Number(r.top3_count||0),0);
        const sampleRaces=rows.length?Math.min(...rows.map(r=>Number(r.sample_races||0))):0;
        if(runners&&baseline!==null)addSignal("position","コーナー位置",label,"position",label,{...first,runners,top3,top3_rate:runners?top3/runners:0,baseline_top3_rate:baseline/100},sampleRaces);
      }
    }
    const dateLabel=day+(saturdayIncluded.size?"（馬場条件一致の競馬場・芝ダートは土曜分も統合）":"");
    const trackNoteCards=trackNotes.map(n=>{
      const o=n.observation||{},conditions=Array.isArray(o.race_conditions)?o.race_conditions:[];
      const goings=[...new Set(conditions.map(x=>x.going).filter(Boolean))],weathers=[...new Set(conditions.map(x=>x.weather).filter(Boolean))];
      const goingText=goings.join(" / ")||n.going||"未取得",weatherText=weathers.join(" / ")||n.weather||"未取得";
      const cushion=o.cushion_value??o.cushion_value_mean,moisture=o.moisture_4c_inside??o.moisture_4c;
      const extras=[cushion!==undefined?"クッション値 "+cushion:"クッション値 未取得",moisture!==undefined?"含水率 "+moisture:"含水率 未取得"];
      const src=Array.isArray(o.source_urls)?o.source_urls[0]:null;
      return '<article class="source-card"><strong>'+esc(n.race_date)+' · '+esc(n.venue_name)+' · '+(n.surface==="turf"?"芝":n.surface==="dirt"?"ダート":esc(n.surface))+'</strong><p>馬場状態：'+esc(goingText)+'<br>天候：'+esc(weatherText)+'</p><span class="source-state">結果確認 '+n.sample_races+'レース · '+esc(n.confidence)+'</span><span class="source-state">'+extras.join(" · ")+'</span>'+(src?'<a href="'+esc(src)+'" target="_blank" rel="noopener">JRA公式結果の出典</a>':"")+'</article>';
    });
    const officialWeatherCards=visibleTrackSnapshots.map(s=>{
      const surface=s.surface==="turf"?"芝":"ダート";
      const cushion=s.cushionValue===null?"":'クッション値 '+s.cushionValue+(s.cushionMeasuredAt?'（'+new Date(s.cushionMeasuredAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tokyo"})+'）':"");
      const moisture=s.moistureFinishLine===null&&s.moistureFourthCorner===null?"含水率 未取得":
        '含水率 ゴール前 '+(s.moistureFinishLine===null?"—":s.moistureFinishLine+"%")+' / 4コーナー '+(s.moistureFourthCorner===null?"—":s.moistureFourthCorner+"%");
      const rainfall=s.rainfallMm===null?"雨量 未取得":"雨量 "+s.rainfallMm+"mm";
      const sprinkling=s.surface==="turf"&&s.sprinkling!==null?"散水 "+s.sprinkling:null;
      const note=s.measurementNotes.length?s.measurementNotes.join(" / "):"";
      const times=[s.cushionMeasuredAt,s.moistureMeasuredAt].filter(Boolean).map(x=>new Date(x).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}));
      const src=s.sourceUrl;
      return '<article class="source-card"><strong>'+esc(s.race_date)+' · '+esc(s.venue_name)+' · '+surface+'</strong><p>馬場状態：'+esc(s.going||"未取得")+'<br>天候：'+esc(s.weather||"未取得")+'</p><span class="source-state">'+esc(cushion||"クッション値 未取得")+'</span><span class="source-state">'+esc(moisture)+'</span><span class="source-state">'+esc(rainfall)+(sprinkling?" · "+esc(sprinkling):"")+'</span>'+(times.length?'<span class="source-state">測定 '+esc([...new Set(times)].join(" / "))+'</span>':"")+(note?'<span class="source-state">'+esc(note)+'</span>':"")+(src?'<a href="'+esc(src)+'" target="_blank" rel="noopener">JRA公式データ</a>':"")+'</article>';
    });
    const trackCards=[...trackNoteCards,...officialWeatherCards];
    $("daily-track-notes").innerHTML=trackCards.length?trackCards.join(""):'<div class="empty-state">選択日のJRA公式馬場情報・測定履歴がまだありません。</div>';
    const weekendText=saturdayIncluded.size?[...saturdayIncluded].map(x=>x.replace("|"," ")).join("・")+" の土曜分を統合":isSunday?"土曜分は馬場状態の一致を確認できず統合していません":"日曜日を選択すると、馬場状態が一致した土曜分を自動統合します";
    $("daily-bias-summary").innerHTML='<article class="source-card"><strong>対象日</strong><p>'+esc(dateLabel)+'</p><span class="source-state">選択した開催日</span></article><article class="source-card"><strong>結果取り込み状況</strong><p>'+totalRaces+' / '+officialFinishedRaceCount+'レース</p><span class="source-state">公式確定済みレースのうち、着順データを取得できた件数</span></article><article class="source-card"><strong>確定出走馬</strong><p>'+totalRunners+'頭</p><span class="source-state">3着以内 '+totalTop3+'頭を含む</span></article><article class="source-card"><strong>脚質・枠集計</strong><p>'+(styles.length+gates.length)+'区分</p><span class="source-state">競馬場・芝ダート・距離別</span></article><article class="source-card"><strong>コーナー位置集計</strong><p>'+cornerRows.length+'区分</p><span class="source-state">5段階・3着以内／4・5着／6着以下</span></article><article class="source-card"><strong>血統集計</strong><p>'+pedigreeRows.length+'区分</p><span class="source-state">JRA公式照合済みの父・母父のみ</span></article><article class="source-card"><strong>土曜データ</strong><p>'+esc(saturdayIncluded.size?"条件一致分を統合":"統合なし")+'</p><span class="source-state">'+esc(weekendText)+'</span></article>';
    renderDailyBiasHighlights(signals);
    const signalsByRace=new Map();
    for(const targetRace of candidateRaces){
      signalsByRace.set(targetRace.race_key,buildPreRaceConditionSignals(targetRace,scopedRaces,resultRows,entryByRaceHorse));
    }
    renderDailyBiasMatches(entries,raceByKey,signalsByRace,historiesByHorse);
    renderBiasCards("daily-style-bias",styles,r=>(r.running_style||"脚質不明"));
    renderBiasCards("daily-gate-bias",gates,r=>(r.gate_band||"枠不明"));
    if(pedigreeRows.length){
      const mode=biasSortMode(),sortedPedigree=[...pedigreeRows].sort((a,b)=>{
        if(mode==="sample")return Number(b.runners)-Number(a.runners);
        if(mode==="delta")return (Number(b.top3_rate_percent)-Number(b.baseline_top3_rate_percent))-(Number(a.top3_rate_percent)-Number(a.baseline_top3_rate_percent));
        if(mode==="venue")return String(a.venue_name).localeCompare(String(b.venue_name),"ja")||Number(a.distance_m)-Number(b.distance_m);
        return Number(b.top3_rate_percent)-Number(a.top3_rate_percent)||Number(b.runners)-Number(a.runners);
      });
      $("daily-sire-bias").innerHTML='<div class="subtle">JRA公式プロフィールで血統照合済みの結果だけを使用。父・母父を分けて表示。少数標本の率は参考値です。</div><details class="bias-detail" style="grid-column:1/-1"><summary>血統別の詳細データを見る（'+sortedPedigree.length+'区分）</summary><div style="overflow:auto;grid-column:1/-1"><table class="bet-table"><thead><tr><th>競馬場・条件</th><th>父 / 母父</th><th>馬名</th><th>頭数</th><th>3着以内</th><th>4・5着</th><th>3着以内率</th><th>当日基準比</th><th>標本</th></tr></thead><tbody>'+sortedPedigree.map(r=>{
        const delta=Number(r.top3_rate_percent)-Number(r.baseline_top3_rate_percent),n=Number(r.runners||0);
        return '<tr><td>'+esc(r.venue_name)+' · '+(r.surface==="turf"?"芝":r.surface==="dirt"?"ダート":esc(r.surface))+' '+esc(r.distance_m)+'m</td><td>'+esc(r.pedigree_role)+'</td><td>'+esc(r.pedigree_name)+'</td><td>'+n+'</td><td>'+esc(r.top3)+'</td><td>'+esc(r.fourth_fifth)+'</td><td>'+Number(r.top3_rate_percent).toFixed(1)+'%</td><td>'+(delta>=0?"+":"")+delta.toFixed(1)+"pt"+'</td><td>'+esc(r.sample_races)+'レース'+(n<8?' · 参考値':'')+'</td></tr>';
      }).join("")+'</tbody></table></div></details>';
    }else $("daily-sire-bias").innerHTML='<div class="empty-state">この日の本人確認済み血統データがまだありません。血統未照合の結果は集計に使いません。</div>';
    renderCornerPositionOutcomes(cornerRows);
  }
  async function loadDailyMainPickPerformance(){
    if(!db)return;
    const day=$("race-date").value||jstDate(),venue=$("venue-filter").value;
    let raceQuery=db.from("races").select("race_key,venue_name,race_name,race_no,status").eq("race_date",day);
    if(venue)raceQuery=raceQuery.eq("venue_name",venue);
    const rr=await raceQuery.order("race_no");
    if(rr.error)throw rr.error;
    const allKeys=(rr.data||[]).map(r=>r.race_key);
    if(!allKeys.length){
      $("daily-main-pick-performance").innerHTML='<div class="empty-state">選択日のレース情報がありません。</div>';
      return;
    }
    const resultRes=await db.from("race_horse_results").select("race_key,horse_number,finish_position,finish_status").in("race_key",allKeys);
    if(resultRes.error)throw resultRes.error;
    const results=(resultRes.data||[]).filter(x=>x.finish_status==="finished"&&x.finish_position!=null);
    const keys=[...new Set(results.map(x=>x.race_key))];
    const completedRaces=(rr.data||[]).filter(r=>keys.includes(r.race_key));
    if(!keys.length){
      $("daily-main-pick-performance").innerHTML='<div class="empty-state">選択日の公式確定着順がまだありません。本評価と公式結果がそろったレースから集計します。</div>';
      return;
    }
    const predRes=await db.from("live_top3_evaluations").select("snapshot_id,race_key,horse_number,horse_name,evaluation_stage,evaluation_rank,score,confidence,model_version,feature_snapshot,evaluated_at,cutoff_at").in("race_key",keys).eq("evaluation_stage","final").order("evaluated_at",{ascending:false}).order("evaluation_rank");
    if(predRes.error)throw predRes.error;
    const predictions=predRes.data||[];
    // Official result matching is strictly race_key + horse_number; never join provisional horse IDs or names.
    const actualByRaceNo=new Map(results.filter(x=>x.horse_number!=null).map(x=>[x.race_key+"|"+x.horse_number,x]));
    const byRace=new Map();
    for(const p of predictions){
      const current=byRace.get(p.race_key);
      if(!current||String(p.evaluated_at)>String(current[0].evaluated_at))byRace.set(p.race_key,[p]);
      else if(p.snapshot_id===current[0].snapshot_id)current.push(p);
    }
    const picks=[],heldRaces=[];
    for(const [raceKey,list] of byRace){
      list.sort((a,b)=>Number(a.evaluation_rank)-Number(b.evaluation_rank));
      const pick=list[0],actual=pick.horse_number!=null?actualByRaceNo.get(raceKey+"|"+pick.horse_number):null;
      if(actual){
        if(pick.feature_snapshot?.ranking_evidence_status==="ranked")picks.push({raceKey,pick,actual});
        else heldRaces.push({raceKey,pick,actual});
      }
    }
    const hits=picks.filter(x=>Number(x.actual.finish_position)<=3).length;
    const rate=picks.length?hits/picks.length*100:null;
    const modelVersions=[...new Set(picks.map(x=>x.pick.model_version).filter(Boolean))];
    const cards=[
      ["公式確定着順のあるレース",completedRaces.length+"レース","status値ではなく実際の確定着順から抽出"],
      ["本命馬の3着以内",picks.length?hits+" / "+picks.length+"頭":"—",picks.length?"実際の着順で集計":"有効な照合データなし"],
      ["本命馬の3着以内率",rate===null?"—":rate.toFixed(1)+"%","判定可能な本命だけで集計。少数標本では精度を断定しない"],
      ["本命判定保留",heldRaces.length+"レース","個体履歴・血統の検証済み情報が不足"],
      ["使用モデル",modelVersions.join(" / ")||"未稼働","実験順位スコア。確率ではありません"]
    ];
    $("daily-main-pick-performance").innerHTML=cards.map(x=>'<article class="source-card"><strong>'+esc(x[0])+'</strong><p>'+esc(x[1])+'</p><span class="source-state">'+esc(x[2])+'</span></article>').join("")+
      (picks.length?'<div style="overflow:auto;grid-column:1/-1"><table class="bet-table"><thead><tr><th>レース</th><th>本命馬</th><th>順位スコア</th><th>実際の着順</th><th>判定</th></tr></thead><tbody>'+picks.map(x=>{const r=completedRaces.find(y=>y.race_key===x.raceKey)||{};return '<tr><td>'+esc(r.venue_name)+' '+esc(r.race_no)+'R '+esc(r.race_name||"")+'</td><td>'+esc(x.pick.horse_number)+'. '+esc(x.pick.horse_name||"")+'</td><td>'+Number(x.pick.score).toFixed(1)+'</td><td>'+esc(x.actual.finish_position)+'着</td><td>'+(Number(x.actual.finish_position)<=3?"3着以内":"圏外")+'</td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state">'+(heldRaces.length?heldRaces.length+"レースは個体履歴・血統データ不足のため本命判定を保留しています。":"本評価の確定データがまだありません。")+'</div>');
  }

  async function loadGoldenRouteDay(){
    if(!db)return;
    const keys=races.filter(r=>r.status==="finished").map(r=>r.race_key);
    if(!keys.length){
      $("golden-route-summary").innerHTML='<article class="source-card"><strong>当日確定レース</strong><p>0レース</p><span class="source-state">結果データ待ち</span></article>';
      $("golden-route-cards").innerHTML='<div class="empty-state">当日確定レースがないため、経済コースはまだ判定できません。</div>';
      return;
    }
    const {data,error}=await db.from("golden_route_assessments").select("*").in("race_key",keys).order("available_at",{ascending:false}).limit(40);
    if(error)throw error;
    const rows=data||[];
    $("golden-route-summary").innerHTML=[
      ["確定レース",keys.length+"レース","当日集計対象"],
      ["ルート分析",rows.length+"件","保存済み評価"],
      ["実測ルート",rows.filter(x=>x.evidence_type==="observed").length+"件","映像等で確認済み"],
      ["推定ルート",rows.filter(x=>x.evidence_type!=="observed").length+"件","通過順位等からの推定を含む"]
    ].map(x=>'<article class="source-card"><strong>'+x[0]+'</strong><p>'+x[1]+'</p><span class="source-state">'+x[2]+'</span></article>').join("");
    $("golden-route-cards").innerHTML=rows.length?rows.map(x=>'<article class="source-card"><strong>'+esc(x.route_label)+'</strong><p>'+esc(x.position_pattern||"位置取り未記録")+' · '+esc(x.lane_pattern||"レーン未記録")+'</p><span class="source-state">'+x.sample_races+'レース / '+x.runners+'頭 · '+esc(x.confidence)+' · '+esc(x.evidence_type)+'</span></article>').join(""):'<div class="empty-state">走行ルートの構造化データはまだありません。通過順位だけで実際の内外進路を断定しない設計です。</div>';
  }

  async function syncJraCatalog(){
    const btn=$("sync-jra-btn");btn.disabled=true;btn.textContent="同期中…";
    try{
      let {data:{session}}=await db.auth.getSession();
      if(!session){
        const {data,error}=await db.auth.signInAnonymously();
        if(error)throw new Error("匿名ログインが無効です。Supabase AuthのAnonymous Sign-Insを有効にしてください。 "+error.message);
        session=data.session;
      }
      const {data,error}=await db.functions.invoke("jra-public-catalog-sync",{body:{}});
      if(error)throw error;
      $("sync-status").textContent=`同期結果: ${data.status} · ${data.pages_scanned}ページ / ${data.links_discovered}リンク`;
      await loadSources();
    }catch(e){console.error(e);$("sync-status").textContent="同期失敗: "+e.message;}
    finally{btn.disabled=false;btn.textContent="JRA公式リンクを同期";}
  }

  async function loadBetPerformance(){
    if(!db)return;
    const since=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
    const res=await db.from("daily_bet_performance").select("*").gte("race_date",since).order("race_date",{ascending:false});
    if(res.error)throw res.error;
    const rows=res.data||[];
    const total=rows.reduce((a,r)=>({stake:a.stake+Number(r.stake_yen||0),payout:a.payout+Number(r.payout_yen||0),tickets:a.tickets+Number(r.recommended_tickets||0),settled:a.settled+Number(r.settled_tickets||0),wins:a.wins+Number(r.winning_tickets||0)}),{stake:0,payout:0,tickets:0,settled:0,wins:0});
    const roi=total.stake?((total.payout/total.stake)*100).toFixed(1)+"%":"—";
    $("performance-summary").innerHTML=[
      ["推奨購入額","¥"+total.stake.toLocaleString("ja-JP"),"直近30日"],
      ["払戻金","¥"+total.payout.toLocaleString("ja-JP"),"確定分"],
      ["収支",(total.payout-total.stake>=0?"+":"−")+"¥"+Math.abs(total.payout-total.stake).toLocaleString("ja-JP"),"払戻 − 購入"],
      ["回収率",roi,total.wins+"/"+total.settled+"的中 · "+total.tickets+"券"]
    ].map(x=>'<article class="source-card"><strong>'+x[0]+'</strong><p>'+x[1]+'</p><span class="source-state">'+x[2]+'</span></article>').join("");
    const types=[...new Set(rows.map(r=>r.bet_type))];
    $("performance-by-type").innerHTML=types.length?types.map(t=>{
      const x=rows.filter(r=>r.bet_type===t).reduce((a,r)=>({stake:a.stake+Number(r.stake_yen||0),payout:a.payout+Number(r.payout_yen||0),tickets:a.tickets+Number(r.recommended_tickets||0),wins:a.wins+Number(r.winning_tickets||0)}),{stake:0,payout:0,tickets:0,wins:0});
      const rate=x.stake?(x.payout/x.stake*100).toFixed(1)+"%":"—";
      return '<article class="source-card"><strong>'+esc(BET_LABELS[t]||t)+'</strong><p>回収率 '+rate+'</p><span class="source-state">'+x.tickets+'券 · '+x.wins+'的中 · 収支 '+(x.payout-x.stake>=0?"+":"−")+'¥'+Math.abs(x.payout-x.stake).toLocaleString("ja-JP")+'</span></article>';
    }).join(""):'<div class="empty-state">確定した推奨買い目がまだありません。実績がない段階では回収率を表示しません。</div>';
    $("performance-history").innerHTML=rows.length?'<div style="overflow:auto"><table class="bet-table"><thead><tr><th>日付</th><th>券種</th><th>推奨券数</th><th>購入額</th><th>払戻</th><th>回収率</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.race_date)+'</td><td>'+esc(BET_LABELS[r.bet_type]||r.bet_type)+'</td><td>'+r.recommended_tickets+'</td><td>¥'+Number(r.stake_yen).toLocaleString("ja-JP")+'</td><td>¥'+Number(r.payout_yen).toLocaleString("ja-JP")+'</td><td>'+(r.roi_percent===null?"—":Number(r.roi_percent).toFixed(1)+"%")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state">まだ集計対象の確定データがありません。</div>';
  }

  async function repairPayouts(){
    const btn=$("repair-payouts-btn");btn.disabled=true;btn.textContent="払戻を修復中…";
    try{
      let totalRepaired=0,totalScanned=0,failed=0;
      for(let batch=0;batch<12;batch++){
        const pending=await db.from("source_records").select("id",{count:"exact",head:true}).eq("source_id","jra_public_html").eq("entity_type","jra_race_result").eq("parse_status","parsed");
        if(pending.error)throw pending.error;
        if(!pending.count)break;
        $("backtest-status").textContent="JRA公式払戻を修復中… 残り"+pending.count+"レース";
        const response=await fetch(SUPABASE_URL+"/functions/v1/jra-payout-repair-async",{headers:{apikey:SUPABASE_KEY}});
        const started=await response.json();
        if(response.status!==202)throw new Error(started.error||"払戻修復を開始できませんでした。");
        let run=null;
        for(let poll=0;poll<90;poll++){
          await new Promise(resolve=>setTimeout(resolve,1500));
          const check=await db.from("source_sync_runs").select("status,pages_scanned,links_discovered,error_message").eq("id",started.run_id).maybeSingle();
          if(check.error)throw check.error;
          run=check.data;
          if(run&&run.status!=="running")break;
        }
        if(!run||run.status==="running")throw new Error("修復バッチがタイムアウトしました。実行履歴を確認してください。");
        totalScanned+=Number(run.pages_scanned||0);totalRepaired+=Number(run.links_discovered||0);
        if(run.status==="failed"||run.status==="partial"){
          failed++;
          $("backtest-status").textContent="一部の払戻を解析できません · "+(run.error_message||"詳細は取得履歴を確認してください。");
          if(run.status==="failed")break;
        }else{
          $("backtest-status").textContent="払戻修復中 · "+totalRepaired+" / "+totalScanned+"レース完了";
        }
      }
      const remaining=await db.from("source_records").select("id",{count:"exact",head:true}).eq("source_id","jra_public_html").eq("entity_type","jra_race_result").eq("parse_status","parsed");
      const failedCount=await db.from("source_records").select("id",{count:"exact",head:true}).eq("source_id","jra_public_html").eq("entity_type","jra_race_result").eq("parse_status","payouts_parse_failed");
      $("backtest-status").textContent="払戻修復結果 · 成功 "+totalRepaired+" / 今回確認 "+totalScanned+" · 未解析 "+Number(failedCount.count||0)+" · 未処理 "+Number(remaining.count||0);
      await loadBacktest();
    }catch(e){console.error(e);$("backtest-status").textContent="払戻修復エラー · "+e.message;}
    finally{btn.disabled=false;btn.textContent="過去の払戻データを修復";}
  }
  async function runBacktest(){
    const btn=$("run-backtest-btn");btn.disabled=true;btn.textContent="検証中…";
    try{
      $("backtest-status").textContent="未評価のJRA開催日を1日分、公式CNAMEの時系列基準で評価しています…";
      const response=await fetch(SUPABASE_URL+"/functions/v1/jra-backtest-runner",{
        method:"POST",headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},
        body:JSON.stringify({min_expected_roi:0.15})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"バックテストに失敗しました。");
      const summary=data.summary||{};
      $("backtest-status").textContent=data.status==="data_pending"?
        "JRA公式プロフィール回収中 · 残り "+Number(data.pending_profile_records||0).toLocaleString("ja-JP")+"件 · 回収完了後に過去開催日を再評価":
        data.status==="idle"?
        "最新の公式プロフィール履歴まで評価済み · "+Number(summary.races||0)+"レース · 公式個体照合 "+Number(summary.identity_coverage_pct||0).toFixed(1)+"%":
        "評価完了 · "+esc(data.evaluated_date||"開催日不明")+" · "+Number(summary.races||0)+"レース累計 · 公式個体照合 "+Number(summary.identity_coverage_pct||0).toFixed(1)+"%";
      await loadBacktest();
    }catch(e){console.error(e);$("backtest-status").textContent="バックテストエラー · "+e.message;}
    finally{btn.disabled=false;btn.textContent="未評価の開催日を1日分評価";}
  }
  async function loadBacktest(){
    if(!db)return;
    const {data,error}=await db.rpc("get_jra_backtest_v3_summary_v2");
    if(error)throw error;
    if(!data||!Number(data.races)){
      $("backtest-summary").innerHTML='<div class="empty-state">JRA公式個体照合に基づく時系列評価はまだありません。</div>';
      $("ticket-backtest-summary").innerHTML='<div class="empty-state">過去開催日の公式結果・プロフィール履歴を確認後、評価を実行します。</div>';
      return;
    }
    const pct=v=>v===null||v===undefined||!Number.isFinite(Number(v))?"—":(Number(v)*100).toFixed(1)+"%";
    const num=v=>Number(v||0).toLocaleString("ja-JP");
    const fixed=(v,n=3)=>v===null||v===undefined||!Number.isFinite(Number(v))?"—":Number(v).toFixed(n);
    const model1=pct(data.model_top1_top3_rate),random=pct(data.random_top1_top3_baseline);
    const matchedModel=pct(data.model_top1_top3_rate_full_market),matchedMarket=pct(data.market_top1_top3_rate_full_market);
    const modelBrier=fixed(data.model_top3_brier_full_market),marketBrier=fixed(data.market_top3_brier_full_market);
    const cards=[
      ["検証対象",num(data.races)+"レース",num(data.run_count)+"開催日 · "+esc(data.date_start)+"〜"+esc(data.date_end)],
      ["出走馬",num(data.runners)+"頭","JRA公式結果との照合済み出走レコード"],
      ["JRA公式個体照合",num(data.identity_verified_runners)+"頭 / "+pct(Number(data.identity_coverage_pct)/100),"馬プロフィールCNAMEで同一個体と確認済み"],
      ["本人の過去走あり",num(data.prior_history_covered_runners)+"頭 / "+pct(Number(data.prior_history_coverage_pct)/100),"対象レース日より前の本人履歴が存在"],
      ["モデル1位馬の3着内率",model1+" · ランダム "+random,"全"+num(data.races)+"レース。差 "+(Number(data.model_top1_vs_random_delta)>=0?"+":"")+(Number(data.model_top1_vs_random_delta)*100).toFixed(2)+"ポイント"],
      ["モデル上位3頭の3着内枠率",pct(data.model_top3_slots_hit_rate),"上位3頭に実際の3着以内馬が何頭入ったか"],
      ["市場1番人気の3着内率",matchedMarket,"最終オッズが全馬分そろった "+num(data.full_market_races)+"レースのみ"],
      ["市場比較対象のモデル1位",matchedModel,"市場1番人気 "+matchedMarket],
      ["3着内確率Brier（同一市場比較）",modelBrier+" / 市場 "+marketBrier,"小さいほど実際の3着内結果との誤差が小さい"],
      ["確率合計チェック",fixed(data.average_top3_probability_sum,6),"各レースで全馬の3着内確率合計が3になることを確認"],
      ["評価状態","不採用・診断専用","校正済み確率ではありません。買い目・投資判断には使用しません"]
    ];
    $("backtest-summary").innerHTML=cards.map(x=>
      '<article class="source-card"><strong>'+esc(x[0])+'</strong><p>'+esc(x[1])+'</p><span class="source-state">'+esc(x[2])+'</span></article>'
    ).join("");
    const daily=Array.isArray(data.daily_results)?data.daily_results:[];
    const dailyTable=daily.length?
      '<details class="bias-detail" style="grid-column:1/-1"><summary>開催日ごとの実績を見る（'+daily.length+'開催日）</summary><div style="overflow:auto"><table class="bet-table"><thead><tr><th>開催日</th><th>レース</th><th>頭数</th><th>公式個体照合</th><th>本人履歴あり</th><th>モデル1位3着内</th><th>上位3頭枠率</th><th>ランダム基準</th><th>市場比較</th></tr></thead><tbody>'+
      daily.map(d=>'<tr><td>'+esc(d.date)+'</td><td>'+num(d.races)+'</td><td>'+num(d.runners)+'</td><td>'+pct(Number(d.identity_coverage_pct)/100)+' ('+num(d.identity_verified_runners)+')</td><td>'+pct(Number(d.prior_history_coverage_pct)/100)+' ('+num(d.prior_history_runners)+')</td><td>'+pct(d.model_top1_top3_rate)+'</td><td>'+pct(d.model_top3_slots_hit_rate)+'</td><td>'+pct(d.random_top1_top3_baseline)+'</td><td>'+(Number(d.market_full_odds_races)>0?"市場比較 "+num(d.market_full_odds_races)+"R":"オッズ不足")+'</td></tr>').join("")+
      '</tbody></table></div></details>':'';
    $("ticket-backtest-summary").innerHTML=
      '<div class="subtle">JRA公式開催日キューと競馬場ごとの全レース数が一致した開催日だけを評価対象にしています。未完了の開催日は除外。父・母父・本人履歴はJRA公式個体照合済みデータだけを使用し、対象レース当日以降の結果を学習に混ぜていません。</div>'+
      '<div class="source-card"><strong>現状の結論</strong><p>完全開催日の12日・336レースでは、モデル1位馬の3着内率は24.1%でランダム基準22.9%を1.2ポイント上回りました。ただし、対象馬のうち本人の過去走を使えたのは3.9%です。最終オッズ比較が可能な36レースでは、市場1番人気を大きく下回りました。</p><span class="source-state">現行ロジックは不採用。評価結果を見て後付けで重みを調整せず、本人履歴・血統履歴の回収を進めて独立期間で再検証します。</span></div>'+dailyTable+
      '<p class="notice">オッズはJRA最終オッズであり、発走前時刻を確認できたオッズではありません。Brier値や3着内確率の合計整合性が正しくても、確率校正済み・期待値プラスを意味しません。現段階では買い目を生成しません。</p>';
  }
  async function refresh(){
    try{await loadRaceList();await loadDbTotals();await loadSources();await loadDailyBias();$("last-updated").textContent="画面更新 "+new Date().toLocaleTimeString("ja-JP");setStatus("DB接続正常",true);}
    catch(e){console.error("KEIBA EDGE refresh failed:",e);setStatus("データ取得エラー");$("race-list").innerHTML='<div class="empty-state">レース一覧を取得できませんでした。<br>'+esc(e?.message||String(e))+'</div>';}
  }
  window.addEventListener("DOMContentLoaded",async()=>{
    $("venue-filter").addEventListener("change",()=>{renderRaces();loadDailyBias().catch(e=>console.error(e));});
    $("status-filter").addEventListener("change",renderRaces);
    $("race-date").addEventListener("change",refresh);
    $("daily-bias-venue-filter").addEventListener("change",()=>loadDailyBias().catch(e=>console.error(e)));
    $("daily-bias-sort").addEventListener("change",()=>loadDailyBias().catch(e=>console.error(e)));
    $("refresh-btn").addEventListener("click",refresh);
    $("sync-jra-btn").addEventListener("click",syncJraCatalog);
    if(!window.supabase){setStatus("Supabase SDK読込失敗");return;}
    db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
    const today=jstDate();
    const nextRace=await db.from("races").select("race_date").gte("race_date",today).in("status",["scheduled","open","closed"]).order("race_date",{ascending:true}).limit(1).maybeSingle();
    if(nextRace.error)throw nextRace.error;
    const latest=nextRace.data?.race_date?null:await db.from("races").select("race_date").order("race_date",{ascending:false}).limit(1).maybeSingle();
    if(latest?.error)throw latest.error;
    await loadAvailableRaceDates(nextRace.data?.race_date||latest?.data?.race_date||null);
    $("import-jra-btn").addEventListener("click",importJraResults);

    await refresh();
    // UI refresh only; upstream collection cadence is controlled by each provider's license and delivery schedule.
    setInterval(()=>refresh(),60000);
  });
  window.KeibaAnalytics={calcEv,betLabels:BET_LABELS};
})();