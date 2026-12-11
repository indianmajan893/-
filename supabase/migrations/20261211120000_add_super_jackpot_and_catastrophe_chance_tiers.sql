DO $migration$
DECLARE
  v_draw text;
  v_settings text;
BEGIN
  SELECT pg_get_functiondef('private.draw_chance_card(text)'::regprocedure) INTO v_draw;
  v_draw := replace(v_draw, '''超大当たり'',''大当たり''', '''超大当たり'',''超大当たり''');
  v_draw := replace(v_draw, '''大外れ'',''ハズレ''', '''大外れ'',''大外れ''');
  v_draw := replace(v_draw, 'WHEN ''大当たり'' THEN 1 WHEN ''中当たり'' THEN 2 WHEN ''小当たり'' THEN 3 WHEN ''ハズレ'' THEN 4 ELSE 5 END', 'WHEN ''超大当たり'' THEN 1 WHEN ''大当たり'' THEN 2 WHEN ''中当たり'' THEN 3 WHEN ''小当たり'' THEN 4 WHEN ''ハズレ'' THEN 5 WHEN ''大外れ'' THEN 6 ELSE 7 END');
  v_draw := replace(v_draw, '''全員祝福'',''大荒れ'',''超大当たり'',''大当たり'',''ハズレ'',''大外れ''', '''全員祝福'',''大荒れ''');
  EXECUTE v_draw;
  SELECT pg_get_functiondef('private.set_game_chance_settings(text,boolean,boolean,jsonb,jsonb)'::regprocedure) INTO v_settings;
  v_settings := replace(v_settings, 'jsonb_object_keys(p_probabilities))<>4', 'jsonb_object_keys(p_probabilities))<>6');
  v_settings := replace(v_settings, '''大当たり'',''中当たり'',''小当たり'',''ハズレ''', '''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''大外れ''');
  v_settings := replace(v_settings, '''全員祝福'',''大荒れ'',''超大当たり'',''大当たり'',''ハズレ'',''大外れ''', '''全員祝福'',''大荒れ''');
  EXECUTE v_settings;
  UPDATE public.rooms
  SET chance_probabilities = jsonb_build_object(
    '超大当たり', least(1, coalesce((chance_probabilities->>'大当たり')::integer,10)),
    '大当たり', greatest(0, coalesce((chance_probabilities->>'大当たり')::integer,10) - least(1, coalesce((chance_probabilities->>'大当たり')::integer,10))),
    '中当たり', coalesce((chance_probabilities->>'中当たり')::integer,40),
    '小当たり', coalesce((chance_probabilities->>'小当たり')::integer,40),
    'ハズレ', greatest(0, coalesce((chance_probabilities->>'ハズレ')::integer,10) - least(1, coalesce((chance_probabilities->>'ハズレ')::integer,10))),
    '大外れ', least(1, coalesce((chance_probabilities->>'ハズレ')::integer,10))
  );
END
$migration$;
