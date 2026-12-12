-- Keep per-player chance-card opt-in choices private until the next-hand activation is announced.
create table if not exists private.chance_card_use_choices (
  room_id uuid not null references public.rooms(id) on delete cascade,
  half_no integer not null,
  round_no integer not null,
  player_id uuid not null references public.players(id) on delete cascade,
  use_card boolean not null,
  updated_at timestamptz not null default now(),
  primary key (room_id, half_no, round_no, player_id)
);

alter table private.chance_card_use_choices enable row level security;
revoke all on table private.chance_card_use_choices from public, anon, authenticated;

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
      );$new$;
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round chance selection query not found; migration aborted';
  end if;
  execute replace(v_def,v_old,v_new);
end
$migration$;

create or replace function private.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_draw public.game_events%rowtype;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  if p_use is null then raise exception '使用するかどうかを選択してください'; end if;

  -- Same room-row lock as advance_game_round: a choice cannot race the transition.
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found then raise exception 'ルームが見つかりません'; end if;

  select * into v_player from public.players
  where room_id=v_room.id and user_id=auth.uid();
  if not found then raise exception 'ルーム参加者ではありません'; end if;
  if not v_room.chance_enabled or v_room.round_no<=0 or v_room.half_finished then
    raise exception 'チャンスカードを選択できる対局状態ではありません';
  end if;
  if exists(
    select 1 from public.game_events
    where room_id=v_room.id and half_no=v_room.half_no
      and event_type='chance_card_use_locked'
      and (payload->>'round_no')::integer=v_room.round_no
  ) then raise exception '次局への進行が始まっているため、カード使用を変更できません'; end if;

  select * into v_draw from public.game_events
  where room_id=v_room.id and half_no=v_room.half_no
    and event_type='chance_card_drawn' and player_id=v_player.id
  order by created_at desc,id desc limit 1;
  if not found then raise exception 'ご自身のチャンスカードを先に引いてください'; end if;

  if exists(
    select 1
    from public.game_events activated
    cross join lateral jsonb_array_elements(coalesce(activated.payload->'cards','[]'::jsonb)) used_card
    where activated.room_id=v_room.id and activated.half_no=v_room.half_no
      and activated.event_type='chance_cards_activated'
      and used_card->>'player_id'=v_player.id::text
  ) then raise exception 'このゲームのチャンスカードは既に使用済みです'; end if;

  insert into private.chance_card_use_choices(room_id,half_no,round_no,player_id,use_card,updated_at)
  values(v_room.id,v_room.half_no,v_room.round_no,v_player.id,p_use,now())
  on conflict(room_id,half_no,round_no,player_id)
  do update set use_card=excluded.use_card,updated_at=now();

  return jsonb_build_object('selected',p_use,'round_no',v_room.round_no);
end;
$function$;

create or replace function public.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language sql
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select private.set_chance_card_use(p_code,p_use);
$function$;

create or replace function private.get_chance_card_use_choice(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_selected boolean := false;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code;
  if not found then raise exception 'ルームが見つかりません'; end if;
  select * into v_player from public.players
  where room_id=v_room.id and user_id=auth.uid();
  if not found then raise exception 'ルーム参加者ではありません'; end if;

  select c.use_card into v_selected
  from private.chance_card_use_choices c
  where c.room_id=v_room.id and c.half_no=v_room.half_no
    and c.round_no=v_room.round_no and c.player_id=v_player.id;

  return jsonb_build_object('selected',coalesce(v_selected,false));
end;
$function$;

create or replace function public.get_chance_card_use_choice(p_code text)
returns jsonb
language sql
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select private.get_chance_card_use_choice(p_code);
$function$;

revoke all on function private.set_chance_card_use(text,boolean) from public, anon, authenticated;
revoke all on function private.get_chance_card_use_choice(text) from public, anon, authenticated;
grant execute on function public.set_chance_card_use(text,boolean) to authenticated;
grant execute on function public.get_chance_card_use_choice(text) to authenticated;

-- Remove previously exposed per-player selections from the public event stream.
delete from public.game_events
where event_type in ('chance_card_use_selected','chance_card_use_cancelled');
