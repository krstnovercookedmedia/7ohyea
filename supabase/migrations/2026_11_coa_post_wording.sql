do $$
declare
  changed integer;
  leftover integer;
begin
  update public.blog_posts
     set body = replace(
                  replace(body, 'relaxation-associated strains', 'earthy, herbal profiles'),
                  'citrusy, mood-lifting profiles', 'citrusy profiles'),
         updated_at = now()
   where id = 'how-to-read-coa'
     and (body like '%relaxation-associated strains%'
          or body like '%citrusy, mood-lifting profiles%');
  get diagnostics changed = row_count;
  raise notice 'how-to-read-coa: % row(s) changed', changed;

  select count(*) into leftover
    from public.blog_posts
   where id = 'how-to-read-coa'
     and (body ilike '%mood-lifting%' or body ilike '%relaxation-associated%'
          or coalesce(excerpt, '') ilike '%mood-lifting%'
          or coalesce(excerpt, '') ilike '%relaxation-associated%');
  if leftover > 0 then
    raise exception 'how-to-read-coa still contains mood-lifting or relaxation-associated wording; nothing was committed';
  end if;
end
$$;
