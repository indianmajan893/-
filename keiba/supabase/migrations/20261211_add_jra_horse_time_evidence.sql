-- Exact-condition JRA official time percentiles and pre-race opposition evidence.
-- Uses only identity-verified prior horse history and official JRA result clocks.
drop function if exists public.jra_horse_time_evidence(text[],timestamptz);
CREATE OR REPLACE FUNCTION public.jra_horse_time_evidence(p_horse_ids text[], p_before_at timestamp with time zone)
 RETURNS TABLE(horse_id text, race_key text, race_date date, race_name text, official_class_label text, venue_name text, surface text, distance_m integer, going text, course_variant text, field_size integer, finish_position integer, finish_time_ms integer, final_3f_ms integer, carried_weight numeric, jockey_name text, source_url text, recent_start_no integer, time_peer_runners bigint, time_peer_races bigint, time_percentile numeric, reference_median_time_ms numeric, reference_p10_time_ms numeric, reference_p90_time_ms numeric, final_3f_peer_runners bigint, final_3f_peer_races bigint, final_3f_percentile numeric, reference_median_final_3f_ms numeric, opposition_field_size integer, opposition_verified_opponents bigint, opposition_rated_opponents bigint, opposition_coverage_pct numeric, opposition_time_median_percentile numeric, opposition_time_average_percentile numeric, opposition_status text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with peer_records as (
    select rh.race_key,r.start_at,r.venue_name,r.surface,r.distance_m,r.going,r.course_variant,
           rh.finish_time_ms,rh.final_3f_ms
    from public.race_horse_results rh
    join public.races r on r.race_key=rh.race_key
    where rh.source_id='jra_public_html'
      and rh.finish_status='finished'
      and rh.finish_time_ms is not null and rh.finish_time_ms>0
      and r.start_at is not null
      and p_before_at is not null
      and r.start_at<p_before_at
  ),
  history_base as (
    select h.horse_id,h.race_key,h.race_date,h.race_name,h.venue_name,h.surface,h.distance_m,
           h.going,r.course_variant,r.start_at as subject_race_start_at,
           h.field_size,h.finish_position,h.finish_time_ms,h.final_3f_ms,
           h.carried_weight::numeric as carried_weight,h.jockey_name,h.source_url,
           case
             when h.race_name ~* '(GⅠ|ＧⅠ|GI|G1|JpnI)' then 'GⅠ'
             when h.race_name ~* '(GⅡ|ＧⅡ|GII|G2|JpnII)' then 'GⅡ'
             when h.race_name ~* '(GⅢ|ＧⅢ|GIII|G3|JpnIII)' then 'GⅢ'
             when h.race_name ~* '(リステッド|\mL\M)' then 'リステッド'
             when h.race_name ~* '(オープン|\mOP\M)' then 'オープン'
             when h.race_name ~ '3勝クラス|3歳上3勝|4歳上3勝' then '3勝クラス'
             when h.race_name ~ '2勝クラス|3歳上2勝|4歳上2勝' then '2勝クラス'
             when h.race_name ~ '1勝クラス|3歳上1勝|4歳上1勝' then '1勝クラス'
             when h.race_name ~ '未勝利' then '未勝利'
             when h.race_name ~ '新馬|メイクデビュー' then '新馬'
             when h.race_name ~ '障害' then '障害'
             else '条件区分未判定'
           end as official_class_label,
           row_number() over (
             partition by h.horse_id
             order by h.race_date desc,r.start_at desc nulls last,h.race_key desc
           )::integer as recent_start_no
    from public.verified_horse_race_history h
    left join public.races r on r.race_key=h.race_key
    where h.horse_id=any(coalesce(p_horse_ids,array[]::text[]))
      and p_before_at is not null
      and h.race_date < (p_before_at at time zone 'Asia/Tokyo')::date
      and h.finish_status='finished'
      and h.finish_time_ms is not null and h.finish_time_ms>0
  ),
  history as (
    select * from history_base where recent_start_no<=5
  ),
  own_time_evidence as (
    select h.*,
      coalesce(t.peer_runners,0)::bigint as time_peer_runners,
      coalesce(t.peer_races,0)::bigint as time_peer_races,
      case when coalesce(t.peer_runners,0)>=50 and coalesce(t.peer_races,0)>=5
        then round((100.0*(t.slower_count+(0.5*t.tied_count))/nullif(t.peer_runners,0))::numeric,1)
        else null end as time_percentile,
      t.reference_median_time_ms,t.reference_p10_time_ms,t.reference_p90_time_ms,
      coalesce(t.final_3f_peer_runners,0)::bigint as final_3f_peer_runners,
      coalesce(t.final_3f_peer_races,0)::bigint as final_3f_peer_races,
      case when coalesce(t.final_3f_peer_runners,0)>=50 and coalesce(t.final_3f_peer_races,0)>=5
          and h.final_3f_ms is not null
        then round((100.0*(t.final_3f_slower_count+(0.5*t.final_3f_tied_count))/nullif(t.final_3f_peer_runners,0))::numeric,1)
        else null end as final_3f_percentile,
      t.reference_median_final_3f_ms
    from history h
    left join lateral (
      select count(p.finish_time_ms)::bigint as peer_runners,
        count(distinct p.race_key)::bigint as peer_races,
        count(*) filter(where p.finish_time_ms>h.finish_time_ms)::bigint as slower_count,
        count(*) filter(where p.finish_time_ms=h.finish_time_ms)::bigint as tied_count,
        percentile_cont(0.5) within group(order by p.finish_time_ms)::numeric as reference_median_time_ms,
        percentile_cont(0.1) within group(order by p.finish_time_ms)::numeric as reference_p10_time_ms,
        percentile_cont(0.9) within group(order by p.finish_time_ms)::numeric as reference_p90_time_ms,
        count(p.final_3f_ms)::bigint as final_3f_peer_runners,
        count(distinct p.race_key) filter(where p.final_3f_ms is not null)::bigint as final_3f_peer_races,
        count(*) filter(where p.final_3f_ms>h.final_3f_ms)::bigint as final_3f_slower_count,
        count(*) filter(where p.final_3f_ms=h.final_3f_ms)::bigint as final_3f_tied_count,
        percentile_cont(0.5) within group(order by p.final_3f_ms)::numeric as reference_median_final_3f_ms
      from peer_records p
      where p.venue_name is not distinct from h.venue_name
        and p.surface is not distinct from h.surface
        and p.distance_m is not distinct from h.distance_m
        and p.going is not distinct from h.going
        and p.course_variant is not distinct from h.course_variant
    ) t on true
  ),
  target_fields as (
    select h.horse_id as subject_horse_id,h.race_key as subject_race_key,
           h.race_date as subject_race_date,h.subject_race_start_at,
           h.field_size as subject_field_size,opp.horse_id as opponent_horse_id
    from history h
    join public.verified_horse_race_history opp on opp.race_key=h.race_key
    where opp.horse_id is not null and opp.horse_id<>h.horse_id
    group by h.horse_id,h.race_key,h.race_date,h.subject_race_start_at,h.field_size,opp.horse_id
  ),
  opponent_prior_base as (
    select f.subject_horse_id,f.subject_race_key,f.subject_race_date,f.subject_race_start_at,
           f.subject_field_size,f.opponent_horse_id,
           prior.race_key as prior_race_key,prior.race_date as prior_race_date,
           prior.venue_name,prior.surface,prior.distance_m,prior.going,pr.course_variant,
           prior.finish_time_ms,prior.final_3f_ms,
           row_number() over (
             partition by f.subject_horse_id,f.subject_race_key,f.opponent_horse_id
             order by prior.race_date desc,pr.start_at desc nulls last,prior.race_key desc
           )::integer as prior_start_no
    from target_fields f
    join public.verified_horse_race_history prior
      on prior.horse_id=f.opponent_horse_id
     and prior.race_date<f.subject_race_date
     and prior.finish_status='finished'
     and prior.finish_time_ms is not null
     and prior.finish_time_ms>0
    left join public.races pr on pr.race_key=prior.race_key
  ),
  opponent_prior5 as (
    select * from opponent_prior_base where prior_start_no<=5
  ),
  opponent_prior_scored as (
    select o.*,
      case when ref.peer_runners>=50 and ref.peer_races>=5
        then round((100.0*(ref.slower_count+(0.5*ref.tied_count))/nullif(ref.peer_runners,0))::numeric,1)
        else null end as prior_time_percentile
    from opponent_prior5 o
    left join lateral (
      select count(p.finish_time_ms)::bigint as peer_runners,
        count(distinct p.race_key)::bigint as peer_races,
        count(*) filter(where p.finish_time_ms>o.finish_time_ms)::bigint as slower_count,
        count(*) filter(where p.finish_time_ms=o.finish_time_ms)::bigint as tied_count
      from peer_records p
      where o.subject_race_start_at is not null
        and p.start_at<o.subject_race_start_at
        and p.venue_name is not distinct from o.venue_name
        and p.surface is not distinct from o.surface
        and p.distance_m is not distinct from o.distance_m
        and p.going is not distinct from o.going
        and p.course_variant is not distinct from o.course_variant
    ) ref on true
  ),
  opponent_strength as (
    select subject_horse_id,subject_race_key,opponent_horse_id,
      count(prior_time_percentile)::bigint as rated_prior_starts,
      percentile_cont(0.5) within group(order by prior_time_percentile)
        filter(where prior_time_percentile is not null)::numeric as opponent_median_time_percentile
    from opponent_prior_scored
    group by subject_horse_id,subject_race_key,opponent_horse_id
  ),
  opposition_summary as (
    select f.subject_horse_id,f.subject_race_key,
      max(f.subject_field_size)::integer as opposition_field_size,
      count(distinct f.opponent_horse_id)::bigint as opposition_verified_opponents,
      count(distinct s.opponent_horse_id)
        filter(where s.rated_prior_starts>=2)::bigint as opposition_rated_opponents,
      round(
        100.0*count(distinct s.opponent_horse_id) filter(where s.rated_prior_starts>=2)
        / nullif(max(f.subject_field_size)-1,0),1
      )::numeric as opposition_coverage_pct,
      percentile_cont(0.5) within group(order by s.opponent_median_time_percentile)
        filter(where s.rated_prior_starts>=2)::numeric as raw_opposition_median_pct,
      avg(s.opponent_median_time_percentile)
        filter(where s.rated_prior_starts>=2)::numeric as raw_opposition_average_pct
    from target_fields f
    left join opponent_strength s
      on s.subject_horse_id=f.subject_horse_id
     and s.subject_race_key=f.subject_race_key
     and s.opponent_horse_id=f.opponent_horse_id
    group by f.subject_horse_id,f.subject_race_key
  )
  select
    e.horse_id,e.race_key,e.race_date,e.race_name,e.official_class_label,e.venue_name,
    e.surface,e.distance_m,e.going,e.course_variant,e.field_size,e.finish_position,
    e.finish_time_ms,e.final_3f_ms,e.carried_weight,e.jockey_name,e.source_url,e.recent_start_no,
    e.time_peer_runners,e.time_peer_races,e.time_percentile,e.reference_median_time_ms,
    e.reference_p10_time_ms,e.reference_p90_time_ms,e.final_3f_peer_runners,
    e.final_3f_peer_races,e.final_3f_percentile,e.reference_median_final_3f_ms,
    o.opposition_field_size,o.opposition_verified_opponents,o.opposition_rated_opponents,
    o.opposition_coverage_pct,
    case when coalesce(o.opposition_rated_opponents,0)>=5 and coalesce(o.opposition_coverage_pct,0)>=60
      then o.raw_opposition_median_pct else null end as opposition_time_median_percentile,
    case when coalesce(o.opposition_rated_opponents,0)>=5 and coalesce(o.opposition_coverage_pct,0)>=60
      then o.raw_opposition_average_pct else null end as opposition_time_average_percentile,
    case when coalesce(o.opposition_rated_opponents,0)>=5 and coalesce(o.opposition_coverage_pct,0)>=60
      then 'sufficient' else 'insufficient' end as opposition_status
  from own_time_evidence e
  left join opposition_summary o
    on o.subject_horse_id=e.horse_id and o.subject_race_key=e.race_key
  order by e.horse_id,e.recent_start_no;
$function$
;
revoke all on function public.jra_horse_time_evidence(text[],timestamptz) from public;
grant execute on function public.jra_horse_time_evidence(text[],timestamptz) to anon,authenticated;
