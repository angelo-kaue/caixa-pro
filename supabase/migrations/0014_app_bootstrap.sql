-- CaixaPro 0014: carga inicial do app em UMA chamada.
-- Antes, ao abrir, o app buscava o espaço de trabalho e só depois (em outra viagem de rede) o plano, a assinatura,
-- as categorias e as regras. Agora tudo vem junto, o que tira uma espera em cada abertura, principalmente no celular.
-- security invoker: o RLS continua valendo, então só aparecem os dados do próprio usuário.

create function public.app_bootstrap() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  w record;
begin
  select ws.id, ws.type, ws.name, ws.initial_balance_cents into w
  from public.workspaces ws
  order by ws.created_at, ws.id
  limit 1;

  if not found then
    return jsonb_build_object('workspace', null);
  end if;

  return jsonb_build_object(
    'workspace', jsonb_build_object('id', w.id, 'type', w.type, 'name', w.name, 'initial_balance_cents', w.initial_balance_cents),
    'plan', public.workspace_plan(w.id),
    'subscription', (
      select jsonb_build_object('plan_id', s.plan_id, 'status', s.status, 'billing_mode', s.billing_mode,
                                'access_until', s.access_until, 'cancel_at_period_end', s.cancel_at_period_end)
      from public.subscriptions s where s.workspace_id = w.id limit 1
    ),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'is_system', c.is_system) order by c.name)
      from public.categories c where c.workspace_id = w.id
    ), '[]'::jsonb),
    'rules', coalesce((
      select jsonb_agg(jsonb_build_object('keyword', r.keyword, 'category_id', r.category_id))
      from public.category_rules r where r.workspace_id = w.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.app_bootstrap() from public, anon;
grant execute on function public.app_bootstrap() to authenticated;
