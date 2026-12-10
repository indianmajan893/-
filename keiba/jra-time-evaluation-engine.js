/* Descriptive JRA same-condition clock ranks. No probabilities or predictive claims. */
(() => {
  "use strict";
  const MIN_RACES = 5;
  const MIN_RUNNERS = 50;
  const GRADE_BANDS = [
    {min:97.5, grade:"S"},
    {min:95, grade:"A+"},
    {min:90, grade:"A"},
    {min:80, grade:"A-"},
    {min:65, grade:"B+"},
    {min:40, grade:"B"},
    {min:20, grade:"B-"},
    {min:0, grade:"C"}
  ];
  const number = value => {
    if(value===null||value===undefined||value==="")return null;
    const n=Number(value);
    return Number.isFinite(n)?n:null;
  };
  const median = values => {
    const xs=values.map(number).filter(x=>x!==null).sort((a,b)=>a-b);
    if(!xs.length)return null;
    const mid=Math.floor(xs.length/2);
    return xs.length%2?xs[mid]:(xs[mid-1]+xs[mid])/2;
  };
  const grade = (percentile, peerRaces, peerRunners) => {
    const p=number(percentile),r=number(peerRaces),n=number(peerRunners);
    if(p===null)return null;
    if(r===null||n===null||r<MIN_RACES||n<MIN_RUNNERS)return null;
    return GRADE_BANDS.find(x=>p>=x.min)?.grade??"C";
  };
  const pad2 = value => String(value).padStart(2,"0");
  function formatClock(milliseconds){
    const ms=number(milliseconds);
    if(ms===null||ms<=0)return "—";
    const seconds=ms/1000;
    const minutes=Math.floor(seconds/60);
    const remain=seconds-minutes*60;
    return minutes>0?minutes+":"+remain.toFixed(1).padStart(4,"0"):remain.toFixed(1)+"秒";
  }
  function exactSameCondition(row,target){
    return row.venue_name===target.venue_name &&
      row.surface===target.surface &&
      number(row.distance_m)===number(target.distance_m) &&
      row.going===target.going &&
      (row.course_variant??null)===(target.course_variant??null);
  }
  function summarize(rows,target){
    const recent=(rows||[])
      .filter(row=>row&&row.finish_time_ms!=null&&String(row.race_date)<String(target.race_date))
      .sort((a,b)=>String(b.race_date).localeCompare(String(a.race_date))||
        Number(a.recent_start_no??999)-Number(b.recent_start_no??999))
      .slice(0,5)
      .map(row=>({
        ...row,
        timeGrade:grade(row.time_percentile,row.time_peer_races,row.time_peer_runners),
        final3fGrade:grade(row.final_3f_percentile,row.final_3f_peer_races,row.final_3f_peer_runners),
        timeText:formatClock(row.finish_time_ms),
        final3fText:formatClock(row.final_3f_ms)
      }));
    const qualified=recent.filter(row=>row.timeGrade);
    const medianPercentile=median(qualified.map(row=>row.time_percentile));
    const medianGrade=qualified.length>=3?grade(
      medianPercentile,
      Math.min(...qualified.map(row=>number(row.time_peer_races)||0)),
      Math.min(...qualified.map(row=>number(row.time_peer_runners)||0))
    ):null;
    const bestRelative=[...qualified].sort((a,b)=>number(b.time_percentile)-number(a.time_percentile))[0]||null;
    const sameCondition=recent.filter(row=>exactSameCondition(row,target));
    const bestSameCondition=[...sameCondition].sort((a,b)=>number(a.finish_time_ms)-number(b.finish_time_ms))[0]||null;
    const ratedOpposition=recent.filter(row=>row.opposition_status==="sufficient"&&number(row.opposition_time_median_percentile)!==null);
    return {
      rows:recent,
      qualifiedStarts:qualified.length,
      medianPercentile,
      medianGrade,
      bestRelative,
      bestSameCondition,
      sameConditionStarts:sameCondition.length,
      oppositionAvailable:ratedOpposition.length,
      minRaces:MIN_RACES,
      minRunners:MIN_RUNNERS
    };
  }
  globalThis.JRATimeEvaluation={grade,formatClock,exactSameCondition,summarize,MIN_RACES,MIN_RUNNERS};
})();
