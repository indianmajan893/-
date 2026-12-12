DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'private.set_game_chance_settings(text,boolean,boolean,jsonb,jsonb)'::regprocedure
  ) INTO v_definition;

  IF position('''超大当たり'',''大当たり'',''ハズレ'',''大外れ''' in v_definition)=0
     OR position('''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''大外れ''' in v_definition)=0 THEN
    RAISE EXCEPTION '想定した旧カード名の検証条件が見つかりません。変更を中止しました';
  END IF;

  v_definition := replace(
    v_definition,
    '''超大当たり'',''大当たり'',''ハズレ'',''大外れ''',
    '''超大当たり'',''大当たり'',''ハズレ'',''道連れ'''
  );
  v_definition := replace(
    v_definition,
    '''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''大外れ''',
    '''超大当たり'',''大当たり'',''中当たり'',''小当たり'',''ハズレ'',''道連れ'''
  );

  IF position('''道連れ''' in v_definition)=0
     OR position('''大外れ''' in v_definition)>0 THEN
    RAISE EXCEPTION '新カード名の検証条件へ更新できません。変更を中止しました';
  END IF;

  EXECUTE v_definition;
END
$migration$;
