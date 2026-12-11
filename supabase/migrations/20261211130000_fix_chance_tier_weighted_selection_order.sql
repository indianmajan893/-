DO $migration$
DECLARE v_draw text;
BEGIN
  SELECT pg_get_functiondef('private.draw_chance_card(text)'::regprocedure) INTO v_draw;
  IF position('ORDER BY CASE tier' in v_draw)=0 THEN
    RAISE EXCEPTION '抽選順位の既存箇所が見つかりません。未変更です';
  END IF;
  v_draw := regexp_replace(
    v_draw,
    'ORDER BY CASE tier[[:space:]]+WHEN ''大当たり'' THEN 1 WHEN ''中当たり'' THEN 2[[:space:]]+WHEN ''小当たり'' THEN 3 WHEN ''ハズレ'' THEN 4 ELSE 5 END[[:space:]]+LIMIT 1;',
    'ORDER BY cumulative ASC LIMIT 1;'
  );
  IF position('ORDER BY cumulative ASC LIMIT 1' in v_draw)=0 THEN
    RAISE EXCEPTION '抽選確率境界の昇順選択に修正できませんでした';
  END IF;
  EXECUTE v_draw;
END
$migration$;
