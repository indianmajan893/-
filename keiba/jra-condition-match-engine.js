/* Evidence-based condition matching for JRA daily-bias analysis. No race predictions. */
(() => {
  "use strict";
  const MIN_RACES = 3;
  const MIN_RUNNERS = 15;
  const MAX_HISTORY = 5;
  const rankFor = count => ({4:"★",3:"◎",2:"〇",1:"▲"})[count] || null;
  const isVerified = value => value === true || value === "true";
  const eligible = signal =>
    signal && Number(signal.sampleRaces) >= MIN_RACES &&
    Number(signal.runners) >= MIN_RUNNERS &&
    Number.isFinite(Number(signal.delta)) && Number(signal.delta) > 0 &&
    Number.isFinite(Number(signal.top3Rate)) && Number.isFinite(Number(signal.baselineRate));
  const gateBand = value => {
    const n=Number(value);
    if(!Number.isFinite(n)) return null;
    return n<=3 ? "内" : n<=6 ? "中" : "外";
  };
  const median = values => {
    if(!values.length)return null;
    const xs=[...values].sort((a,b)=>a-b),m=Math.floor(xs.length/2);
    return xs.length%2 ? xs[m] : (xs[m-1]+xs[m])/2;
  };
  function positionEvidence(horse, signal, historyRows) {
    const cornerNo=Number(signal.cornerNo);
    if(!Number.isInteger(cornerNo)||cornerNo<1)return {band:null,count:0};
    const rows=(historyRows||[])
      .filter(h=>h.venue_name===signal.venue_name && h.surface===signal.surface &&
        Math.abs(Number(h.distance_m)-Number(signal.distance_m))<=200 &&
        Array.isArray(h.corner_positions?.positions) &&
        h.corner_positions.positions.length>=cornerNo &&
        Number(h.field_size)>1 && Number(h.corner_positions.positions[cornerNo-1])>0)
      .sort((a,b)=>String(b.race_date).localeCompare(String(a.race_date)))
      .slice(0,MAX_HISTORY);
    const percentiles=rows.map(h=>(Number(h.corner_positions.positions[cornerNo-1])-1)/(Number(h.field_size)-1));
    if(percentiles.length<2)return {band:null,count:percentiles.length};
    const value=median(percentiles);
    return {band:value<=0.4?"front":value>=0.6?"rear":null,count:percentiles.length};
  }
  function styleEvidence(historyRows, signal) {
    const rows=(historyRows||[])
      .filter(h=>h.surface===signal.surface &&
        Math.abs(Number(h.distance_m)-Number(signal.distance_m))<=400 &&
        typeof h.running_style==="string" && h.running_style.trim())
      .sort((a,b)=>String(b.race_date).localeCompare(String(a.race_date)))
      .slice(0,MAX_HISTORY);
    if(rows.length<2)return {style:null,count:rows.length};
    const counts=new Map();
    for(const row of rows)counts.set(row.running_style,(counts.get(row.running_style)||0)+1);
    const ordered=[...counts.entries()].sort((a,b)=>b[1]-a[1]);
    if(ordered.length>1&&ordered[0][1]===ordered[1][1])return {style:null,count:rows.length};
    return {style:ordered[0][0],count:rows.length};
  }
  function rank(entries, raceByKey, signalsByRace, historiesByHorse) {
    const output=[];
    for(const entry of entries||[]){
      const race=raceByKey.get(entry.race_key);
      if(!race || entry.status==="withdrawn" || entry.entry_stage==="withdrawn")continue;
      const signals=(signalsByRace.get(race.race_key)||[]).filter(eligible);
      const groups=new Map();
      const add=(criterion,signal)=>{
        if(!groups.has(criterion))groups.set(criterion,[]);
        groups.get(criterion).push(signal);
      };
      for(const signal of signals){
        if(signal.matchType==="sire" && isVerified(entry.pedigree_verified) &&
          entry.sire_name && String(entry.sire_name)===String(signal.matchValue)) add("血統",signal);
        if(signal.matchType==="damsire" && isVerified(entry.pedigree_verified) &&
          entry.damsire_name && String(entry.damsire_name)===String(signal.matchValue)) add("血統",signal);
        if(signal.matchType==="style"){
          const evidence=styleEvidence(historiesByHorse.get(entry.horse_id)||[],signal);
          if(evidence.style===String(signal.matchValue))add("脚質",{...signal,styleEvidenceCount:evidence.count});
        }
        if(signal.matchType==="gate" && entry.gate_number!=null &&
          gateBand(entry.gate_number)===String(signal.matchValue)) add("枠",signal);
        if(signal.matchType==="position"){
          const evidence=positionEvidence(entry,signal,historiesByHorse.get(entry.horse_id)||[]);
          const expected=String(signal.matchValue).includes("前方")?"front":
            String(signal.matchValue).includes("後方")?"rear":null;
          if(expected && evidence.band===expected){
            add("位置取り",{...signal,positionEvidenceCount:evidence.count});
          }
        }
      }
      const details=[...groups.entries()].flatMap(([criterion,items])=>{
        const best=[...items].sort((a,b)=>Number(b.delta)-Number(a.delta))[0];
        return items.map(item=>({...item,criterion,positionEvidenceCount:item.positionEvidenceCount||0}))
          .sort((a,b)=>Number(b.delta)-Number(a.delta)).slice(0,1);
      });
      const count=details.length;
      if(!count)continue;
      const positionEvidenceCount=details.filter(x=>x.criterion==="位置取り")
        .reduce((n,x)=>Math.max(n,x.positionEvidenceCount||0),0);
      output.push({entry,race,count,rank:rankFor(count),details,positionEvidenceCount});
    }
    return output.sort((a,b)=>b.count-a.count ||
      b.details.reduce((n,x)=>n+Number(x.delta||0),0)-a.details.reduce((n,x)=>n+Number(x.delta||0),0) ||
      Number(a.entry.horse_number||999)-Number(b.entry.horse_number||999));
  }
  globalThis.JRAConditionMatchEngine={rank,eligible,positionEvidence,styleEvidence};
})();
