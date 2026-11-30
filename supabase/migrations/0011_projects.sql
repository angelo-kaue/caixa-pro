-- CaixaPro 0011: Projetos (obra, viagem, evento...).
-- Gastos de um projeto ficam numa lista própria, FORA do extrato e do saldo, até o usuário encerrar (ou lançar) e
-- revisar. Na revisão, cada gasto é comparado com o extrato (valor igual, data até 3 dias de diferença) para
-- evitar duplicidade: o usuário escolhe "lançar", "já está no extrato" (vincula, sem criar nada) ou "não lançar".

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  budget_cents bigint check (budget_cents is null or (budget_cents > 0 and budget_cents <= 99999999999)),
  status text not null default 'open' check (status in ('open', 'closed')),
  started_on date not null default current_date,
  closed_on date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  check ((status = 'closed') = (closed_on is not null))
);
create index projects_workspace_idx on public.projects (workspace_id, status, created_at desc);

create table public.project_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  workspace_id uuid not null,
  occurred_on date not null check (occurred_on >= date '2000-01-01'),
  description text not null check (char_length(btrim(description)) between 1 and 140),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 99999999999),
  -- pending: ainda não decidido | launched: virou lançamento no extrato | linked: já estava no extrato | skipped: não lançar
  launch_state text not null default 'pending' check (launch_state in ('pending', 'launched', 'linked', 'skipped')),
  transaction_id uuid references public.transactions (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);
create index project_entries_project_idx on public.project_entries (project_id, occurred_on desc, created_at desc);
-- Um lançamento do extrato só pode estar vinculado a UM gasto de projeto.
create unique index project_entries_transaction_uidx on public.project_entries (transaction_id) where transaction_id is not null;

create function public.enforce_project_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_member_when_user(new.workspace_id);
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'WORKSPACE_IMMUTABLE';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.projects p where p.workspace_id = new.workspace_id) >= 50 then
    raise exception 'PROJECT_LIMIT_REACHED';
  end if;
  return new;
end;
$$;
create trigger projects_rules before insert or update on public.projects for each row execute function public.enforce_project_rules();
create trigger projects_updated_at before update on public.projects for each row execute function public.set_updated_at();

create function public.enforce_project_entry_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  perform public.assert_member_when_user(new.workspace_id);
  if tg_op = 'UPDATE' then
    if new.workspace_id <> old.workspace_id or new.project_id <> old.project_id then
      raise exception 'WORKSPACE_IMMUTABLE';
    end if;
    -- Só o conteúdo é travado; a mudança de estado (lançar, vincular, pular) vem das funções abaixo.
    if new.occurred_on is distinct from old.occurred_on or new.description is distinct from old.description or new.amount_cents is distinct from old.amount_cents then
      if old.launch_state <> 'pending' then
        raise exception 'ENTRY_LOCKED';
      end if;
      select p.status into v_status from public.projects p where p.id = new.project_id;
      if v_status <> 'open' then
        raise exception 'PROJECT_CLOSED';
      end if;
    end if;
  else
    select p.status into v_status from public.projects p where p.id = new.project_id;
    if v_status <> 'open' then
      raise exception 'PROJECT_CLOSED';
    end if;
    if (select count(*) from public.project_entries e where e.project_id = new.project_id) >= 2000 then
      raise exception 'PROJECT_ENTRIES_LIMIT';
    end if;
  end if;
  return new;
end;
$$;
create trigger project_entries_rules before insert or update on public.project_entries for each row execute function public.enforce_project_entry_rules();
create trigger project_entries_updated_at before update on public.project_entries for each row execute function public.set_updated_at();

-- Resumo para a lista de projetos (security invoker: o RLS já limita ao próprio espaço de trabalho).
create function public.projects_overview(p_workspace uuid)
returns table (id uuid, name text, status text, budget_cents bigint, started_on date, closed_on date, total_cents bigint, entries_count bigint, pending_count bigint)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.name, p.status, p.budget_cents, p.started_on, p.closed_on,
         coalesce(sum(e.amount_cents), 0)::bigint,
         count(e.id),
         count(e.id) filter (where e.launch_state = 'pending')
  from public.projects p
  left join public.project_entries e on e.project_id = p.id
  where p.workspace_id = p_workspace
  group by p.id
  order by (p.status = 'open') desc, p.created_at desc;
$$;

-- Lançamentos do extrato que PARECEM ser o mesmo gasto de cada gasto pendente: despesa, mesmo valor, data até 3 dias de
-- diferença e ainda não vinculada a outro gasto de projeto. Ordenado do mais provável (data mais próxima) ao menos.
create function public.project_launch_candidates(p_project uuid)
returns table (entry_id uuid, tx_id uuid, tx_date date, tx_description text, tx_amount_cents bigint, day_diff integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select p.workspace_id into v_ws from public.projects p where p.id = p_project;
  if v_ws is null or not public.is_workspace_member(v_ws) then
    raise exception 'FORBIDDEN';
  end if;
  return query
  select e.id, t.id, t.occurred_on, t.description, t.amount_cents, abs(t.occurred_on - e.occurred_on)
  from public.project_entries e
  join public.transactions t
    on t.workspace_id = e.workspace_id
   and t.kind = 'expense'
   and t.amount_cents = e.amount_cents
   and t.occurred_on between e.occurred_on - 3 and e.occurred_on + 3
  where e.project_id = p_project
    and e.launch_state = 'pending'
    and not exists (select 1 from public.project_entries x where x.transaction_id = t.id)
  order by e.occurred_on, e.created_at, abs(t.occurred_on - e.occurred_on), t.created_at;
end;
$$;

-- Aplica as decisões da revisão. Cada item: {entry_id, action: launch|link|skip, transaction_id?, category_id?, payment_method?}.
-- launch cria a despesa no extrato (chave de idempotência fixa por gasto: nunca duplica, nem repetindo a chamada);
-- link vincula a um lançamento que já existe; skip marca como não lançado.
-- Cada item é independente: se um falhar (ex.: limite do plano Free), os outros seguem e o projeto só é encerrado se
-- p_close for verdadeiro E nada falhou. Devolve um resumo.
create function public.launch_project_entries(p_project uuid, p_items jsonb, p_close boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
  it jsonb;
  e public.project_entries;
  v_action text;
  v_tx uuid;
  v_key uuid;
  v_cat uuid;
  v_pay text;
  v_launched int := 0;
  v_linked int := 0;
  v_skipped int := 0;
  v_failed jsonb := '[]'::jsonb;
  v_reason text;
  v_closed boolean := false;
begin
  select * into p from public.projects where id = p_project for update;
  if not found or not public.is_workspace_member(p.workspace_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_REQUEST';
  end if;
  if jsonb_array_length(p_items) > 2000 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into e from public.project_entries
      where id = nullif(it->>'entry_id', '')::uuid and project_id = p_project and launch_state = 'pending' for update;
    if not found then
      continue; -- já decidido (ou não pertence ao projeto): ignora, assim repetir a chamada é seguro
    end if;
    v_action := it->>'action';
    begin
      if v_action = 'launch' then
        v_key := md5('caixapro:project-entry:' || e.id::text)::uuid;
        v_cat := nullif(it->>'category_id', '')::uuid;
        v_pay := nullif(it->>'payment_method', '');
        if v_pay is not null and v_pay not in ('pix', 'credit_card', 'debit_card', 'cash', 'bank_slip', 'transfer', 'other') then
          v_pay := null;
        end if;
        insert into public.transactions (workspace_id, created_by, kind, amount_cents, description, category_id, payment_method, occurred_on, idempotency_key)
        values (e.workspace_id, auth.uid(), 'expense', e.amount_cents, e.description, v_cat, v_pay, e.occurred_on, v_key)
        returning id into v_tx;
        update public.project_entries set launch_state = 'launched', transaction_id = v_tx where id = e.id;
        v_launched := v_launched + 1;
      elsif v_action = 'link' then
        v_tx := nullif(it->>'transaction_id', '')::uuid;
        if not exists (select 1 from public.transactions t where t.id = v_tx and t.workspace_id = e.workspace_id and t.kind = 'expense') then
          raise exception 'LINK_INVALID';
        end if;
        update public.project_entries set launch_state = 'linked', transaction_id = v_tx where id = e.id;
        v_linked := v_linked + 1;
      elsif v_action = 'skip' then
        update public.project_entries set launch_state = 'skipped' where id = e.id;
        v_skipped := v_skipped + 1;
      else
        raise exception 'INVALID_REQUEST';
      end if;
    exception when others then
      if sqlerrm like '%MONTHLY_LIMIT_REACHED%' then v_reason := 'MONTHLY_LIMIT_REACHED';
      elsif sqlerrm like '%HISTORY_LIMIT%' then v_reason := 'HISTORY_LIMIT';
      elsif sqlstate = '23503' then v_reason := 'INVALID_CATEGORY';
      elsif sqlerrm like '%LINK_INVALID%' or sqlstate = '23505' then v_reason := 'LINK_INVALID';
      else v_reason := 'ERROR';
      end if;
      v_failed := v_failed || jsonb_build_object('entry_id', e.id, 'reason', v_reason);
    end;
  end loop;

  if coalesce(p_close, false) and jsonb_array_length(v_failed) = 0 and p.status = 'open' then
    update public.projects set status = 'closed', closed_on = current_date where id = p_project;
    v_closed := true;
  end if;

  return jsonb_build_object('launched', v_launched, 'linked', v_linked, 'skipped', v_skipped, 'failed', v_failed, 'closed', v_closed);
end;
$$;

create function public.reopen_project(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.projects;
begin
  select * into p from public.projects where id = p_project for update;
  if not found or not public.is_workspace_member(p.workspace_id) then
    raise exception 'FORBIDDEN';
  end if;
  update public.projects set status = 'open', closed_on = null where id = p_project;
end;
$$;

------------------------------------------------------------------ RLS e privilégios
alter table public.projects enable row level security;
alter table public.project_entries enable row level security;
revoke all on public.projects, public.project_entries from anon, authenticated;
grant select, delete on public.projects, public.project_entries to authenticated;
-- status/closed_on só mudam por launch_project_entries / reopen_project; estado e vínculo do gasto, idem.
grant insert (workspace_id, name, budget_cents, started_on) on public.projects to authenticated;
grant update (name, budget_cents, started_on) on public.projects to authenticated;
grant insert (project_id, workspace_id, occurred_on, description, amount_cents) on public.project_entries to authenticated;
grant update (occurred_on, description, amount_cents) on public.project_entries to authenticated;

create policy projects_all on public.projects for all to authenticated
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy project_entries_all on public.project_entries for all to authenticated
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

revoke all on function public.enforce_project_rules() from public, anon, authenticated;
revoke all on function public.enforce_project_entry_rules() from public, anon, authenticated;
revoke all on function public.projects_overview(uuid) from public, anon;
revoke all on function public.project_launch_candidates(uuid) from public, anon;
revoke all on function public.launch_project_entries(uuid, jsonb, boolean) from public, anon;
revoke all on function public.reopen_project(uuid) from public, anon;
grant execute on function public.projects_overview(uuid) to authenticated;
grant execute on function public.project_launch_candidates(uuid) to authenticated;
grant execute on function public.launch_project_entries(uuid, jsonb, boolean) to authenticated;
grant execute on function public.reopen_project(uuid) to authenticated;

------------------------------------------------------------------ exportação LGPD inclui os projetos
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select w.id into v_ws from public.workspaces w where w.owner_id = v_uid limit 1;

  return jsonb_build_object(
    'exported_at', now(),
    'user', jsonb_build_object('id', v_uid, 'email', (select u.email from auth.users u where u.id = v_uid)),
    'workspace', (select jsonb_build_object('id', w.id, 'type', w.type, 'name', w.name, 'initial_balance_cents', w.initial_balance_cents, 'created_at', w.created_at)
                  from public.workspaces w where w.id = v_ws),
    'subscription', (select jsonb_build_object('plan', s.plan_id, 'status', s.status, 'billing_mode', s.billing_mode, 'access_until', s.access_until, 'cancel_at_period_end', s.cancel_at_period_end, 'created_at', s.created_at)
                     from public.subscriptions s where s.workspace_id = v_ws),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'kind', c.kind, 'custom', not c.is_system) order by c.kind, c.name)
                            from public.categories c where c.workspace_id = v_ws), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(jsonb_build_object('date', t.occurred_on, 'kind', t.kind, 'amount_cents', t.amount_cents, 'description', t.description,
                              'category', c.name, 'payment_method', t.payment_method, 'created_at', t.created_at) order by t.occurred_on, t.created_at)
                              from public.transactions t left join public.categories c on c.id = t.category_id and c.workspace_id = t.workspace_id
                              where t.workspace_id = v_ws), '[]'::jsonb),
    'budgets', coalesce((select jsonb_agg(jsonb_build_object('category', c.name, 'amount_cents', b.amount_cents, 'active', b.active))
                         from public.budgets b join public.categories c on c.id = b.category_id and c.workspace_id = b.workspace_id
                         where b.workspace_id = v_ws), '[]'::jsonb),
    'goals', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'target_cents', g.target_cents, 'current_cents', g.current_cents, 'target_date', g.target_date))
                       from public.goals g where g.workspace_id = v_ws), '[]'::jsonb),
    'recurring_rules', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'amount_cents', r.amount_cents, 'description', r.description, 'category', c.name,
                                 'day_of_month', r.day_of_month, 'start_on', r.start_on, 'end_on', r.end_on, 'active', r.active))
                                 from public.recurring_rules r left join public.categories c on c.id = r.category_id and c.workspace_id = r.workspace_id
                                 where r.workspace_id = v_ws), '[]'::jsonb),
    'bills', coalesce((select jsonb_agg(jsonb_build_object('kind', b.kind, 'description', b.description, 'amount_cents', b.amount_cents, 'due_on', b.due_on,
                       'status', b.status, 'paid_on', b.paid_on, 'category', c.name))
                       from public.bills b left join public.categories c on c.id = b.category_id and c.workspace_id = b.workspace_id
                       where b.workspace_id = v_ws), '[]'::jsonb),
    'classification_rules', coalesce((select jsonb_agg(jsonb_build_object('keyword', r.keyword, 'category', c.name))
                                      from public.category_rules r join public.categories c on c.id = r.category_id and c.workspace_id = r.workspace_id
                                      where r.workspace_id = v_ws), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'status', p.status, 'budget_cents', p.budget_cents, 'started_on', p.started_on, 'closed_on', p.closed_on,
                            'entries', coalesce((select jsonb_agg(jsonb_build_object('date', e.occurred_on, 'description', e.description, 'amount_cents', e.amount_cents, 'launch_state', e.launch_state)
                                                 order by e.occurred_on, e.created_at)
                                                 from public.project_entries e where e.project_id = p.id), '[]'::jsonb))
                         order by p.created_at)
                         from public.projects p where p.workspace_id = v_ws), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
