/* JRA Central Racing evidence engine. Descriptive features only; never invent calibrated probabilities. */
(() => {
  "use strict";
  const DAY = 86400000;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const valid = x => x && x.finish_status === "finished" && Number.isFinite(Number(x.finish_position)) && Number(x.field_size) > 0;
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  const rate = (rows, fn) => rows.length ? rows.filter(fn).length/rows.length : null;
  function summarize(rows, target) {
    const clean = rows.filter(valid).filter(r=>String(r.race_date)<String(target.race_date)).sort((a,b)=>String(b.race_date).localeCompare(String(a.race_date)));
    const recent = clean.slice(0,3);
    const weighted = clean.map(r => {
      const ageDays = Math.max(0,(Date.parse(target.race_date+"T00:00:00Z")-Date.parse(r.race_date+"T00:00:00Z"))/DAY);
      const w = Math.exp(-Math.LN2*ageDays/730);
      return {w, performance:(Number(r.field_size)-Number(r.finish_position)+1)/Number(r.field_size)};
    });
    const sw=weighted.reduce((s,x)=>s+x.w,0);
    const decay=sw?weighted.reduce((s,x)=>s+x.performance*x.w,0)/sw:null;
    const sameSurface=clean.filter(r=>r.surface===target.surface);
    const sameVenue=clean.filter(r=>r.venue_name===target.venue_name && r.surface===target.surface);
    const nearCourse=sameVenue.filter(r=>Math.abs(Number(r.distance_m)-Number(target.distance_m))<=200);
    return {
      starts:clean.length, top3:rate(clean,r=>Number(r.finish_position)<=3),
      weightedPerformance:decay, recent3Performance:mean(recent.map(r=>(Number(r.field_size)-Number(r.finish_position)+1)/Number(r.field_size))),
      sameSurfaceStarts:sameSurface.length, sameSurfaceTop3:rate(sameSurface,r=>Number(r.finish_position)<=3),
      sameVenueSurfaceStarts:sameVenue.length, sameVenueSurfaceTop3:rate(sameVenue,r=>Number(r.finish_position)<=3),
      nearCourseStarts:nearCourse.length, nearCourseTop3:rate(nearCourse,r=>Number(r.finish_position)<=3),
      latestStart:clean[0]?.race_date ?? null,
      historyTruncated:rows.length>=5000
    };
  }
  function mount({race, entries, history, error, timeEvidence=[], timeEvidenceError=null, onLoadAllHistory, onRequestFullHistory}) {
    const root=document.getElementById("race-detail");
    if(!root)return;
    const old=root.querySelector("#jra-evidence-panel"); if(old)old.remove();
    const verifiedEntries=(entries||[]).filter(e=>e.horse_id && e.horse_id_identity_verified);
    const byHorse=new Map();
    for(const h of history||[]){
      if(!byHorse.has(h.horse_id))byHorse.set(h.horse_id,[]);
      byHorse.get(h.horse_id).push(h);
    }
    const timeByHorse=new Map();
    for(const item of timeEvidence||[]){
      if(!timeByHorse.has(item.horse_id))timeByHorse.set(item.horse_id,[]);
      timeByHorse.get(item.horse_id).push(item);
    }
    const capped=(history||[]).length>=5000;
    const rows=(entries||[]).map(e=>{
      const own=byHorse.get(e.horse_id)||[];
      const s=summarize(own,race); s.historyTruncated=capped;
      const p=e.pedigree_verified && e.sire_name && e.damsire_name;
      const clock=globalThis.JRATimeEvaluation
        ?globalThis.JRATimeEvaluation.summarize(timeByHorse.get(e.horse_id)||[],race)
        :null;
      return {e,s,p,clock};
    });
    const fmtPct=v=>v==null?"—":(v*100).toFixed(1)+"%";
    const fmtClock=v=>globalThis.JRATimeEvaluation?globalThis.JRATimeEvaluation.formatClock(v):"—";
    const gradeTag=value=>value?'<span class="clock-grade">'+esc(value)+'</span>':'<span class="clock-unrated">判定保留</span>';
    const timeDetail=clock=>{
      if(!clock)return '<span class="clock-unrated">時計評価データなし</span>';
      const rowsHtml=clock.rows.map(r=>{
        const surface=r.surface==="turf"?"芝":r.surface==="dirt"?"ダート":r.surface||"—";
        const variant=r.course_variant||"コース区分未収録";
        const classLabel=r.official_class_label&&r.official_class_label!=="条件区分未判定"?r.official_class_label:"クラス区分未判定";
        const opposition=r.opposition_status==="sufficient"
          ?'<div class="clock-opposition">相手の事前時計水準中央値 P'+Number(r.opposition_time_median_percentile).toFixed(1)+' · 判定可能 '+esc(r.opposition_rated_opponents)+' / '+esc(r.opposition_field_size?Number(r.opposition_field_size)-1:"—")+'頭 ('+esc(r.opposition_coverage_pct)+'%)</div>'
          :'<div class="clock-opposition muted">メンバーレベル保留 · 個体照合 '+esc(r.opposition_verified_opponents??0)+'頭 / 判定可能 '+esc(r.opposition_rated_opponents??0)+'頭 ('+esc(r.opposition_coverage_pct??"—")+'%)</div>';
        return '<tr><td>'+esc(r.race_date)+'<br><span class="subtle">'+esc(classLabel)+'</span></td>'+
          '<td>'+esc(r.venue_name)+'<br>'+surface+' '+esc(r.distance_m)+'m · '+esc(r.going||"馬場不明")+'<br><span class="subtle">'+esc(variant)+'</span></td>'+
          '<td>'+esc(r.finish_position??"—")+'着 · '+esc(fmtClock(r.finish_time_ms))+'</td>'+
          '<td>'+gradeTag(r.timeGrade)+'<br><span class="subtle">P'+(r.time_percentile==null?"—":Number(r.time_percentile).toFixed(1))+' · '+esc(r.time_peer_races??0)+'R / '+esc(r.time_peer_runners??0)+'頭</span></td>'+
          '<td>'+gradeTag(r.final3fGrade)+'<br><span class="subtle">P'+(r.final_3f_percentile==null?"—":Number(r.final_3f_percentile).toFixed(1))+'</span></td>'+
          '<td>'+opposition+'</td></tr>';
      }).join("");
      const summary=clock.medianGrade
        ?gradeTag(clock.medianGrade)+'<span class="clock-summary-detail">直近'+clock.qualifiedStarts+'走の時計P中央値 '+Number(clock.medianPercentile).toFixed(1)+'</span>'
        :'<span class="clock-unrated">総合ランク保留</span><span class="clock-summary-detail">有効な時計比較 '+clock.qualifiedStarts+'/5走（総合ランクには3走以上必要）</span>';
      const best=clock.bestRelative
        ?'<span class="clock-summary-detail">最も高い時計水準 '+gradeTag(clock.bestRelative.timeGrade)+' · '+esc(clock.bestRelative.race_date)+' '+esc(fmtClock(clock.bestRelative.finish_time_ms))+'</span>'
        :"";
      const same=clock.bestSameCondition
        ?'<span class="clock-summary-detail">今回と同条件 '+clock.sameConditionStarts+'走 · 最速 '+esc(fmtClock(clock.bestSameCondition.finish_time_ms))+' '+gradeTag(clock.bestSameCondition.timeGrade)+'</span>'
        :'<span class="clock-summary-detail">今回と完全一致する過去走なし（場・芝ダ・距離・馬場・コース区分で照合）</span>';
      return summary+best+same+'<details class="clock-history-details"><summary>過去5走の時計・相手根拠を見る（'+clock.rows.length+'走）</summary><div class="clock-history-scroll"><table class="clock-evidence-table"><thead><tr><th>日付・条件区分</th><th>競馬場・条件</th><th>着順・走破時計</th><th>同条件時計ランク</th><th>上がり3F</th><th>過去メンバーレベル</th></tr></thead><tbody>'+rowsHtml+'</tbody></table></div></details>';
    };
    const card=(label,value,note)=>'<article class="source-card"><strong>'+esc(label)+'</strong><p>'+esc(value)+'</p><span class="source-state">'+esc(note)+'</span></article>';
    const panel=document.createElement("section");
    panel.id="jra-evidence-panel"; panel.className="jra-evidence-panel";
    panel.innerHTML=
      '<div class="section-title">馬柱・過去5走の実測データ（JRA公式照合履歴）</div>'+
      '<p class="subtle">本人の直近5走に加え、JRA公式走破時計を同じ競馬場・芝ダート・距離・馬場・コース区分の過去分布と比較します。時計ランクは比較対象5レース・50頭以上の場合のみ表示。これは時計水準であり、クラス補正済み能力や3着内確率ではありません。相手関係は各過去レースの発走前までに確認できた対戦馬の時計だけで計算し、照合頭数が不足すると判定保留です。</p>'+
      '<div class="source-grid">'+
      card("出走馬",String((entries||[]).length)+"頭","出馬表に登録された頭数")+
      card("JRA個体照合済み",String(verifiedEntries.length)+"頭","公式プロフィールと同一個体を確認")+
      card("取得した過去走",String((history||[]).length)+"件","対象レース日より前の記録のみ")+
      card("時計比較基準","同場・同馬場・同距離","5レース・50頭以上でS〜Cを表示")+
      '</div>'+
      (error?'<div class="notice">過去走の取得に失敗しました：'+esc(error)+'。順位付けは行いません。</div>':'')+
      (timeEvidenceError?'<div class="notice">同条件時計・過去メンバーレベルの照合に失敗しました：'+esc(timeEvidenceError)+'。時計ランクは表示しません。</div>':'')+
      '<div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>過去5走</th><th>時計ランク・相手関係</th><th>直近3走の能力位置<br>(頭数補正)</th><th>730日半減期<br>加重評価</th><th>同芝/ダート</th><th>同競馬場・芝ダート</th><th>同場・±200m</th><th>最終出走</th><th>血統確認</th><th>全走履歴</th></tr></thead><tbody>'+
      rows.map(({e,s,p,clock})=>'<tr><td>'+esc(e.horse_number??"—")+'. '+esc(e.horse_name||"")+'</td><td>'+s.starts+'走'+(s.historyTruncated?'（取得上限）':'')+'</td><td>'+timeDetail(clock)+'</td><td>'+fmtPct(s.recent3Performance)+'</td><td>'+fmtPct(s.weightedPerformance)+'</td><td>'+s.sameSurfaceStarts+'走 · '+fmtPct(s.sameSurfaceTop3)+'</td><td>'+s.sameVenueSurfaceStarts+'走 · '+fmtPct(s.sameVenueSurfaceTop3)+'</td><td>'+s.nearCourseStarts+'走 · '+fmtPct(s.nearCourseTop3)+'</td><td>'+esc(s.latestStart||"履歴未取得")+'</td><td>'+(p?'父・母父JRA照合済み':'未照合')+'</td><td>'+(e.horse_id&&e.horse_id_identity_verified?'<button type="button" class="ghost-btn" data-load-full-history data-horse-id="'+esc(e.horse_id)+'">DB内全走を表示</button><details class="full-history-details"><summary>取得履歴を表示</summary><div class="full-history-output"></div></details>':'公式個体照合待ち')+'</td></tr>').join("")+
      '</tbody></table></div>'+
      '<p class="subtle">頭数補正評価＝(出走頭数−着順＋1)÷出走頭数。730日半減期の指数減衰平均。時計P＝同一条件のJRA公式時計分布のうち、当該走より遅い時計の割合＋同時計の半分。時計ランクは比較対象5レース・50頭以上のときだけ付与し、直近5走の総合ランクは判定可能な走りが3走以上必要です。走破時計・上がり3Fはペースや展開、クラスを単独では補正していません。</p>';
    root.insertBefore(panel,root.firstChild);
    if(typeof onLoadAllHistory==="function"){
      panel.querySelectorAll("[data-load-full-history]").forEach(button=>{
        button.addEventListener("click",async()=>{
          const row=button.closest("tr");
          const output=row?.querySelector(".full-history-output"),details=row?.querySelector(".full-history-details");
          button.disabled=true;button.textContent="取得中…";
          try{
            const horseId=button.dataset.horseId;
            const result=await onLoadAllHistory(horseId);
            const records=result.rows||[];
            const status=result.complete?"JRA公式プロフィール上の全走履歴を確認済み":
              "DB内の取得済み履歴。JRA公式プロフィールの全走完了は未確認";
            const rowsHtml=records.map(h=>{
              const surface=h.surface==="turf"?"芝":h.surface==="dirt"?"ダート":h.surface==="jump"?"障害":h.surface||"—";
              const time=h.finish_time_ms?((Number(h.finish_time_ms)/1000).toFixed(1)+"秒"):"—";
              return '<tr><td>'+esc(h.race_date)+'</td><td>'+esc(h.venue_name)+'</td><td>'+surface+' '+esc(h.distance_m||"—")+'m</td><td>'+esc(h.going||"—")+'</td><td>'+esc(h.finish_position??"—")+'着</td><td>'+time+'</td><td>'+(h.final_3f_ms?(Number(h.final_3f_ms)/1000).toFixed(1)+"秒":"—")+'</td></tr>';
            }).join("");
            output.innerHTML='<p class="source-state">'+esc(status)+' · '+records.length+'走'+(result.expectedStarts!=null?' / 公式出走回数 '+esc(result.expectedStarts)+'回':'')+'</p>'+(records.length?'<div style="overflow:auto"><table class="bet-table"><thead><tr><th>日付</th><th>競馬場</th><th>条件</th><th>馬場</th><th>着順</th><th>時計</th><th>上がり3F</th></tr></thead><tbody>'+rowsHtml+'</tbody></table></div>':'<p class="subtle">取得済み履歴はありません。</p>')+(!result.complete&&typeof onRequestFullHistory==="function"?'<button type="button" class="ghost-btn" data-request-full-history>JRA公式から不足分を追加取得</button>':'');
            details.open=true;button.textContent="再取得";
            const requestButton=output.querySelector("[data-request-full-history]");
            if(requestButton)requestButton.addEventListener("click",async()=>{
              requestButton.disabled=true;requestButton.textContent="依頼中…";
              try{
                const response=await onRequestFullHistory(horseId);
                const message=response.status==="already_complete"?"JRA公式全走履歴は取得済みです。":
                  response.status==="already_queued"?"すでに全走履歴の取得待ちです。":
                  "JRA公式全走履歴の追加取得を依頼しました。通常の低頻度取込キューで処理します。";
                requestButton.textContent="取得依頼済み";
                requestButton.insertAdjacentHTML("afterend",'<p class="source-state">'+esc(message)+'</p>');
              }catch(e){
                requestButton.disabled=false;requestButton.textContent="再試行";
                requestButton.insertAdjacentHTML("afterend",'<p class="notice">'+esc(e?.message||String(e))+'</p>');
              }
            });

          }catch(e){output.innerHTML='<p class="notice">全走履歴の取得に失敗しました：'+esc(e?.message||String(e))+'</p>';details.open=true;button.textContent="再試行";}
          finally{button.disabled=false;}
        });
      });
    }
  }
  globalThis.JRAAnalysisEngine={mount,summarize};
})();
