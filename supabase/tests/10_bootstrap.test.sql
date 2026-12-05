-- Carga inicial do app (app_bootstrap): traz tudo do próprio usuário e nada do alheio.
do $$
declare
  ua uuid := '00000000-0000-0000-0000-000000001001';
  ub uuid := '00000000-0000-0000-0000-000000001002';
  uc uuid := '00000000-0000-0000-0000-000000001003';
  ws_a uuid; ws_b uuid; r jsonb; cat_id uuid;
begin
  insert into auth.users (id, email) values (ua, 'a10@test'), (ub, 'b10@test'), (uc, 'c10@test');

  perform test.login(ua);
  ws_a := public.create_workspace('personal', 'Espaço A', 12345);
  select id into cat_id from public.categories where workspace_id = ws_a and name = 'Transporte';
  insert into public.category_rules (workspace_id, keyword, category_id) values (ws_a, 'uber', cat_id);
  r := public.app_bootstrap();
  perform test.check('traz o espaço de trabalho do usuário',
    (r->'workspace'->>'id')::uuid = ws_a and r->'workspace'->>'type' = 'personal' and (r->'workspace'->>'initial_balance_cents')::bigint = 12345 and r->'workspace'->>'name' = 'Espaço A');
  perform test.check('traz o plano e a assinatura', r->>'plan' = 'free' and r->'subscription'->>'plan_id' = 'free' and r->'subscription'->>'status' = 'active'
    and (r->'subscription'->>'cancel_at_period_end')::boolean = false);
  perform test.check('traz as categorias em ordem de nome, com os campos que o app usa',
    jsonb_array_length(r->'categories') > 5
    and (r->'categories'->0) ?& array['id', 'name', 'kind', 'is_system']
    and (select array_agg(e->>'name' order by ord) from jsonb_array_elements(r->'categories') with ordinality as t(e, ord))
      = (select array_agg(name order by name) from public.categories where workspace_id = ws_a));
  perform test.check('traz as regras aprendidas', jsonb_array_length(r->'rules') = 1 and r->'rules'->0->>'keyword' = 'uber' and (r->'rules'->0->>'category_id')::uuid = cat_id);
  perform test.logout();

  -- o plano Pro aparece na carga
  update public.subscriptions set plan_id = 'pro' where workspace_id = ws_a;
  perform test.login(ua);
  perform test.check('plano Pro aparece', public.app_bootstrap()->>'plan' = 'pro');
  perform test.logout();

  -- outro usuário só vê o que é dele
  perform test.login(ub);
  ws_b := public.create_workspace('business', 'Empresa B', 0);
  r := public.app_bootstrap();
  perform test.check('B vê só o próprio espaço e nenhuma regra de A',
    (r->'workspace'->>'id')::uuid = ws_b and r->'workspace'->>'type' = 'business' and jsonb_array_length(r->'rules') = 0
    and not exists (select 1 from jsonb_array_elements(r->'categories') e where (e->>'id')::uuid in (select id from public.categories where workspace_id = ws_a)));
  perform test.logout();

  -- quem ainda não criou o espaço recebe workspace nulo (o app leva ao cadastro inicial)
  perform test.login(uc);
  r := public.app_bootstrap();
  perform test.check('sem espaço: workspace nulo', r->'workspace' = 'null'::jsonb and not (r ? 'plan'));
  perform test.logout();

  execute 'set local role anon';
  perform test.fails('select public.app_bootstrap()', 'permission denied');
  perform test.logout();
end $$;
