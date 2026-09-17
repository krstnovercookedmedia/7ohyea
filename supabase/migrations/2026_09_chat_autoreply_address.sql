do $$
declare
  v_old text;
  v_new text := 'Thanks for reaching out! 🌿 A team member will get back to you as soon as possible, usually within a few hours. For anything urgent, email 7ohyea@gmail.com.';
  v_hits int;
begin
  select value into v_old from public.site_content where key = 'chat_autoreply_message';

  if v_old is null then
    raise notice 'chat_autoreply_message: no stored row, the code default already applies. Nothing to do.';
    return;
  end if;

  if position('marketing7ohyea@gmail.com' in v_old) = 0 then
    raise notice 'chat_autoreply_message: does not contain the old address. Left alone: %', left(v_old, 120);
    return;
  end if;

  update public.site_content
     set value = replace(value, 'marketing7ohyea@gmail.com', '7ohyea@gmail.com')
   where key = 'chat_autoreply_message';

  select count(*) into v_hits
    from public.site_content
   where value like '%marketing7ohyea@gmail.com%';

  if v_hits > 0 then
    raise exception 'still % site_content row(s) naming the old address', v_hits;
  end if;

  raise notice 'chat_autoreply_message repaired.';
  raise notice 'now: %', (select value from public.site_content where key = 'chat_autoreply_message');
  raise notice 'code default for comparison: %', v_new;
end $$;

do $$
declare r record;
begin
  for r in
    select key, left(value, 160) as snippet
      from public.site_content
     where value like '%marketing7ohyea%'
        or value like '%@gmail.com%' and value not like '%7ohyea@gmail.com%'
  loop
    raise notice 'REVIEW %: %', r.key, r.snippet;
  end loop;
end $$;
