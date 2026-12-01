-- =====================================================================
-- Gestor de Entrega · atualização 2.1.54 (rodar 1x, depois da 26)
--   Antecedência mínima para agendar a vistoria com o cliente: cada obra
--   escolhe em Horários (0 a 48 horas; sem escolher continua 24).
--   Admin, Obra e Qualidade (quem mexe em Horários) podem mudar.
-- =====================================================================
create or replace function public.salvar_antecedencia(p_obra bigint, p_horas int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if meu_login() is null then raise exception 'sem_acesso: usuário não aprovado'; end if;
  if not tenho_funcao('admin','obra','qualidade') then raise exception 'sem_permissao: só admin, Obra ou Qualidade'; end if;
  if not acesso_obra(p_obra) then raise exception 'sem_acesso: você não tem acesso a esta obra'; end if;
  if p_horas is null or p_horas < 0 or p_horas > 48 then raise exception 'antecedência deve ser de 0 a 48 horas'; end if;
  update obras set config = coalesce(config, '{}'::jsonb) || jsonb_build_object('antecedencia', p_horas) where id = p_obra;
end $$;
revoke all on function public.salvar_antecedencia(bigint, int) from public, anon;
grant execute on function public.salvar_antecedencia(bigint, int) to authenticated;

create or replace function public.registrar_acao(
  p_tipo text,        -- 'unidade' | 'area'
  p_id bigint,        -- id da unidade ou da área
  p_acao text,
  p_coluna text,
  p_antes jsonb,      -- valores que a tela viu antes (para detectar conflito)
  p_depois jsonb,     -- novos valores de status/etapa
  p_tarefa jsonb      -- {id, etapa_antiga, etapa_nova, obs, repeticao, agendamento, anexos, checklist, assinatura, campos}
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_login text := meu_login();
  v_atual jsonb;
  v_obra  bigint;
  k text;
  v_permitidas text[];
  v_novo jsonb;
  v_tar jsonb;
  v_laudo jsonb;
  v_quando timestamptz;
  v_cfg jsonb;
  v_autor text;
  v_resp text;
  v_regpor text;
  v_data timestamptz;
begin
  if v_login is null then raise exception 'sem_acesso: usuário não aprovado'; end if;
  if p_tipo = 'unidade' then
    select to_jsonb(u), u.id_obra into v_atual, v_obra from unidades u where u.id = p_id for update;
    v_permitidas := array['sub_etapa','rep_teste_esgoto','rep_teste_aguafria','rep_teste_dreno','rep_teste_eletrico','rep_teste_gas',
                          'rep_vistoria_at','rep_vistoria_previa','rep_vistoria_cliente','agendamento'];
  elsif p_tipo = 'area' then
    select to_jsonb(a), a.id_obra into v_atual, v_obra from areas a where a.id = p_id for update;
    v_permitidas := array['sub_etapa','rep_vistoria_qualidade','rep_vistoria_arq','agendamento','rep_vistoria_sindico'];
  else
    raise exception 'tipo inválido';
  end if;
  if v_atual is null then raise exception 'nao_encontrado: registro não existe mais'; end if;
  select config into v_cfg from obras where id = v_obra;

  -- permissão (2.1.31: obra com "RC registra a vistoria" deixa o RC iniciar e concluir a vistoria do cliente)
  if not (pode_acao(p_tipo, p_acao, coalesce(p_coluna,''))
          or (p_tipo = 'unidade' and p_coluna = 'rep_vistoria_cliente' and p_acao in ('iniciar','aprovar','reprovar')
              and coalesce((v_cfg->>'rcVistoria')::boolean, false) and tenho_funcao('rc'))) then
    raise exception 'sem_permissao: você não tem a função necessária para esta ação';
  end if;
  -- 2.1.40: vistoria em duas etapas — quem conclui é o responsável escolhido no Iniciar ou o RC (admin também)
  if p_tipo = 'unidade' and p_coluna = 'rep_vistoria_cliente' and p_acao in ('aprovar','reprovar')
     and coalesce((v_cfg->>'rcVistoria')::boolean, false) and not sou_admin() and not tenho_funcao('rc')
     and v_login is distinct from (select t.responsavel from tarefas t where t.id_unidade = p_id and t.coluna = 'rep_vistoria_cliente' and t.acao = 'iniciar'
                                    order by t.data desc, t.id desc limit 1) then
    raise exception 'sem_permissao: só o responsável escolhido no Iniciar (ou o RC) registra esta vistoria';
  end if;
  -- 2.1.40: ação feita sem internet chega depois; vale a hora em que foi feita (até 7 dias antes, nunca no futuro)
  v_data := now();
  if p_tarefa ? 'data' and coalesce(p_tarefa->>'data','') <> '' then
    begin v_data := least(now(), greatest(now() - interval '7 days', (p_tarefa->>'data')::timestamptz));
    exception when others then v_data := now(); end;
    -- 2.1.52: ação feita sem internet nunca fica antes da última movimentação do item (relógio do aparelho errado)
    if p_tipo = 'unidade' then
      v_data := greatest(v_data, coalesce((select max(t.data) from tarefas t where t.id_unidade = p_id), v_data));
    else
      v_data := greatest(v_data, coalesce((select max(t.data) from tarefas_ac t where t.id_local = p_id), v_data));
    end if;
  end if;

  -- quem fez: no Iniciar fica o responsável escolhido; na conclusão registrada pelo RC, conta para o responsável
  v_autor := v_login;
  v_resp := nullif(btrim(coalesce(p_tarefa->>'responsavel','')), '');
  if v_resp is not null then
    if not (p_tipo = 'unidade' and p_coluna = 'rep_vistoria_cliente' and p_acao in ('iniciar','aprovar','reprovar')) then
      raise exception 'responsável só vale na vistoria do cliente';
    end if;
    if not exists(select 1 from perfis where login = v_resp and status = 'aprovado') then raise exception 'responsável não encontrado: %', v_resp; end if;
    if p_acao = 'iniciar' then
      if not coalesce(v_cfg->'responsaveis', '[]'::jsonb) ? v_resp then raise exception 'esse usuário não está na lista de responsáveis da obra'; end if;
    elsif v_resp <> v_login then
      if not coalesce((v_cfg->>'rcVistoria')::boolean, false) then raise exception 'esta obra não usa vistoria registrada pelo RC'; end if;
      v_autor := v_resp; v_regpor := v_login;
    end if;
    if p_acao <> 'iniciar' then v_resp := null; end if;
  elsif p_acao = 'iniciar' then
    raise exception 'informe o responsável pela vistoria';
  end if;

  -- agendamento com o cliente: pelo menos 24 h de antecedência (admin pode registrar fora disso)
  if p_tipo = 'unidade' and coalesce(p_coluna,'') = 'agendamento' and p_acao = 'agendar' and not sou_admin() then
    begin
      v_quando := (to_timestamp(p_depois->>'agendamento', 'DD/MM/YYYY HH24:MI')::timestamp) at time zone 'America/Sao_Paulo';
    exception when others then raise exception 'data do agendamento inválida';
    end;
    if v_quando < now() + make_interval(hours => greatest(0, least(48, coalesce(nullif(v_cfg->>'antecedencia','')::int, 24)))) then
      raise exception 'antecedencia: o agendamento precisa ter pelo menos % horas de antecedência', greatest(0, least(48, coalesce(nullif(v_cfg->>'antecedencia','')::int, 24)));
    end if;
  end if;
  if not acesso_obra(v_obra) then raise exception 'sem_acesso: você não tem acesso a esta obra'; end if;

  -- conflito: alguém mudou depois que a tela carregou
  for k in select jsonb_object_keys(coalesce(p_antes,'{}')) loop
    if coalesce(v_atual->>k,'') is distinct from coalesce(p_antes->>k,'') then
      raise exception 'conflito: % mudou de "%" para "%"', k, p_antes->>k, v_atual->>k;
    end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_depois,'{}')) loop
    if not k = any(v_permitidas) then raise exception 'campo não permitido: %', k; end if;
  end loop;

  if p_tipo = 'unidade' then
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
    where u.id = p_id returning to_jsonb(u) into v_novo;

    insert into tarefas(id,id_obra,id_unidade,acao,etapa_antiga,etapa_nova,obs,repeticao,coluna,autor,data,agendamento,anexos,checklist,assinatura,campos,responsavel,registrado_por)
    values (coalesce((p_tarefa->>'id')::bigint, nextval(pg_get_serial_sequence('public.tarefas','id'))),
            v_obra, p_id, case when p_acao = 'aprovarDireto' then 'finalizar' else p_acao end,
            (p_tarefa->>'etapa_antiga')::int, (p_tarefa->>'etapa_nova')::int,
            coalesce(p_tarefa->>'obs',''), (p_tarefa->>'repeticao')::int, coalesce(p_coluna,''),
            v_autor, v_data, coalesce(p_tarefa->>'agendamento',''),
            p_tarefa->'anexos', p_tarefa->'checklist', p_tarefa->>'assinatura',
            case when jsonb_typeof(p_tarefa->'campos') = 'array' then p_tarefa->'campos' end, v_resp, v_regpor)
    returning to_jsonb(tarefas.*) into v_tar;

    -- cliente veio com engenheiro: fica um laudo pendente de envio
    if p_coluna = 'rep_vistoria_cliente' and p_acao in ('iniciar','aprovar','reprovar') and p_tarefa ? 'laudo' and jsonb_typeof(p_tarefa->'laudo') = 'object' then
      insert into laudos(id_obra, id_unidade, id_tarefa, engenheiro, criado_por)
      values (v_obra, p_id, (v_tar->>'id')::bigint, left(coalesce(p_tarefa->'laudo'->>'engenheiro',''),120), v_login)
      returning to_jsonb(laudos.*) into v_laudo;
    end if;
  else
    update areas a set
      sub_etapa              = coalesce((p_depois->>'sub_etapa')::int, a.sub_etapa),
      rep_vistoria_qualidade = coalesce(p_depois->>'rep_vistoria_qualidade', a.rep_vistoria_qualidade),
      rep_vistoria_arq       = coalesce(p_depois->>'rep_vistoria_arq',       a.rep_vistoria_arq),
      agendamento            = coalesce(p_depois->>'agendamento',            a.agendamento),
      rep_vistoria_sindico   = coalesce(p_depois->>'rep_vistoria_sindico',   a.rep_vistoria_sindico),
      atualizado_em          = now()
    where a.id = p_id returning to_jsonb(a) into v_novo;

    insert into tarefas_ac(id,id_obra,id_local,acao,etapa_antiga,etapa_nova,obs,repeticao,coluna,autor,data,agendamento,anexos,checklist,assinatura,campos)
    values (coalesce((p_tarefa->>'id')::bigint, nextval(pg_get_serial_sequence('public.tarefas_ac','id'))),
            v_obra, p_id, p_acao, (p_tarefa->>'etapa_antiga')::int, (p_tarefa->>'etapa_nova')::int,
            coalesce(p_tarefa->>'obs',''), (p_tarefa->>'repeticao')::int, coalesce(p_coluna,''),
            v_login, v_data, coalesce(p_tarefa->>'agendamento',''), p_tarefa->'anexos',
            p_tarefa->'checklist', p_tarefa->>'assinatura',
            case when jsonb_typeof(p_tarefa->'campos') = 'array' then p_tarefa->'campos' end)
    returning to_jsonb(tarefas_ac.*) into v_tar;
  end if;

  return jsonb_build_object('linha', v_novo, 'tarefa', v_tar, 'laudo', v_laudo);
end $$;
