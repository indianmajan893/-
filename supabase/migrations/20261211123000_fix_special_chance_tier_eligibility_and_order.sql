DO $migration$
DECLARE v_draw text;
BEGIN
  SELECT pg_get_functiondef('private.draw_chance_card(text)'::regprocedure) INTO v_draw;
  v_draw := replace(v_draw, '''全員祝福'',''大荒れ'',''超大当たり'',''超大当たり'',''ハズレ'',''大外れ''', '''全員祝福'',''大荒れ''');
  v_draw := replace(v_draw, 'WHEN ''大当たり'' THEN 1 WHEN ''中当たり'' THEN 2
        WHEN ''小当たり'' THEN 3 WHEN ''ハズレ'' THEN 4 ELSE 5 END',
    'WHEN ''超大当たり'' THEN 1 WHEN ''大当たり'' THEN 2 WHEN ''中当たり'' THEN 3
        WHEN ''小当たり'' THEN 4 WHEN ''ハズレ'' THEN 5 WHEN ''大外れ'' THEN 6 ELSE 7 END');
  IF position('''全員祝福'',''大荒れ'',''超大当たり''' in v_draw)>0 THEN
    RAISE EXCEPTION '特別カードの全体効果フィルター修正に失敗しました';
  END IF;
  IF position('WHEN ''超大当たり'' THEN 1' in v_draw)=0 OR position('WHEN ''大外れ'' THEN 6' in v_draw)=0 THEN
    RAISE EXCEPTION '6段階の抽選順序修正に失敗しました';
  END IF;
  EXECUTE v_draw;
END
$migration$;
