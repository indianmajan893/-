DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef('private.draw_chance_card(text)'::regprocedure)
  INTO v_definition;

  IF position('''大外れ''' in v_definition)=0 THEN
    RAISE EXCEPTION '抽選関数に旧カード名が見つかりません。変更を中止しました';
  END IF;

  v_definition := replace(v_definition, '''大外れ''', '''道連れ''');

  IF position('''道連れ''' in v_definition)=0
     OR position('''大外れ''' in v_definition)>0 THEN
    RAISE EXCEPTION '抽選関数のカード名を統一できません。変更を中止しました';
  END IF;

  EXECUTE v_definition;
END
$migration$;

ALTER TABLE public.rooms
  ALTER COLUMN chance_probabilities
  SET DEFAULT '{"超大当たり":1,"大当たり":9,"中当たり":40,"小当たり":40,"ハズレ":9,"道連れ":1}'::jsonb;

ALTER TABLE public.rooms
  ALTER COLUMN chance_card_settings
  SET DEFAULT '{"追い風":true,"倍プッシュ":true,"祝儀袋":true,"下剋上":true,"親の威光":true,"門前清":true,"ツモ神":true,"鉄壁":true,"全員祝福":true,"大荒れ":true,"超大当たり":true,"大当たり":true,"ハズレ":true,"道連れ":true}'::jsonb;

UPDATE public.rooms
SET chance_probabilities =
  CASE
    WHEN chance_probabilities ? '道連れ' THEN chance_probabilities - '大外れ'
    ELSE jsonb_set(chance_probabilities - '大外れ','{道連れ}',chance_probabilities->'大外れ',true)
  END
WHERE chance_probabilities ? '大外れ';

UPDATE public.rooms
SET chance_card_settings =
  CASE
    WHEN chance_card_settings ? '道連れ' THEN chance_card_settings - '大外れ'
    ELSE jsonb_set(chance_card_settings - '大外れ','{道連れ}',chance_card_settings->'大外れ',true)
  END
WHERE chance_card_settings ? '大外れ';

UPDATE public.player_rule_presets
SET rules = jsonb_set(
  rules,
  '{chanceProbabilities}',
  CASE
    WHEN coalesce(rules->'chanceProbabilities','{}'::jsonb) ? '道連れ'
      THEN (rules->'chanceProbabilities') - '大外れ'
    ELSE jsonb_set(
      (rules->'chanceProbabilities') - '大外れ',
      '{道連れ}',
      rules #> '{chanceProbabilities,大外れ}',
      true
    )
  END,
  true
)
WHERE rules #> '{chanceProbabilities}' ? '大外れ';

UPDATE public.player_rule_presets
SET rules = jsonb_set(
  rules,
  '{chanceCards}',
  CASE
    WHEN coalesce(rules->'chanceCards','{}'::jsonb) ? '道連れ'
      THEN (rules->'chanceCards') - '大外れ'
    ELSE jsonb_set(
      (rules->'chanceCards') - '大外れ',
      '{道連れ}',
      rules #> '{chanceCards,大外れ}',
      true
    )
  END,
  true
)
WHERE rules #> '{chanceCards}' ? '大外れ';
