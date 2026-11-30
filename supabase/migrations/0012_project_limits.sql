-- CaixaPro 0012: limite de projetos EM ANDAMENTO por plano (Free: 2) e teto total de 200 projetos por espaço.
-- Projetos encerrados não contam para o limite do plano. Reabrir um projeto também exige vaga.
-- Quem já tem mais projetos abertos que o limite (ex.: depois de um downgrade) mantém os que tem; só não cria nem reabre outro.

alter table public.plans add column max_active_projects integer check (max_active_projects is null or max_active_projects > 0);
update public.plans set max_active_projects = 2 where id = 'free';

create or replace function public.enforce_project_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  perform public.assert_member_when_user(new.workspace_id);
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'WORKSPACE_IMMUTABLE';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('project' || new.workspace_id::text, 0));
    if (select count(*) from public.projects p where p.workspace_id = new.workspace_id) >= 200 then
      raise exception 'PROJECT_LIMIT_REACHED';
    end if;
    if new.status = 'open' then
      select pl.max_active_projects into v_max from public.plans pl where pl.id = public.workspace_plan(new.workspace_id);
      if v_max is not null and (select count(*) from public.projects p where p.workspace_id = new.workspace_id and p.status = 'open') >= v_max then
        raise exception 'PROJECT_ACTIVE_LIMIT_REACHED';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.reopen_project(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
  v_max integer;
begin
  select * into p from public.projects where id = p_project for update;
  if not found or not public.is_workspace_member(p.workspace_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p.status = 'closed' then
    perform pg_advisory_xact_lock(hashtextextended('project' || p.workspace_id::text, 0));
    select pl.max_active_projects into v_max from public.plans pl where pl.id = public.workspace_plan(p.workspace_id);
    if v_max is not null and (select count(*) from public.projects x where x.workspace_id = p.workspace_id and x.status = 'open') >= v_max then
      raise exception 'PROJECT_ACTIVE_LIMIT_REACHED';
    end if;
  end if;
  update public.projects set status = 'open', closed_on = null where id = p_project;
end;
$$;
