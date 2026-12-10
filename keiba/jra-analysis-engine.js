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
  function mount({race, entries, history, error}) {
    const root=document.getElementById("race-detail");
    if(!root)return;
    const old=root.querySelector("#jra-evidence-panel"); if(old)old.remove();
    const verifiedEntries=(entries||[]).filter(e=>e.horse_id && e.horse_id_identity_verified);
    const byHorse=new Map();
    for(const h of history||[]){
      if(!byHorse.has(h.horse_id))byHorse.set(h.horse_id,[]);
      byHorse.get(h.horse_id).push(h);
    }
    const capped=(history||[]).length>=5000;
    const rows=(entries||[]).map(e=>{
      const own=byHorse.get(e.horse_id)||[];
      const s=summarize(own,race); s.historyTruncated=capped;
      const p=e.pedigree_verified && e.sire_name && e.damsire_name;
      return {e,s,p};
    });
    const fmtPct=v=>v==null?"—":(v*100).toFixed(1)+"%";
    const card=(label,value,note)=>'<article class="source-card"><strong>'+esc(label)+'</strong><p>'+esc(value)+'</p><span class="source-state">'+esc(note)+'</span></article>';
    const panel=document.createElement("section");
    panel.id="jra-evidence-panel"; panel.className="jra-evidence-panel";
    panel.innerHTML=
      '<div class="section-title">中央競馬・総合分析根拠（JRA公式照合履歴）</div>'+
      '<p class="subtle">船橋分析で定めた評価思想をJRA向けに適用。本人の過去走・同条件適性を発走日以前の確認済み履歴だけで集計します。ここに表示する率は観測値であり、今回の3着以内確率ではありません。</p>'+
      '<div class="source-grid">'+
      card("出走馬",String((entries||[]).length)+"頭","出馬表に登録された頭数")+
      card("JRA個体照合済み",String(verifiedEntries.length)+"頭","公式プロフィールと同一個体を確認")+
      card("取得した過去走",String((history||[]).length)+"件","対象レース日より前の記録のみ")+
      card("3着内確率モデル","未採用","校正・時系列検証で市場基準を上回るまで数値化しない")+
      '</div>'+
      (error?'<div class="notice">過去走の取得に失敗しました：'+esc(error)+'。順位付けは行いません。</div>':'')+
      '<div style="overflow:auto"><table class="bet-table"><thead><tr><th>馬</th><th>過去走</th><th>直近3走の能力位置<br>(頭数補正)</th><th>730日半減期<br>加重評価</th><th>同芝/ダート</th><th>同競馬場・芝ダート</th><th>同場・±200m</th><th>最終出走</th><th>血統確認</th></tr></thead><tbody>'+
      rows.map(({e,s,p})=>'<tr><td>'+esc(e.horse_number??"—")+'. '+esc(e.horse_name||"")+'</td><td>'+s.starts+'走'+(s.historyTruncated?'（取得上限）':'')+'</td><td>'+fmtPct(s.recent3Performance)+'</td><td>'+fmtPct(s.weightedPerformance)+'</td><td>'+s.sameSurfaceStarts+'走 · '+fmtPct(s.sameSurfaceTop3)+'</td><td>'+s.sameVenueSurfaceStarts+'走 · '+fmtPct(s.sameVenueSurfaceTop3)+'</td><td>'+s.nearCourseStarts+'走 · '+fmtPct(s.nearCourseTop3)+'</td><td>'+esc(s.latestStart||"履歴未取得")+'</td><td>'+(p?'父・母父JRA照合済み':'未照合')+'</td></tr>').join("")+
      '</tbody></table></div>'+
      '<p class="subtle">頭数補正評価＝(出走頭数−着順＋1)÷出走頭数。730日半減期の指数減衰平均。条件別3着内率は標本数とともに表示し、少数標本を適性確定に使いません。相手関係・時計補正・ラップ・馬場・調教・展開は個別の根拠として別途照合が必要です。</p>';
    root.insertBefore(panel,root.firstChild);
  }
  globalThis.JRAAnalysisEngine={mount,summarize};
})();
