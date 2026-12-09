create index if not exists game_card_pool_assigned_player_id_idx on public.game_card_pool(assigned_player_id);
create index if not exists game_events_player_id_idx on public.game_events(player_id);
create index if not exists game_events_room_id_idx on public.game_events(room_id);
create index if not exists game_results_winner_player_id_idx on public.game_results(winner_player_id);
create index if not exists private_cards_room_id_idx on public.private_cards(room_id);
