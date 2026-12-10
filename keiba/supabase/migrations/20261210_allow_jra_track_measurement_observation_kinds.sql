-- The JRA importer writes each official data stream as a distinct observation kind.
-- Keep the accepted values explicit so new data kinds cannot silently bypass validation.
alter table public.track_weather_observations
  drop constraint if exists track_weather_observations_observation_kind_check;

alter table public.track_weather_observations
  add constraint track_weather_observations_observation_kind_check
  check (observation_kind = any (array[
    'forecast'::text,
    'observed'::text,
    'official_measurement'::text,
    'cushion_measurement'::text,
    'moisture_measurement'::text
  ]));

-- Include an explicit test query in the change history.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.track_weather_observations'::regclass
      and conname='track_weather_observations_observation_kind_check'
  ) then
    raise exception 'track_weather_observations observation_kind constraint was not created';
  end if;
end $$;
