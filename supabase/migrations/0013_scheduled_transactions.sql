-- CaixaPro 0013: lançamentos programados (data futura).
-- O saldo passa a contar só o que tem data até HOJE. Um gasto lançado para amanhã (ou para o mês que vem) entra no saldo
-- no dia dele. Os totais do período continuam incluindo o programado (para categorias e orçamentos fecharem), e o resumo
-- devolve também quanto desse total ainda é futuro e quanto há programado no total.
-- "Hoje" vem do aparelho (p_today); sem ele, usa a data de Brasília.

drop function public.workspace_summary(uuid, date, date);

create function public.workspace_summary(p_workspace uuid, p_from date, p_to date, p_today date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Sao_Paulo')::date);
  v_cutoff date;
  v_from date;
  v_initial bigint;
  v_done_income bigint;
  v_done_expense bigint;
  v_up_income bigint;
  v_up_expense bigint;
  v_up_count int;
  v_income bigint := 0;
  v_expense bigint := 0;
  v_sched_income bigint := 0;
  v_sched_expense bigint := 0;
  v_cats jsonb := '[]'::jsonb;
begin
  if not public.is_workspace_member(p_workspace) then
    raise exception 'FORBIDDEN';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'INVALID_PERIOD';
  end if;

  select w.initial_balance_cents into v_initial from public.workspaces w where w.id = p_workspace;

  -- Saldo: tudo até hoje (inclusive o que está fora da janela de histórico do plano, que fica preservado).
  select coalesce(sum(t.amount_cents) filter (where t.kind = 'income' and t.occurred_on <= v_today), 0),
         coalesce(sum(t.amount_cents) filter (where t.kind = 'expense' and t.occurred_on <= v_today), 0),
         coalesce(sum(t.amount_cents) filter (where t.kind = 'income' and t.occurred_on > v_today), 0),
         coalesce(sum(t.amount_cents) filter (where t.kind = 'expense' and t.occurred_on > v_today), 0),
         count(*) filter (where t.occurred_on > v_today)
    into v_done_income, v_done_expense, v_up_income, v_up_expense, v_up_count
  from public.transactions t where t.workspace_id = p_workspace;

  v_cutoff := public.history_cutoff(p_workspace);
  v_from := greatest(p_from, coalesce(v_cutoff, p_from));

  if v_from <= p_to then
    select coalesce(sum(t.amount_cents) filter (where t.kind = 'income'), 0),
           coalesce(sum(t.amount_cents) filter (where t.kind = 'expense'), 0),
           coalesce(sum(t.amount_cents) filter (where t.kind = 'income' and t.occurred_on > v_today), 0),
           coalesce(sum(t.amount_cents) filter (where t.kind = 'expense' and t.occurred_on > v_today), 0)
      into v_income, v_expense, v_sched_income, v_sched_expense
    from public.transactions t
    where t.workspace_id = p_workspace and t.occurred_on between v_from and p_to;

    select coalesce(jsonb_agg(row_to_json(c) order by c.total_cents desc), '[]'::jsonb) into v_cats
    from (
      select t.category_id, cat.name, t.kind::text as kind, sum(t.amount_cents)::bigint as total_cents, count(*)::int as count
      from public.transactions t
      left join public.categories cat on cat.id = t.category_id and cat.workspace_id = t.workspace_id
      where t.workspace_id = p_workspace and t.occurred_on between v_from and p_to
      group by t.category_id, cat.name, t.kind
    ) c;
  end if;

  return jsonb_build_object(
    'balance_cents', v_initial + v_done_income - v_done_expense,
    'income_cents', v_income,
    'expense_cents', v_expense,
    'scheduled_income_cents', v_sched_income,
    'scheduled_expense_cents', v_sched_expense,
    'upcoming_income_cents', v_up_income,
    'upcoming_expense_cents', v_up_expense,
    'upcoming_count', v_up_count,
    'effective_from', v_from,
    'categories', v_cats
  );
end;
$$;

revoke all on function public.workspace_summary(uuid, date, date, date) from public, anon;
grant execute on function public.workspace_summary(uuid, date, date, date) to authenticated;
