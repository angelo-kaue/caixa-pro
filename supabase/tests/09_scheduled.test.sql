-- Lançamentos programados: o saldo só conta o que tem data até hoje.
do $$
declare
  ua uuid := '00000000-0000-0000-0000-000000009901';
  ub uuid := '00000000-0000-0000-0000-000000009902';
  ws uuid; s jsonb;
  d date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into auth.users (id, email) values (ua, 'a9@test'), (ub, 'b9@test');
  perform test.login(ua);
  ws := public.create_workspace('personal', 'Programados', 100000);
  insert into public.transactions (workspace_id, kind, amount_cents, description, occurred_on) values
    (ws, 'income', 50000, 'Salário', d - 3),
    (ws, 'expense', 2000, 'Hoje', d),
    (ws, 'expense', 3000, 'Amanhã', d + 1),
    (ws, 'income', 10000, 'Pix futuro', d + 5),
    (ws, 'expense', 7000, 'Mês que vem', d + 40);

  s := public.workspace_summary(ws, d - 10, d + 10, d);
  perform test.check('o saldo só desconta o que tem data até hoje',
    (s->>'balance_cents')::bigint = 100000 + 50000 - 2000);
  perform test.check('programados no total: despesas, receitas e quantidade',
    (s->>'upcoming_expense_cents')::bigint = 10000 and (s->>'upcoming_income_cents')::bigint = 10000 and (s->>'upcoming_count')::int = 3);
  perform test.check('os totais do período continuam incluindo o programado, e informam quanto dele é futuro',
    (s->>'expense_cents')::bigint = 5000 and (s->>'income_cents')::bigint = 60000
    and (s->>'scheduled_expense_cents')::bigint = 3000 and (s->>'scheduled_income_cents')::bigint = 10000);
  perform test.check('categorias seguem somando o período inteiro',
    (select sum((e->>'total_cents')::bigint) from jsonb_array_elements(s->'categories') e where e->>'kind' = 'expense') = 5000);

  s := public.workspace_summary(ws, d - 10, d + 10, d + 1);
  perform test.check('no dia seguinte, o gasto de amanhã entra no saldo',
    (s->>'balance_cents')::bigint = 100000 + 50000 - 2000 - 3000
    and (s->>'upcoming_expense_cents')::bigint = 7000 and (s->>'upcoming_count')::int = 2);

  s := public.workspace_summary(ws, d - 10, d + 10, d + 41);
  perform test.check('depois da última data, não sobra nada programado e tudo está no saldo',
    (s->>'balance_cents')::bigint = 100000 + 50000 + 10000 - 2000 - 3000 - 7000 and (s->>'upcoming_count')::int = 0);

  s := public.workspace_summary(ws, d - 10, d + 10);
  perform test.check('sem informar o dia, usa a data de Brasília',
    (s->>'balance_cents')::bigint = 100000 + 50000 - 2000 and (s->>'upcoming_count')::int = 3);

  -- período 100% futuro: tudo é programado
  s := public.workspace_summary(ws, d + 30, d + 60, d);
  perform test.check('mês futuro mostra o programado como total e programado',
    (s->>'expense_cents')::bigint = 7000 and (s->>'scheduled_expense_cents')::bigint = 7000);
  perform test.logout();

  -- isolamento continua valendo
  perform test.login(ub);
  perform test.fails(format($f$ select public.workspace_summary(%L, %L, %L, %L) $f$, ws, d, d, d), 'FORBIDDEN');
  perform test.logout();
  execute 'set local role anon';
  perform test.fails(format($f$ select public.workspace_summary(%L, %L, %L, %L) $f$, ws, d, d, d), 'permission denied');
  perform test.logout();
end $$;
