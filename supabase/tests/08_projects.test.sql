-- Testes de Projetos: isolamento, travas, candidatos a duplicidade, lançamento/vínculo, limites do Free e LGPD.
do $$
declare
  pa uuid := '00000000-0000-0000-0000-000000008801';
  pb uuid := '00000000-0000-0000-0000-000000008802';
  pc uuid := '00000000-0000-0000-0000-000000008803';
  ws_a uuid; ws_b uuid; ws_c uuid;
  proj uuid; proj_c uuid; proj_b uuid; proj_b2 uuid; proj_b3 uuid;
  e1 uuid; e2 uuid; e3 uuid; e4 uuid; ec1 uuid; ec2 uuid;
  tx1 uuid; tx2 uuid; tx3 uuid;
  r jsonb; n int; x jsonb;
  v_m date := date_trunc('month', current_date)::date;
  last_month date := (date_trunc('month', current_date) - interval '15 days')::date;
begin
  insert into auth.users (id, email) values (pa, 'a8@test'), (pb, 'b8@test'), (pc, 'c8@test');

  ------------------------------------------------------------ preparação (dono A)
  perform test.login(pa);
  ws_a := public.create_workspace('personal', 'Espaço A', 0);
  insert into public.transactions (workspace_id, kind, amount_cents, description, occurred_on)
    values (ws_a, 'expense', 4590, 'PADARIA SAO JOSE', current_date - 1) returning id into tx1;
  insert into public.transactions (workspace_id, kind, amount_cents, description, occurred_on)
    values (ws_a, 'income', 12000, 'Pix recebido', current_date) returning id into tx2;
  insert into public.transactions (workspace_id, kind, amount_cents, description, occurred_on)
    values (ws_a, 'expense', 1000, 'Cafe', current_date - 9) returning id into tx3;

  insert into public.projects (workspace_id, name, budget_cents) values (ws_a, 'Viagem', 100000) returning id into proj;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj, ws_a, current_date - 2, 'Padaria', 4590) returning id into e1;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj, ws_a, current_date, 'Padaria de novo', 4590) returning id into e2;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj, ws_a, current_date, 'Hotel', 12000) returning id into e3;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj, ws_a, current_date - 10, 'Cafe da estrada', 1000) returning id into e4;

  perform test.check('projeto novo nasce aberto e gastos pendentes',
    (select status from public.projects where id = proj) = 'open'
    and (select count(*) from public.project_entries where project_id = proj and launch_state = 'pending') = 4);
  perform test.check('gastos do projeto NÃO entram no extrato',
    (select count(*) from public.transactions where workspace_id = ws_a) = 3);

  x := (select to_jsonb(o) from public.projects_overview(ws_a) o limit 1);
  perform test.check('resumo soma os gastos', (x->>'total_cents')::bigint = 22180 and (x->>'entries_count')::int = 4 and (x->>'pending_count')::int = 4);

  ------------------------------------------------------------ candidatos a duplicidade
  select count(*) into n from public.project_launch_candidates(proj);
  perform test.check('candidatos: e1 e e2 casam com a padaria, e4 com o café, e3 (receita não conta) não casa', n = 3);
  perform test.check('candidato de e4 é o café, 1 dia de diferença',
    exists (select 1 from public.project_launch_candidates(proj) c where c.entry_id = e4 and c.tx_id = tx3 and c.day_diff = 1));
  perform test.check('receita nunca é candidata', not exists (select 1 from public.project_launch_candidates(proj) c where c.tx_id = tx2));

  ------------------------------------------------------------ isolamento e travas
  perform test.fails(format($f$ update public.projects set status = 'closed', closed_on = current_date where id = %L $f$, proj), 'permission denied');
  perform test.fails(format($f$ update public.project_entries set launch_state = 'launched' where id = %L $f$, e1), 'permission denied');
  perform test.fails(format($f$ update public.project_entries set transaction_id = %L where id = %L $f$, tx1, e1), 'permission denied');
  perform test.logout();

  perform test.login(pb);
  ws_b := public.create_workspace('personal', 'Espaço B', 0);
  perform test.check('B não vê projetos nem gastos de A',
    (select count(*) from public.projects) = 0 and (select count(*) from public.project_entries) = 0
    and (select count(*) from public.projects_overview(ws_a)) = 0);
  perform test.fails(format($f$ insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (%L, %L, current_date, 'intruso', 100) $f$, proj, ws_a), 'FORBIDDEN');
  perform test.fails(format($f$ select * from public.project_launch_candidates(%L) $f$, proj), 'FORBIDDEN');
  perform test.fails(format($f$ select public.launch_project_entries(%L, '[]'::jsonb, true) $f$, proj), 'FORBIDDEN');
  perform test.fails(format($f$ select public.reopen_project(%L) $f$, proj), 'FORBIDDEN');
  -- plano Free: no máximo 2 projetos EM ANDAMENTO (encerrados não contam; reabrir exige vaga)
  insert into public.projects (workspace_id, name) values (ws_b, 'P1') returning id into proj_b;
  insert into public.projects (workspace_id, name) values (ws_b, 'P2') returning id into proj_b2;
  perform test.fails(format($f$ insert into public.projects (workspace_id, name) values (%L, 'P3') $f$, ws_b), 'PROJECT_ACTIVE_LIMIT_REACHED');
  perform public.launch_project_entries(proj_b2, '[]'::jsonb, true);
  insert into public.projects (workspace_id, name) values (ws_b, 'P3') returning id into proj_b3;
  perform test.check('encerrar um projeto libera vaga no Free', (select count(*) from public.projects where workspace_id = ws_b and status = 'open') = 2);
  perform test.fails(format($f$ select public.reopen_project(%L) $f$, proj_b2), 'PROJECT_ACTIVE_LIMIT_REACHED');
  delete from public.projects where id = proj_b3;
  perform public.reopen_project(proj_b2);
  perform test.check('com vaga, reabrir funciona', (select status from public.projects where id = proj_b2) = 'open');
  perform test.logout();

  -- plano Pro: sem limite de projetos em andamento; teto anti-abuso de 200 por espaço
  update public.subscriptions set plan_id = 'pro' where workspace_id = ws_b;
  perform test.login(pb);
  for n in 3..200 loop
    insert into public.projects (workspace_id, name) values (ws_b, 'P' || n);
  end loop;
  perform test.check('Pro mantém muitos projetos em andamento', (select count(*) from public.projects where workspace_id = ws_b and status = 'open') = 200);
  perform test.fails(format($f$ insert into public.projects (workspace_id, name) values (%L, 'P201') $f$, ws_b), 'PROJECT_LIMIT_REACHED');
  -- depois de um downgrade, os projetos existentes ficam, mas não cria nem reabre outro
  perform test.logout();
  update public.subscriptions set plan_id = 'free' where workspace_id = ws_b;
  perform test.login(pb);
  perform test.check('downgrade não apaga projetos', (select count(*) from public.projects where workspace_id = ws_b) = 200);
  delete from public.projects where workspace_id = ws_b and name not in ('P1', 'P2');
  perform test.fails(format($f$ insert into public.projects (workspace_id, name) values (%L, 'Novo') $f$, ws_b), 'PROJECT_ACTIVE_LIMIT_REACHED');
  perform test.logout();

  ------------------------------------------------------------ lançar, vincular e pular
  perform test.login(pa);
  r := public.launch_project_entries(proj, jsonb_build_array(
    jsonb_build_object('entry_id', e1, 'action', 'link', 'transaction_id', tx1),
    jsonb_build_object('entry_id', e2, 'action', 'launch', 'payment_method', 'pix'),
    jsonb_build_object('entry_id', e3, 'action', 'launch'),
    jsonb_build_object('entry_id', e4, 'action', 'skip')), true);
  perform test.check('resumo: 2 lançados, 1 vinculado, 1 pulado, nada falhou, projeto encerrado',
    (r->>'launched')::int = 2 and (r->>'linked')::int = 1 and (r->>'skipped')::int = 1 and jsonb_array_length(r->'failed') = 0 and (r->>'closed')::boolean);
  perform test.check('vincular NÃO cria lançamento: o extrato ganhou só 2 despesas (de 3 para 5 lançamentos)',
    (select count(*) from public.transactions where workspace_id = ws_a) = 5);
  perform test.check('despesa lançada tem valor, data, forma de pagamento e chave fixa',
    exists (select 1 from public.transactions t where t.idempotency_key = md5('caixapro:project-entry:' || e2::text)::uuid
            and t.amount_cents = 4590 and t.kind = 'expense' and t.occurred_on = current_date and t.payment_method = 'pix' and t.description = 'Padaria de novo'));
  perform test.check('estados dos gastos',
    (select launch_state from public.project_entries where id = e1) = 'linked' and (select transaction_id from public.project_entries where id = e1) = tx1
    and (select launch_state from public.project_entries where id = e2) = 'launched'
    and (select launch_state from public.project_entries where id = e4) = 'skipped');
  perform test.check('projeto encerrado com a data de hoje',
    (select status from public.projects where id = proj) = 'closed' and (select closed_on from public.projects where id = proj) = current_date);
  x := (select to_jsonb(o) from public.projects_overview(ws_a) o limit 1);
  perform test.check('o total do projeto continua somando tudo (inclusive vinculado e pulado)', (x->>'total_cents')::bigint = 22180 and (x->>'pending_count')::int = 0);

  -- repetir a chamada não duplica nada
  r := public.launch_project_entries(proj, jsonb_build_array(
    jsonb_build_object('entry_id', e2, 'action', 'launch'), jsonb_build_object('entry_id', e3, 'action', 'launch')), false);
  perform test.check('repetir é seguro: nada novo e o extrato não muda',
    (r->>'launched')::int = 0 and (select count(*) from public.transactions where workspace_id = ws_a) = 5);

  ------------------------------------------------------------ edição travada
  perform test.fails(format($f$ update public.project_entries set amount_cents = 1 where id = %L $f$, e2), 'ENTRY_LOCKED');
  perform test.fails(format($f$ insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (%L, %L, current_date, 'tarde demais', 100) $f$, proj, ws_a), 'PROJECT_CLOSED');
  perform public.reopen_project(proj);
  perform test.check('reabrir volta a aceitar gastos',
    (select status from public.projects where id = proj) = 'open' and (select closed_on from public.projects where id = proj) is null);
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj, ws_a, current_date, 'Gasto novo', 777);

  ------------------------------------------------------------ vínculo inválido não derruba o resto
  select id into e1 from public.project_entries where project_id = proj and description = 'Gasto novo';
  r := public.launch_project_entries(proj, jsonb_build_array(
    jsonb_build_object('entry_id', e1, 'action', 'link', 'transaction_id', tx2)), true);
  perform test.check('vincular a uma receita é recusado e o gasto continua pendente; projeto não encerra',
    jsonb_array_length(r->'failed') = 1 and r->'failed'->0->>'reason' = 'LINK_INVALID' and not (r->>'closed')::boolean
    and (select launch_state from public.project_entries where id = e1) = 'pending');
  r := public.launch_project_entries(proj, jsonb_build_array(
    jsonb_build_object('entry_id', e1, 'action', 'link', 'transaction_id', tx1)), false);
  perform test.check('um lançamento do extrato não pode ficar vinculado a dois gastos', r->'failed'->0->>'reason' = 'LINK_INVALID');
  r := public.launch_project_entries(proj, jsonb_build_array(jsonb_build_object('entry_id', e1, 'action', 'bogus')), false);
  perform test.check('ação desconhecida falha sem quebrar a chamada', jsonb_array_length(r->'failed') = 1);
  -- só encerrar (sem lançar): gasto pendente continua pendente e pode ser lançado depois
  r := public.launch_project_entries(proj, '[]'::jsonb, true);
  perform test.check('só encerrar mantém pendentes', (r->>'closed')::boolean and (select launch_state from public.project_entries where id = e1) = 'pending');
  r := public.launch_project_entries(proj, jsonb_build_array(jsonb_build_object('entry_id', e1, 'action', 'launch')), false);
  perform test.check('projeto encerrado ainda permite lançar pendentes', (r->>'launched')::int = 1);

  ------------------------------------------------------------ exportação e exclusão
  x := public.export_my_data();
  perform test.check('a exportação (LGPD) inclui projetos e gastos',
    jsonb_array_length(x->'projects') = 1 and x->'projects'->0->>'name' = 'Viagem' and jsonb_array_length(x->'projects'->0->'entries') = 5
    and position('P1' in x::text) = 0);
  select count(*) into n from public.transactions where workspace_id = ws_a;
  delete from public.projects where id = proj;
  perform test.check('excluir o projeto apaga os gastos mas não mexe no extrato',
    (select count(*) from public.project_entries where project_id = proj) = 0 and (select count(*) from public.transactions where workspace_id = ws_a) = n);
  perform test.logout();

  ------------------------------------------------------------ limites do plano Free valem ao lançar
  perform test.login(pc);
  ws_c := public.create_workspace('personal', 'Espaço C', 0);
  for n in 1..100 loop
    insert into public.transactions (workspace_id, kind, amount_cents, description, occurred_on) values (ws_c, 'expense', 100 + n, 'Gasto ' || n, v_m);
  end loop;
  insert into public.projects (workspace_id, name) values (ws_c, 'Obra') returning id into proj_c;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj_c, ws_c, v_m, 'Cimento', 5000) returning id into ec1;
  insert into public.project_entries (project_id, workspace_id, occurred_on, description, amount_cents) values (proj_c, ws_c, last_month, 'Areia', 3000) returning id into ec2;
  r := public.launch_project_entries(proj_c, jsonb_build_array(
    jsonb_build_object('entry_id', ec1, 'action', 'launch'), jsonb_build_object('entry_id', ec2, 'action', 'launch')), true);
  perform test.check('no Free, o que passa do limite do mês falha, o resto entra, e o projeto não encerra',
    (r->>'launched')::int = 1 and jsonb_array_length(r->'failed') = 1 and r->'failed'->0->>'reason' = 'MONTHLY_LIMIT_REACHED'
    and r->'failed'->0->>'entry_id' = ec1::text and not (r->>'closed')::boolean
    and (select launch_state from public.project_entries where id = ec1) = 'pending'
    and (select launch_state from public.project_entries where id = ec2) = 'launched');
  insert into public.projects (workspace_id, name) values (ws_c, 'Viagem');
  perform test.fails(format($f$ insert into public.projects (workspace_id, name) values (%L, 'Terceiro') $f$, ws_c), 'PROJECT_ACTIVE_LIMIT_REACHED');
  perform test.logout();

  ------------------------------------------------------------ visitante anônimo
  execute 'set local role anon';
  perform test.fails($f$ select * from public.projects_overview('00000000-0000-0000-0000-000000000001') $f$, 'permission denied');
  perform test.fails($f$ select public.reopen_project('00000000-0000-0000-0000-000000000001') $f$, 'permission denied');
  perform test.logout();
end $$;
