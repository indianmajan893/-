create or replace function private.set_game_card_settings(p_code text, p_settings jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_room public.rooms%rowtype;
  v_total integer;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found then raise exception 'ルームが見つかりません'; end if;
  if not public.is_room_member(v_room.id) then raise exception 'ルーム参加者ではありません'; end if;
  if not exists(select 1 from public.players where room_id=v_room.id and user_id=auth.uid() and seat=1) then
    raise exception 'ホストのみ設定できます';
  end if;
  if v_room.round_no > 0 then raise exception '対局開始後は設定を変更できません'; end if;
  if jsonb_typeof(p_settings) is distinct from 'object' then raise exception '設定形式が正しくありません'; end if;
  if exists(select 1 from jsonb_object_keys(p_settings) as x(key) where key not in
    ('リーチ','役牌','ヤミテン','副露','ピンフ','タンヤオ','奇数飜','偶数飜','ツモ','ロン','跳満','倍満')) then
    raise exception '不正なNGカードが含まれています';
  end if;
  if exists(select 1 from jsonb_each_text(p_settings) where coalesce(value,'') !~ '^[0-2]$') then
    raise exception 'カード枚数は0～2枚にしてください';
  end if;
  select coalesce(sum(value::integer),0) into v_total from jsonb_each_text(p_settings);
  if v_total < v_room.capacity then raise exception 'NGカードは最低%枚必要です',v_room.capacity; end if;
  update public.rooms set ng_card_settings=p_settings where id=v_room.id;
end;
$function$;

create or replace function private.set_game_chance_settings(p_code text, p_enabled boolean, p_global_enabled boolean, p_cards jsonb, p_probabilities jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_count integer;
  v_total integer;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found or not exists(select 1 from public.players where room_id=v_room.id and user_id=auth.uid() and seat=1) then
    raise exception 'ホストのみ設定できます';
  end if;
  if v_room.round_no > 0 then raise exception '対局開始後は設定を変更できません'; end if;
  if jsonb_typeof(p_cards)<>'object' then raise exception 'カード設定が正しくありません'; end if;
  if exists(select 1 from jsonb_each(p_cards) e where e.key not in
    ('得点アップ','倍率2倍','ボーナスチャンス','一発逆転','NG無効','NG交換','NG反転','リーチボーナス','門前ボーナス','役満チャンス','ツモボーナス','逆転チャンス','親番ボーナス')
    or jsonb_typeof(e.value)<>'boolean') then raise exception '不正なチャンスカード設定です'; end if;
  select count(*) into v_count from jsonb_each(p_cards) where value='true'::jsonb;
  if p_enabled and v_count<6 then raise exception 'チャンスカードは最低6種類必要です'; end if;
  if jsonb_typeof(p_probabilities)<>'object' then raise exception '抽選確率が正しくありません'; end if;
  if exists(select 1 from jsonb_each_text(p_probabilities) e where e.key not in ('大当たり','中当たり','小当たり','ハズレ') or e.value !~ '^\d{1,3}$') then
    raise exception '抽選確率の形式が正しくありません';
  end if;
  select coalesce(sum(value::integer),0) into v_total from jsonb_each_text(p_probabilities);
  if v_total<>100 then raise exception '抽選確率の合計は100%%にしてください'; end if;
  update public.rooms set chance_enabled=coalesce(p_enabled,false),
    chance_global_effects_enabled=coalesce(p_global_enabled,false),
    chance_card_settings=p_cards,chance_probabilities=p_probabilities
  where id=v_room.id;
end;
$function$;
