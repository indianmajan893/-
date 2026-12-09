-- New rooms use the agreed chance-card draw distribution.
alter table public.rooms
  alter column chance_probabilities
  set default '{"大当たり":10,"中当たり":40,"小当たり":40,"ハズレ":10}'::jsonb;

-- Update only rooms that have not started and still use the previous default.
-- Preserve in-progress games and any custom distributions.
update public.rooms
set chance_probabilities='{"大当たり":10,"中当たり":40,"小当たり":40,"ハズレ":10}'::jsonb
where round_no=0
  and half_finished=false
  and chance_probabilities='{"大当たり":8,"中当たり":41,"小当たり":41,"ハズレ":10}'::jsonb;
