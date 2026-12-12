-- Let every participant opt in or out of using their own drawn chance card on the next hand.
-- The selection is locked atomically by advance_game_round; only selected cards are activated.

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
    ) x;$old$;
  v_new := $new$    select coalesce(jsonb_agg(jsonb_build_object(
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
    where x.event_type='chance_card_use_selected';$new$;
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round chance-card selection insertion point not found; migration aborted';
  end if;
  execute replace(v_def,v_old,v_new);
end
$migration$;

create or replace function private.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_draw public.game_events%rowtype;
  v_event_type text;
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  if p_use is null then
    raise exception '使用するかどうかを選択してください';
  end if;

  -- Serialize the choice with the host's round transition.
  select * into v_room
  from public.rooms
  where room_code=p_code
  for update;

  if not found then
    raise exception 'ルームが見つかりません';
  end if;
  select * into v_player
  from public.players
  where room_id=v_room.id and user_id=auth.uid();

  if not found then
    raise exception 'ルーム参加者ではありません';
  end if;
  if not v_room.chance_enabled or v_room.round_no<=0 or v_room.half_finished then
    raise exception 'チャンスカードを選択できる対局状態ではありません';
  end if;
  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_card_use_locked'
      and (payload->>'round_no')::integer=v_room.round_no
  ) then
    raise exception '次局への進行が始まっているため、カード使用を変更できません';
  end if;

  select * into v_draw
  from public.game_events
  where room_id=v_room.id and half_no=v_room.half_no
    and event_type='chance_card_drawn' and player_id=v_player.id
  order by created_at desc,id desc
  limit 1;

  if not found then
    raise exception 'ご自身のチャンスカードを先に引いてください';
  end if;

  if exists(
    select 1
    from public.game_events activated
    cross join lateral jsonb_array_elements(coalesce(activated.payload->'cards','[]'::jsonb)) used_card
    where activated.room_id=v_room.id and activated.half_no=v_room.half_no
      and activated.event_type='chance_cards_activated'
      and used_card->>'player_id'=v_player.id::text
  ) then
    raise exception 'このゲームのチャンスカードは既に使用済みです';
  end if;

  v_event_type := case when p_use then 'chance_card_use_selected' else 'chance_card_use_cancelled' end;
  insert into public.game_events(room_id,half_no,event_type,player_id,payload)
  values(
    v_room.id,
    v_room.half_no,
    v_event_type,
    v_player.id,
    coalesce(v_draw.payload,'{}'::jsonb) || jsonb_build_object('round_no',v_room.round_no)
  );

  return jsonb_build_object(
    'selected',p_use,
    'round_no',v_room.round_no,
    'card_name',v_draw.payload->>'card_name'
  );
end;
$function$;
