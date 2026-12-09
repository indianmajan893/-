-- New rooms use the agreed chance-card draw distribution.
-- Existing rooms are intentionally left unchanged so an in-progress game
-- keeps the settings with which it was created.
alter table public.rooms
  alter column chance_probabilities
  set default '{"大当たり":10,"中当たり":40,"小当たり":40,"ハズレ":10}'::jsonb;
