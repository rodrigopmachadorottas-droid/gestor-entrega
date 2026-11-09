-- =====================================================================
-- Gestor de Entrega · atualização 2.1.30 (rodar 1x, depois da 17)
-- Admin desfaz movimentações de uma unidade/área: apaga as tarefas
-- escolhidas (as mais recentes) e volta os campos para como estavam.
-- O que foi desfeito fica guardado em tarefas_desfeitas (só admin lê).
-- =====================================================================
create table if not exists public.tarefas_desfeitas (
  id           bigint generated always as identity primary key,
  tipo         text not null,              -- 'unidade' | 'area'
  id_registro  bigint not null,
  id_obra      bigint,
  tarefas      jsonb not null,             -- as tarefas apagadas, inteiras
  antes        jsonb,                      -- campos antes de desfazer
  depois       jsonb,                      -- campos depois de desfazer
  autor        text,
  data         timestamptz not null default now()
);
alter table public.tarefas_desfeitas enable row level security;
revoke all on public.tarefas_desfeitas from anon, authenticated;
grant select on public.tarefas_desfeitas to authenticated;
drop policy if exists "admin le desfeitas" on public.tarefas_desfeitas;
create policy "admin le desfeitas" on public.tarefas_desfeitas for select to authenticated using (public.sou_admin());

create or replace function public.admin_desfazer_tarefas(p_tipo text, p_id bigint, p_tarefas bigint[], p_antes jsonb, p_depois jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_atual jsonb; v_obra bigint; k text; v_perm text[]; v_tar jsonb; v_login text;
begin
  if not sou_admin() then raise exception 'sem_permissao: só administradores desfazem movimentações'; end if;
  select login into v_login from perfis where id = auth.uid();
  if p_tipo = 'unidade' then
    select to_jsonb(u), u.id_obra into v_atual, v_obra from unidades u where u.id = p_id for update;
    v_perm := array['sub_etapa','rep_teste_esgoto','rep_teste_aguafria','rep_teste_dreno','rep_teste_eletrico','rep_teste_gas',
                    'rep_vistoria_at','rep_vistoria_previa','rep_vistoria_cliente','agendamento'];
    select coalesce(jsonb_agg(to_jsonb(t) - 'assinatura'), '[]'::jsonb) into v_tar from tarefas t where t.id = any(p_tarefas) and t.id_unidade = p_id;
  elsif p_tipo = 'area' then
    select to_jsonb(a), a.id_obra into v_atual, v_obra from areas a where a.id = p_id for update;
    v_perm := array['sub_etapa','rep_vistoria_qualidade','rep_vistoria_arq','agendamento','rep_vistoria_sindico'];
    select coalesce(jsonb_agg(to_jsonb(t) - 'assinatura'), '[]'::jsonb) into v_tar from tarefas_ac t where t.id = any(p_tarefas) and t.id_local = p_id;
  else raise exception 'tipo inválido'; end if;
  if v_atual is null then raise exception 'nao_encontrado: registro não existe mais'; end if;
  if jsonb_array_length(v_tar) <> coalesce(array_length(p_tarefas, 1), 0) then raise exception 'tarefa_invalida: alguma tarefa não é deste item'; end if;
  for k in select jsonb_object_keys(coalesce(p_antes, '{}')) loop
    if coalesce(v_atual->>k, '') is distinct from coalesce(p_antes->>k, '') then
      raise exception 'conflito: % mudou de "%" para "%"', k, p_antes->>k, v_atual->>k; end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_depois, '{}')) loop
    if not k = any(v_perm) then raise exception 'campo não permitido: %', k; end if;
  end loop;

  insert into tarefas_desfeitas(tipo, id_registro, id_obra, tarefas, antes, depois, autor)
    values (p_tipo, p_id, v_obra, v_tar, p_antes, p_depois, v_login);
  if p_tipo = 'unidade' then
    delete from laudos where id_tarefa = any(p_tarefas);
    delete from tarefas where id = any(p_tarefas);
    update unidades u set
      sub_etapa            = coalesce((p_depois->>'sub_etapa')::int, u.sub_etapa),
      rep_teste_esgoto     = coalesce(p_depois->>'rep_teste_esgoto',     u.rep_teste_esgoto),
      rep_teste_aguafria   = coalesce(p_depois->>'rep_teste_aguafria',   u.rep_teste_aguafria),
      rep_teste_dreno      = coalesce(p_depois->>'rep_teste_dreno',      u.rep_teste_dreno),
      rep_teste_eletrico   = coalesce(p_depois->>'rep_teste_eletrico',   u.rep_teste_eletrico),
      rep_teste_gas        = coalesce(p_depois->>'rep_teste_gas',        u.rep_teste_gas),
      rep_vistoria_at      = coalesce(p_depois->>'rep_vistoria_at',      u.rep_vistoria_at),
      rep_vistoria_previa  = coalesce(p_depois->>'rep_vistoria_previa',  u.rep_vistoria_previa),
      rep_vistoria_cliente = coalesce(p_depois->>'rep_vistoria_cliente', u.rep_vistoria_cliente),
      agendamento          = coalesce(p_depois->>'agendamento',          u.agendamento),
      atualizado_em        = now()
    where u.id = p_id;
  else
    delete from tarefas_ac where id = any(p_tarefas);
    update areas a set
      sub_etapa              = coalesce((p_depois->>'sub_etapa')::int, a.sub_etapa),
      rep_vistoria_qualidade = coalesce(p_depois->>'rep_vistoria_qualidade', a.rep_vistoria_qualidade),
      rep_vistoria_arq       = coalesce(p_depois->>'rep_vistoria_arq',       a.rep_vistoria_arq),
      agendamento            = coalesce(p_depois->>'agendamento',            a.agendamento),
      rep_vistoria_sindico   = coalesce(p_depois->>'rep_vistoria_sindico',   a.rep_vistoria_sindico),
      atualizado_em          = now()
    where a.id = p_id;
  end if;
end $$;
revoke all on function public.admin_desfazer_tarefas(text, bigint, bigint[], jsonb, jsonb) from public, anon;
grant execute on function public.admin_desfazer_tarefas(text, bigint, bigint[], jsonb, jsonb) to authenticated;
