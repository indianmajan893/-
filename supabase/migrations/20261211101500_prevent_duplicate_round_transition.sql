do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.advance_game_round(text)'::regprocedure) into v_def;
  v_old := $old$  if not v_room.revealed or v_room.round_no=0 or v_room.half_finished then
    raise exception '結果確認が完了していません';
  end if;

  select count(*) into v_player_count$old$;
  v_new := $new$  if not v_room.revealed or v_room.round_no=0 or v_room.half_finished then
    raise exception '結果確認が完了していません';
  end if;

  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_card_use_locked'
      and (payload->>'round_no')::integer=v_room.round_no
  ) then
    raise exception '次局への進行は既に確定しています';
  end if;

  select count(*) into v_player_count$new$;
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round duplicate-transition guard insertion point not found';
  end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;
end
$migration$;
