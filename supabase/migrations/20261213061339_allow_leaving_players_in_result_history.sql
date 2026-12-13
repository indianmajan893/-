alter table public.game_results
  drop constraint if exists game_results_check;

alter table public.game_results
  add constraint game_results_check
  check (
    (
      result_type = 'draw'
      and dealer_tenpai is not null
      and winner_player_id is null
    )
    or
    (
      result_type in ('normal','ng')
      and dealer_tenpai is null
    )
  );

comment on constraint game_results_check on public.game_results is
  'A normal/ng result must have no dealer-tenpai flag. A winner may become null only when the player later leaves the room; record_game_result enforces a valid winner on new entries.';
