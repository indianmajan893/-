-- JRA official track measurements retain the source's exact finish-line and fourth-corner moisture readings.
-- Legacy moisture_4c_inside/outside fields are intentionally not repurposed because JRA publishes
-- ゴール前 and 4コーナー measurements; the locations are not the same as inside/outside lanes.
alter table public.track_weather_observations
  add column if not exists snapshot_key text,
  add column if not exists moisture_finish_line_turf numeric,
  add column if not exists moisture_fourth_corner_turf numeric,
  add column if not exists moisture_finish_line_dirt numeric,
  add column if not exists moisture_fourth_corner_dirt numeric,
  add column if not exists cushion_measured_at timestamptz,
  add column if not exists moisture_measured_at timestamptz,
  add column if not exists track_condition_measured_at timestamptz,
  add column if not exists weather_condition text,
  add column if not exists sprinkling_status text,
  add column if not exists maintenance_notes jsonb not null default '[]'::jsonb,
  add column if not exists report_cutoff_at timestamptz;

create unique index if not exists track_weather_observations_snapshot_key_uidx
  on public.track_weather_observations(snapshot_key);

-- Preserve the JRA official A/B/C course group separately from racecard inner/outer course labels.
alter table public.track_weather_observations
  add column if not exists course_variant text not null default 'ALL';
create index if not exists track_weather_observations_course_lookup_idx
  on public.track_weather_observations (race_date, venue_name, surface, course_variant, observation_kind);
