-- JRA official time evidence for the latest five verified starts.
-- Each historical run is ranked only against official JRA finish times from the exact same
-- venue, surface, distance, going and published course variant, available before the target start.
-- This is a descriptive time percentile, not a win/place probability or a class-adjusted ability score.

create or replace function public.jra_horse_time_evidence(
  p_horse_ids text[],
  p_before_at timestamptz
)
returns table (
  horse_id text,
  race_key text,
  race_date date,
  race_name text,
  venue_name text,
  surface text,
  distance_m integer,
  going text,
  course_variant text,
  field_size integer,
  finish_position integer,
  finish_time_ms integer,
  final_3f_ms integer,
  carried_weight numeric,
  jockey_name text,
  source_url text,
  recent_start_no integer,
  time_peer_runners bigint,
  time_peer_races bigint,
  time_percentile numeric,
  reference_median_time_ms numeric,
  reference_p10_time_ms numeric,
  reference_p90_time_ms numeric,
  final_3f_peer_runners bigint,
  final_3f_peer_races bigint,
  final_3f_percentile numeric,
  reference_median_final_3f_ms numeric
)
language sql
stable
security invoker
set search_path = public
as $function$
  with peer_records as (
    select
      rh.race_key,
      r.start_at,
      r.venue_name,
      r.surface,
      r.distance_m,
      r.going,
      r.course_variant,
      rh.finish_time_ms,
      rh.final_3f_ms
    from public.race_horse_results rh
    join public.races r on r.race_key = rh.race_key
    where rh.source_id = 'jra_public_html'
      and rh.finish_status = 'finished'
      and rh.finish_time_ms is not null
      and rh.finish_time_ms > 0
      and r.start_at is not null
      and p_before_at is not null
      and r.start_at < p_before_at
  ),
  history_base as (
    select
      h.horse_id,
      h.race_key,
      h.race_date,
      h.race_name,
      h.venue_name,
      h.surface,
      h.distance_m,
      h.going,
      r.course_variant,
      h.field_size,
      h.finish_position,
      h.finish_time_ms,
      h.final_3f_ms,
      h.carried_weight::numeric as carried_weight,
      h.jockey_name,
      h.source_url,
      row_number() over (
        partition by h.horse_id
        order by h.race_date desc, r.start_at desc nulls last, h.race_key desc
      )::integer as recent_start_no
    from public.verified_horse_race_history h
    left join public.races r on r.race_key = h.race_key
    where h.horse_id = any(coalesce(p_horse_ids, array[]::text[]))
      and p_before_at is not null
      and h.race_date < p_before_at::date
      and h.finish_status = 'finished'
      and h.finish_time_ms is not null
      and h.finish_time_ms > 0
  ),
  history as (
    select * from history_base where recent_start_no <= 5
  ),
  compared as (
    select
      h.*,
      coalesce(t.peer_runners, 0)::bigint as time_peer_runners,
      coalesce(t.peer_races, 0)::bigint as time_peer_races,
      case
        when coalesce(t.peer_runners,0) >= 50 and coalesce(t.peer_races,0) >= 5
          then round(
            (100.0 * (t.slower_count + (0.5 * t.tied_count)) / nullif(t.peer_runners,0))::numeric,
            1
          )
        else null
      end as time_percentile,
      t.reference_median_time_ms,
      t.reference_p10_time_ms,
      t.reference_p90_time_ms,
      coalesce(t.final_3f_peer_runners, 0)::bigint as final_3f_peer_runners,
      coalesce(t.final_3f_peer_races, 0)::bigint as final_3f_peer_races,
      case
        when coalesce(t.final_3f_peer_runners,0) >= 50 and coalesce(t.final_3f_peer_races,0) >= 5
          and h.final_3f_ms is not null
          then round(
            (100.0 * (t.final_3f_slower_count + (0.5 * t.final_3f_tied_count)) / nullif(t.final_3f_peer_runners,0))::numeric,
            1
          )
        else null
      end as final_3f_percentile,
      t.reference_median_final_3f_ms
    from history h
    left join lateral (
      select
        count(p.finish_time_ms)::bigint as peer_runners,
        count(distinct p.race_key)::bigint as peer_races,
        count(*) filter (where p.finish_time_ms > h.finish_time_ms)::bigint as slower_count,
        count(*) filter (where p.finish_time_ms = h.finish_time_ms)::bigint as tied_count,
        percentile_cont(0.5) within group (order by p.finish_time_ms)::numeric as reference_median_time_ms,
        percentile_cont(0.1) within group (order by p.finish_time_ms)::numeric as reference_p10_time_ms,
        percentile_cont(0.9) within group (order by p.finish_time_ms)::numeric as reference_p90_time_ms,
        count(p.final_3f_ms)::bigint as final_3f_peer_runners,
        count(distinct p.race_key) filter (where p.final_3f_ms is not null)::bigint as final_3f_peer_races,
        count(*) filter (where p.final_3f_ms > h.final_3f_ms)::bigint as final_3f_slower_count,
        count(*) filter (where p.final_3f_ms = h.final_3f_ms)::bigint as final_3f_tied_count,
        percentile_cont(0.5) within group (order by p.final_3f_ms)::numeric as reference_median_final_3f_ms
      from peer_records p
      where p.venue_name is not distinct from h.venue_name
        and p.surface is not distinct from h.surface
        and p.distance_m is not distinct from h.distance_m
        and p.going is not distinct from h.going
        and p.course_variant is not distinct from h.course_variant
    ) t on true
  )
  select
    horse_id, race_key, race_date, race_name, venue_name, surface, distance_m,
    going, course_variant, field_size, finish_position, finish_time_ms, final_3f_ms,
    carried_weight, jockey_name, source_url, recent_start_no,
    time_peer_runners, time_peer_races, time_percentile,
    reference_median_time_ms, reference_p10_time_ms, reference_p90_time_ms,
    final_3f_peer_runners, final_3f_peer_races, final_3f_percentile,
    reference_median_final_3f_ms
  from compared
  order by horse_id, recent_start_no;
$function$;

revoke all on function public.jra_horse_time_evidence(text[], timestamptz) from public;
grant execute on function public.jra_horse_time_evidence(text[], timestamptz) to anon, authenticated;
