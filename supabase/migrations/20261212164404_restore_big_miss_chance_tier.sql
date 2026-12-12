DO $migration$
DECLARE
  v_draw text;
  v_settings text;
  v_old_card_tier text := '(''道連れ'',''道連れ'',''引いた本人−8,000点／他の2人も各−4,000点！'',''💀'')';
  v_new_card_tier text := '(''道連れ'',''大外れ'',''引いた本人−8,000点／他の2人も各−4,000点！'',''💀'')';
  v_old_probability_keys text := '''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''道連れ''';
  v_new_probability_keys text := '''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''大外れ''';
  v_old_rows integer;
BEGIN
  SELECT pg_get_functiondef('private.draw_chance_card(text)'::regprocedure) INTO v_draw;
  v_old_rows := (length(v_draw) - length(replace(v_draw, v_old_card_tier, ''))) / length(v_old_card_tier);
  IF v_old_rows <> 3 OR position('WHEN ''道連れ'' THEN 6' in v_draw) = 0 THEN
    RAISE EXCEPTION '抽選関数の道連れ card tier 定義が想定と異なります。更新を中止しました';
  END IF;

  v_draw := replace(v_draw, v_old_card_tier, v_new_card_tier);
  v_draw := replace(v_draw, 'WHEN ''道連れ'' THEN 6', 'WHEN ''大外れ'' THEN 6');
  IF position(v_new_card_tier in v_draw) = 0
     OR position(v_old_card_tier in v_draw) > 0
     OR position('WHEN ''道連れ'' THEN 6' in v_draw) > 0 THEN
    RAISE EXCEPTION '抽選関数の道連れ tier を大外れに戻せませんでした';
  END IF;
  EXECUTE v_draw;

  SELECT pg_get_functiondef('private.set_game_chance_settings(text,boolean,boolean,jsonb,jsonb)'::regprocedure)
  INTO v_settings;
  IF position(v_old_probability_keys in v_settings) = 0 THEN
    RAISE EXCEPTION '確率キーの道連れ tier が想定と異なります。更新を中止しました';
  END IF;
  v_settings := replace(v_settings, v_old_probability_keys, v_new_probability_keys);
  IF position(v_new_probability_keys in v_settings) = 0 THEN
    RAISE EXCEPTION '確率キーを大外れに戻せませんでした';
  END IF;
  EXECUTE v_settings;
END
$migration$;

ALTER TABLE public.rooms
  ALTER COLUMN chance_probabilities
  SET DEFAULT '{"超大当たり":1,"大当たり":9,"中当たり":40,"小当たり":40,"ハズレ":9,"大外れ":1}'::jsonb;

UPDATE public.rooms
SET chance_probabilities = jsonb_set(
  coalesce(chance_probabilities, '{}'::jsonb) - '道連れ' - '大外れ',
  '{大外れ}',
  coalesce(chance_probabilities->'道連れ', chance_probabilities->'大外れ', '0'::jsonb),
  true
)
WHERE coalesce(chance_probabilities, '{}'::jsonb) ? '道連れ'
   OR coalesce(chance_probabilities, '{}'::jsonb) ? '大外れ';

UPDATE public.player_rule_presets
SET rules = jsonb_set(
  rules,
  '{chanceProbabilities}',
  (coalesce(rules->'chanceProbabilities', '{}'::jsonb) - '道連れ' - '大外れ')
  || jsonb_build_object(
    '大外れ',
    coalesce(
      rules #> '{chanceProbabilities,道連れ}',
      rules #> '{chanceProbabilities,大外れ}',
      '0'::jsonb
    )
  ),
  true
)
WHERE coalesce(rules->'chanceProbabilities', '{}'::jsonb) ? '道連れ'
   OR coalesce(rules->'chanceProbabilities', '{}'::jsonb) ? '大外れ';

-- 道連れ remains the stable card identifier in chance_card_settings and rules.chanceCards.
-- Only the rarity/probability tier key is changed back to 大外れ.
