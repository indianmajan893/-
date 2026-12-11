create or replace function private.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'チャンスカードは次局開始時に自動で使用されるため、使用時期の指定・取り消しはできません';
end;
$function$;
