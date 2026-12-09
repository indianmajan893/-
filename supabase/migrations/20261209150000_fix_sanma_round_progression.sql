-- Correct hand progression for sanma (3 hands per wind) and yonma (4 hands per wind).
create or replace function private.advance_game_round(p_code text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_room public.rooms%rowtype;
  v_result public.game_results%rowtype;
  v_winner_seat integer;
  v_repeat boolean := false;
  v_next_seat integer;
  v_next_hand integer;
  v_next_wind text;
  v_max_hands integer;
  v_player_count integer;
  v_finish boolean := false;
begin
  if auth.uid() is null then raise exception 'ログインが必要です'; end if;
  select * into v_room from public.rooms where room_code=p_code for update;
  if not found or not exists(select 1 from public.players where room_id=v_room.id and user_id=auth.uid()) then
    raise exception 'ルーム参加者ではありません';
  end if;
  if not exists(select 1 from public.players where room_id=v_room.id and user_id=auth.uid() and seat=1) then
    raise exception 'ホストのみ次局へ進めます';
  end if;
  if not v_room.revealed or v_room.round_no=0 or v_room.half_finished then
    raise exception '結果確認が完了していません';
  end if;

  select count(*) into v_player_count from public.players where room_id=v_room.id;
  if v_player_count not in (3,4) then raise exception '対局人数が正しくありません'; end if;
  v_max_hands := case when v_player_count=3 then 3 else 4 end;

  select * into v_result from public.game_results
  where room_id=v_room.id and half_no=v_room.half_no and round_no=v_room.round_no;
  if not found then raise exception '局の結果が保存されていません'; end if;

  if v_result.result_type='normal' then
    select seat into v_winner_seat from public.players where id=v_result.winner_player_id;
    v_repeat := v_winner_seat=v_room.dealer_seat;
    if v_repeat then
      update public.rooms set honba=honba+1 where id=v_room.id;
      return;
    end if;
  elsif v_result.result_type='draw' then
    v_repeat := v_result.dealer_tenpai;
    if v_repeat then
      update public.rooms set honba=honba+1 where id=v_room.id;
      return;
    else
      update public.rooms set honba=honba+1 where id=v_room.id;
    end if;
  else
    -- NG win is the app's special rule: dealer continues.
    v_next_seat := v_room.dealer_seat;
    update public.rooms set honba=honba+1 where id=v_room.id;
    return;
  end if;

  select min(seat) into v_next_seat from public.players
  where room_id=v_room.id and seat>v_room.dealer_seat;
  if v_next_seat is null then
    select min(seat) into v_next_seat from public.players where room_id=v_room.id;
  end if;

  v_next_hand := v_room.hand_no+1;
  v_next_wind := v_room.wind;

  if v_next_hand>v_max_hands then
    if v_room.wind='東' and v_room.game_mode='hanchan' then
      v_next_wind := '南';
      v_next_hand := 1;
    else
      v_finish := true;
    end if;
  end if;

  if v_finish then
    update public.rooms set half_finished=true, honba=0 where id=v_room.id;
  else
    update public.rooms set dealer_seat=v_next_seat, wind=v_next_wind,
      hand_no=v_next_hand,
      honba=case when v_result.result_type='draw' then v_room.honba+1 else 0 end
    where id=v_room.id;
  end if;
end;
$function$;
