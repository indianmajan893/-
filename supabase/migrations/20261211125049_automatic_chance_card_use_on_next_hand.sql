do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.advance_game_round(text)'::regprocedure) into v_def;
  v_old := $old$    select coalesce(jsonb_agg(jsonb_build_object(
        'player_id',x.player_id,
        'player_name',x.player_name,
        'card_name',x.card_name,
        'effect_text',x.effect_text,
        'emoji',x.emoji
      ) order by x.player_name),'[]'::jsonb)
    into v_active_cards
    from (
      select distinct on (e.player_id)
        e.player_id,
        e.payload->>'player_name' as player_name,
        e.payload->>'card_name' as card_name,
        e.payload->>'effect_text' as effect_text,
        e.payload->>'emoji' as emoji,
        e.event_type
      from public.game_events e
      where e.room_id=v_room.id and e.half_no=v_room.half_no
        and e.event_type in ('chance_card_use_selected','chance_card_use_cancelled')
        and (e.payload->>'round_no')::integer=v_room.round_no
      order by e.player_id,e.created_at desc,e.id desc
    ) x
    where x.event_type='chance_card_use_selected';$old$;
  v_new := $new$    select coalesce(jsonb_agg(jsonb_build_object(
        'player_id',x.player_id,
        'player_name',x.player_name,
        'card_name',x.card_name,
        'effect_text',x.effect_text,
        'emoji',x.emoji
      ) order by x.player_name),'[]'::jsonb)
    into v_active_cards
    from (
      select d.player_id,
        d.payload->>'player_name' as player_name,
        d.payload->>'card_name' as card_name,
        d.payload->>'effect_text' as effect_text,
        d.payload->>'emoji' as emoji
      from public.game_events d
      where d.room_id=v_room.id and d.half_no=v_room.half_no
        and d.event_type='chance_card_drawn'
        and not exists (
          select 1
          from public.game_events activated
          cross join lateral jsonb_array_elements(coalesce(activated.payload->'cards','[]'::jsonb)) used_card
          where activated.room_id=v_room.id and activated.half_no=v_room.half_no
            and activated.event_type='chance_cards_activated'
            and used_card->>'player_id'=d.player_id::text
        )
      order by d.player_id,d.created_at desc,d.id desc
    ) x;$new$;
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round automatic-use insertion point not found; migration aborted';
  end if;
  execute replace(v_def,v_old,v_new);
end
$migration$;
