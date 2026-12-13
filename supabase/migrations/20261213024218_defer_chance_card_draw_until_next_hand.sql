create or replace function private.draw_chance_card_for_player(p_code text, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_card_name text;
  v_tier text;
  v_effect_text text;
  v_emoji text;
  v_event_id uuid;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found then raise exception 'ルームが見つかりません'; end if;
  select * into v_player from public.players where id=p_player_id and room_id=v_room.id;
  if not found then raise exception '抽選対象のプレイヤーが見つかりません'; end if;
  if not v_room.chance_enabled then raise exception 'チャンスカード機能がOFFです'; end if;
  if v_room.round_no<=0 or v_room.half_finished then
    raise exception '次局開始時に抽選できる対局状態ではありません';
  end if;
  if not exists (
    select 1 from private.chance_card_use_choices c
    where c.room_id=v_room.id and c.half_no=v_room.half_no
      and c.round_no=v_room.round_no and c.player_id=v_player.id and c.use_card=true
  ) then raise exception '次局のチャンスカード抽選予約がありません'; end if;
  if exists (
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and player_id=v_player.id and event_type='chance_card_drawn'
  ) then raise exception 'このゲームでは既にチャンスカードを抽選しています'; end if;

  with card_defs(card_name,tier,effect_text,emoji) as (
    values
      ('追い風','中当たり','次の和了点数が1.5倍！','🌬️'),
      ('倍プッシュ','大当たり','次の和了点数が2倍！','💰'),
      ('祝儀袋','小当たり','次の和了に＋2,000点！','🎁'),
      ('下剋上','大当たり','最下位なら＋6,000点、それ以外は＋3,000点！','⚔️'),
      ('親の威光','中当たり','親の和了点数が2倍！','👑'),
      ('門前清','小当たり','鳴かずに和了すると＋3,000点！','🀄'),
      ('ツモ神','中当たり','ツモ和了点数が2倍！','⚡'),
      ('鉄壁','中当たり','次のNG和了ペナルティを半減！','🛡️'),
      ('全員祝福','小当たり','全員の次の和了点数が1.5倍！','🌈'),
      ('大荒れ','ハズレ','全員の和了点数が1.5倍、NGペナルティが2倍！','🔥'),
      ('超大当たり','超大当たり','引いた本人＋8,000点／他の2人は各−3,000点！','🌟'),
      ('大当たり','大当たり','引いた本人＋5,000点／他の2人は各＋2,000点！','👼'),
      ('ハズレ','ハズレ','引いた本人−4,000点／他の2人は各＋2,000点！','😈'),
      ('道連れ','大外れ','引いた本人−8,000点／他の2人も各−4,000点！','💀')
  ),
  eligible as (
    select d.* from card_defs d
    where coalesce((v_room.chance_card_settings->>d.card_name)::boolean,true)
      and (v_room.chance_global_effects_enabled or d.card_name not in ('全員祝福','大荒れ'))
      and not exists (
        select 1 from public.game_events used
        where used.room_id=v_room.id and used.half_no=v_room.half_no
          and used.event_type='chance_card_drawn' and used.payload->>'card_name'=d.card_name
      )
  ),
  tier_weights as (
    select e.tier,coalesce((v_room.chance_probabilities->>e.tier)::numeric,0) as weight
    from eligible e group by e.tier
  ),
  selected_tier as (
    select tier,sum(weight) over (order by case tier
      when '超大当たり' then 1 when '大当たり' then 2 when '中当たり' then 3
      when '小当たり' then 4 when 'ハズレ' then 5 when '大外れ' then 6 else 7 end) as cumulative
    from tier_weights
  ),
  roll as (select random()*coalesce(sum(weight),0) as value from tier_weights),
  picked as (
    select e.card_name,e.tier,e.effect_text,e.emoji
    from eligible e join selected_tier t on t.tier=e.tier
    cross join roll r
    where t.cumulative>r.value
    order by random() limit 1
  )
  select card_name,tier,effect_text,emoji
  into v_card_name,v_tier,v_effect_text,v_emoji
  from picked;

  if v_card_name is null then
    raise exception '抽選できるチャンスカードがありません。全体効果設定とカード設定を確認してください';
  end if;

  v_effect_text:=replace(v_effect_text,'他の2人','他の'||(v_room.capacity-1)::text||'人');
  insert into public.game_events(room_id,half_no,event_type,player_id,payload)
  values(v_room.id,v_room.half_no,'chance_card_drawn',v_player.id,jsonb_build_object(
    'card_name',v_card_name,'tier',v_tier,'effect_text',v_effect_text,
    'emoji',v_emoji,'player_name',v_player.display_name
  )) returning id into v_event_id;

  return jsonb_build_object(
    'id',v_event_id,'room_id',v_room.id,'half_no',v_room.half_no,
    'player_id',v_player.id,'card_name',v_card_name,'tier',v_tier,
    'effect_text',v_effect_text,'emoji',v_emoji,'player_name',v_player.display_name
  );
end;
$function$;

revoke all on function private.draw_chance_card_for_player(text,uuid) from public, anon, authenticated;

create or replace function private.draw_chance_card(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_reserved_round integer;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found then raise exception 'ルームが見つかりません'; end if;
  select * into v_player from public.players where room_id=v_room.id and user_id=auth.uid();
  if not found then raise exception 'ルーム参加者ではありません'; end if;
  if not v_room.chance_enabled then raise exception 'チャンスカード機能がOFFです'; end if;
  if v_room.round_no<=0 or v_room.revealed or v_room.half_finished then
    raise exception 'チャンスカード抽選を予約できる対局状態ではありません';
  end if;
  if ((v_room.capacity=3 and v_room.hand_no>=3) or (v_room.capacity=4 and v_room.hand_no>=4))
     and (v_room.game_mode='tonpu' or v_room.wind='南') then
    raise exception '最終局では次局がないためチャンスカードを予約できません';
  end if;
  if exists (
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and player_id=v_player.id and event_type='chance_card_drawn'
  ) then raise exception 'このゲームでは既にチャンスカードを抽選しています'; end if;

  select round_no into v_reserved_round
  from private.chance_card_use_choices
  where room_id=v_room.id and half_no=v_room.half_no
    and player_id=v_player.id and use_card=true
  order by round_no desc limit 1;
  if found then
    if v_reserved_round=v_room.round_no then
      return jsonb_build_object('reserved',true,'round_no',v_room.round_no,'message','次局開始時に抽選します');
    end if;
    raise exception 'このゲームでは既にチャンスカードの使用を予約しています';
  end if;

  if exists (
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_card_use_locked'
      and (payload->>'round_no')::integer=v_room.round_no
  ) then raise exception '次局への進行が確定しているため予約できません'; end if;

  insert into private.chance_card_use_choices(room_id,half_no,round_no,player_id,use_card,updated_at)
  values(v_room.id,v_room.half_no,v_room.round_no,v_player.id,true,now())
  on conflict(room_id,half_no,round_no,player_id)
  do update set use_card=true,updated_at=now();

  return jsonb_build_object('reserved',true,'round_no',v_room.round_no,'message','次局開始時に抽選します');
end;
$function$;

create or replace function private.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
begin
  raise exception 'チャンスカードは次局開始時に自動抽選・発動するため、使用するかどうかの個別選択はできません';
end;
$function$;

do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.advance_game_round(text)'::regprocedure) into v_def;
  if position('  v_host_id uuid;' in v_def)=0 then
    raise exception 'advance_game_round declaration insertion point not found';
  end if;
  v_def:=replace(v_def,'  v_host_id uuid;',
    '  v_host_id uuid;'||E'\n  v_request record;'||E'\n  v_existing_draw public.game_events%rowtype;'||E'\n  v_draw_result jsonb;');

  v_old := $old$    select coalesce(jsonb_agg(jsonb_build_object(
        'player_id',d.player_id,
        'player_name',d.payload->>'player_name',
        'card_name',d.payload->>'card_name',
        'effect_text',d.payload->>'effect_text',
        'emoji',d.payload->>'emoji'
      ) order by d.payload->>'player_name'),'[]'::jsonb)
    into v_active_cards
    from private.chance_card_use_choices c
    join lateral (
      select e.player_id,e.payload
      from public.game_events e
      where e.room_id=c.room_id and e.half_no=c.half_no
        and e.event_type='chance_card_drawn' and e.player_id=c.player_id
      order by e.created_at desc,e.id desc
      limit 1
    ) d on true
    where c.room_id=v_room.id and c.half_no=v_room.half_no
      and c.round_no=v_room.round_no and c.use_card=true
      and not exists (
        select 1
        from public.game_events activated
        cross join lateral jsonb_array_elements(coalesce(activated.payload->'cards','[]'::jsonb)) used_card
        where activated.room_id=v_room.id and activated.half_no=v_room.half_no
          and activated.event_type='chance_cards_activated'
          and used_card->>'player_id'=d.player_id::text
      );$old$;

  v_new := $new$    v_active_cards := '[]'::jsonb;
    for v_request in
      select c.player_id,p.display_name
      from private.chance_card_use_choices c
      join public.players p on p.id=c.player_id and p.room_id=c.room_id
      where c.room_id=v_room.id and c.half_no=v_room.half_no
        and c.round_no=v_room.round_no and c.use_card=true
        and not exists (
          select 1
          from public.game_events activated
          cross join lateral jsonb_array_elements(coalesce(activated.payload->'cards','[]'::jsonb)) used_card
          where activated.room_id=v_room.id and activated.half_no=v_room.half_no
            and activated.event_type='chance_cards_activated'
            and used_card->>'player_id'=c.player_id::text
        )
      order by c.updated_at,c.player_id
    loop
      select * into v_existing_draw
      from public.game_events e
      where e.room_id=v_room.id and e.half_no=v_room.half_no
        and e.event_type='chance_card_drawn' and e.player_id=v_request.player_id
      order by e.created_at desc,e.id desc
      limit 1;

      if found then
        v_draw_result := jsonb_build_object(
          'player_id',v_existing_draw.player_id,
          'player_name',coalesce(v_existing_draw.payload->>'player_name',v_request.display_name),
          'card_name',v_existing_draw.payload->>'card_name',
          'effect_text',v_existing_draw.payload->>'effect_text',
          'emoji',v_existing_draw.payload->>'emoji'
        );
      else
        v_draw_result := private.draw_chance_card_for_player(p_code,v_request.player_id);
      end if;

      v_active_cards := v_active_cards || jsonb_build_array(v_draw_result);
    end loop;$new$;

  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round chance-card activation insertion point not found; migration aborted';
  end if;
  execute replace(v_def,v_old,v_new);
end
$migration$;
