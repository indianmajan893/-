do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('private.draw_chance_card(text)'::regprocedure) into v_def;
  v_old := $old$  IF v_room.round_no<=0 OR v_room.revealed OR v_room.half_finished THEN
    RAISE EXCEPTION 'チャンスカードを引ける対局状態ではありません';
  END IF;$old$;
  v_new := $new$  IF v_room.round_no<=0 OR v_room.revealed OR v_room.half_finished THEN
    RAISE EXCEPTION 'チャンスカードを引ける対局状態ではありません';
  END IF;
  IF ((v_room.capacity=3 AND v_room.hand_no>=3) OR (v_room.capacity=4 AND v_room.hand_no>=4))
     AND (v_room.game_mode='tonpu' OR v_room.wind='南') THEN
    RAISE EXCEPTION '最終局では次局がないためチャンスカードを引けません';
  END IF;$new$;
  if position(v_old in v_def)=0 then
    raise exception 'draw_chance_card final-hand guard insertion point not found; migration aborted';
  end if;
  execute replace(v_def,v_old,v_new);
end
$migration$;
