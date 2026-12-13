do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.advance_game_round(text)'::regprocedure) into v_def;

  v_old := '  v_next_seat integer;';
  v_new := '  v_next_seat integer;' || E'\n  v_target_dealer_seat integer;';
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round next-seat declaration not found';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '  if v_repeat then' || E'\n    v_target_hand:=v_room.hand_no;';
  v_new := '  if v_repeat then' || E'\n    v_target_dealer_seat:=v_room.dealer_seat;' || E'\n    v_target_hand:=v_room.hand_no;';
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round dealer-repeat branch not found';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '    v_target_hand:=v_next_hand;';
  v_new := '    v_target_dealer_seat:=v_next_seat;' || E'\n    v_target_hand:=v_next_hand;';
  if position(v_old in v_def)=0 then
    raise exception 'advance_game_round dealer-rotation branch not found';
  end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := '          ''to_hand_no'',v_target_hand,' || E'\n          ''cards'',v_active_cards,';
  v_new := '          ''to_hand_no'',v_target_hand,' || E'\n          ''to_dealer_seat'',v_target_dealer_seat,' || E'\n          ''cards'',v_active_cards,';
  if position(v_old in v_def)=0 then
    raise exception 'chance activation payload insertion point not found';
  end if;
  v_def := replace(v_def,v_old,v_new);

  execute v_def;
end
$migration$;
