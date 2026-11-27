-- =====================================================================
-- Gestor de Entrega · atualização 2.1.45 (rodar 1x, depois da 23)
-- Admin troca o resultado de uma vistoria (Aprovar <-> Reprovar) sem
-- desfazer: checklist, fotos, assinatura, campos e observações ficam.
-- Só vale para a última movimentação da unidade/área. A etapa e os
-- status são acertados como se o botão certo tivesse sido apertado.
-- A tarefa ganha um id novo (assim todos os aparelhos recarregam o
-- histórico) e a troca fica registrada em tarefas_desfeitas.
-- =====================================================================
create or replace function public.admin_trocar_resultado(p_tipo text, p_id bigint, p_tarefa bigint, p_antes jsonb, p_depois jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_atual jsonb; v_obra bigint; k text; v_perm text[]; v_login text;
  v_t jsonb; v_nova text; v_id bigint; v_nota jsonb; v_novo jsonb;
begin
  if not sou_admin() then raise exception 'sem_permissao: só administradores trocam o resultado'; end if;
  select login into v_login from perfis where id = auth.uid();
  if p_tipo = 'unidade' then
    select to_jsonb(u), u.id_obra into v_atual, v_obra from unidades u where u.id = p_id for update;
    v_perm := array['sub_etapa','rep_teste_esgoto','rep_teste_aguafria','rep_teste_dreno','rep_teste_eletrico','rep_teste_gas',
                    'rep_vistoria_at','rep_vistoria_previa','rep_vistoria_cliente','agendamento'];
    select to_jsonb(t) into v_t from tarefas t where t.id = p_tarefa and t.id_unidade = p_id;
    if v_t is not null and exists(select 1 from tarefas t where t.id_unidade = p_id and t.id <> p_tarefa and t.acao <> 'financeiro'
                                    and (t.data, t.id) > ((v_t->>'data')::timestamptz, p_tarefa)) then
      raise exception 'nao_ultima: só dá para trocar o resultado da última movimentação'; end if;
  elsif p_tipo = 'area' then
    select to_jsonb(a), a.id_obra into v_atual, v_obra from areas a where a.id = p_id for update;
    v_perm := array['sub_etapa','rep_vistoria_qualidade','rep_vistoria_arq','agendamento','rep_vistoria_sindico'];
    select to_jsonb(t) into v_t from tarefas_ac t where t.id = p_tarefa and t.id_local = p_id;
    if v_t is not null and exists(select 1 from tarefas_ac t where t.id_local = p_id and t.id <> p_tarefa and t.acao <> 'financeiro'
                                    and (t.data, t.id) > ((v_t->>'data')::timestamptz, p_tarefa)) then
      raise exception 'nao_ultima: só dá para trocar o resultado da última movimentação'; end if;
  else raise exception 'tipo inválido'; end if;
  if v_atual is null then raise exception 'nao_encontrado: registro não existe mais'; end if;
  if v_t is null then raise exception 'tarefa_invalida: a movimentação não é deste item'; end if;
  if v_t->>'acao' not in ('aprovar','reprovar') then raise exception 'tarefa_invalida: só aprovação ou reprova'; end if;
  for k in select jsonb_object_keys(coalesce(p_antes, '{}')) loop
    if coalesce(v_atual->>k, '') is distinct from coalesce(p_antes->>k, '') then
      raise exception 'conflito: % mudou de "%" para "%"', k, p_antes->>k, v_atual->>k; end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_depois, '{}')) loop
    if not k = any(v_perm) then raise exception 'campo não permitido: %', k; end if;
  end loop;

  v_nova := case when v_t->>'acao' = 'aprovar' then 'reprovar' else 'aprovar' end;
  v_nota := jsonb_build_object('r', 'Resultado corrigido pelo admin',
              'v', (case when v_nova = 'aprovar' then 'Reprovado → Aprovado' else 'Aprovado → Reprovado' end)
                   || ' · ' || coalesce(v_login, '') || ' · ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'));
  v_t := v_t || jsonb_build_object('acao', v_nova,
              'etapa_nova', coalesce((p_depois->>'sub_etapa')::int, (v_t->>'etapa_nova')::int),
              'campos', coalesce(case when jsonb_typeof(v_t->'campos') = 'array' then v_t->'campos' end, '[]'::jsonb) || jsonb_build_array(v_nota));

  insert into tarefas_desfeitas(tipo, id_registro, id_obra, tarefas, antes, depois, autor)
    values (p_tipo || ':troca', p_id, v_obra, jsonb_build_array(v_t - 'assinatura'), p_antes, p_depois || jsonb_build_object('acao', v_nova, 'tarefa', p_tarefa), v_login);

  if p_tipo = 'unidade' then
    v_id := nextval(pg_get_serial_sequence('public.tarefas', 'id'));
    insert into tarefas select (jsonb_populate_record(null::tarefas, v_t || jsonb_build_object('id', v_id))).*;
    update laudos set id_tarefa = v_id where id_tarefa = p_tarefa;
    delete from tarefas where id = p_tarefa;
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
    select to_jsonb(t) - 'assinatura' || jsonb_build_object('tem_assinatura', t.assinatura is not null) into v_novo from tarefas t where t.id = v_id;
  else
    v_id := nextval(pg_get_serial_sequence('public.tarefas_ac', 'id'));
    insert into tarefas_ac select (jsonb_populate_record(null::tarefas_ac, v_t || jsonb_build_object('id', v_id))).*;
    delete from tarefas_ac where id = p_tarefa;
    update areas a set
      sub_etapa              = coalesce((p_depois->>'sub_etapa')::int, a.sub_etapa),
      rep_vistoria_qualidade = coalesce(p_depois->>'rep_vistoria_qualidade', a.rep_vistoria_qualidade),
      rep_vistoria_arq       = coalesce(p_depois->>'rep_vistoria_arq',       a.rep_vistoria_arq),
      agendamento            = coalesce(p_depois->>'agendamento',            a.agendamento),
      rep_vistoria_sindico   = coalesce(p_depois->>'rep_vistoria_sindico',   a.rep_vistoria_sindico),
      atualizado_em          = now()
    where a.id = p_id;
    select to_jsonb(t) - 'assinatura' || jsonb_build_object('tem_assinatura', t.assinatura is not null) into v_novo from tarefas_ac t where t.id = v_id;
  end if;
  return v_novo;
end $$;
revoke all on function public.admin_trocar_resultado(text, bigint, bigint, jsonb, jsonb) from public, anon;
grant execute on function public.admin_trocar_resultado(text, bigint, bigint, jsonb, jsonb) to authenticated;
