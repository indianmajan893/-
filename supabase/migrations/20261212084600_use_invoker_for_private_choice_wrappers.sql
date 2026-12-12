create or replace function public.set_chance_card_use(p_code text, p_use boolean)
returns jsonb
language sql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select private.set_chance_card_use(p_code,p_use);
$function$;

create or replace function public.get_chance_card_use_choice(p_code text)
returns jsonb
language sql
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
  select private.get_chance_card_use_choice(p_code);
$function$;

grant usage on schema private to authenticated;
grant execute on function private.set_chance_card_use(text,boolean) to authenticated;
grant execute on function private.get_chance_card_use_choice(text) to authenticated;
revoke all on function public.set_chance_card_use(text,boolean) from public, anon;
revoke all on function public.get_chance_card_use_choice(text) from public, anon;
grant execute on function public.set_chance_card_use(text,boolean) to authenticated;
grant execute on function public.get_chance_card_use_choice(text) to authenticated;
