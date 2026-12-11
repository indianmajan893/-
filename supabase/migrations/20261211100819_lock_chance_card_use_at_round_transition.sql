do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.advance_game_round(text)'::regprocedure) into v_def;
  v_old := $old$  if not v_finish then
    select coalesce(jsonb_agg(jsonb_build_object($old$;
  v_new := $new$  if not v_finish then
    select id into v_host_id from public.players where room_id=v_room.id and seat=1;
    insert into public.game_events(room_id,half_no,event_type,player_id,payload)
    values(v_room.id,v_room.half_no,'chance_card_use_locked',v_host_id,
      jsonb_build_object('round_no',v_room.round_no,'to_wind',v_target_wind,'to_hand_no',v_target_hand));
    select coalesce(jsonb_agg(jsonb_build_object($new$;
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round insertion point not found; migration aborted';
  end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;

  select pg_get_functiondef('private.set_chance_card_use(text,boolean)'::regprocedure) into v_def;
  v_old := $old$  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_cards_activated'
      and (payload->>'from_round')::integer=v_room.round_no
  ) then$old$;
  v_new := $new$  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_card_use_locked'
      and (payload->>'round_no')::integer=v_room.round_no
  ) then
    raise exception '次局への進行が始まっているため、カード使用を変更できません';
  end if;
  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_cards_activated'
      and (payload->>'from_round')::integer=v_room.round_no
  ) then$new$;
  if position(v_old in v_def)=0 then
    raise exception 'set_chance_card_use insertion point not found; migration aborted';
  end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;
end
$migration$;
