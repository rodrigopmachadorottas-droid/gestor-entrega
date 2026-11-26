-- =====================================================================
-- 2.1.35 — rodar 1x no SQL Editor do Supabase (depois da 21)
--   Motivos da Análise Financeira por obra (obras.config.finMotivos):
--   renomear muda o texto nas unidades; trocar Liberado/Bloqueado muda o
--   status das unidades com o motivo (e a etapa, se estão em 8/9/10).
--   Admin ou Financeiro.
-- =====================================================================
create or replace function public.salvar_motivos_fin(p_obra bigint, p_motivos jsonb, p_renomear jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_login text := meu_login();
  m jsonb; r jsonb; u record; v_st text; v_sub int; v_cfg jsonb;
  v_un jsonb := '[]'::jsonb; v_tar jsonb := '[]'::jsonb; v_lin jsonb; v_t jsonb; v_txts text[] := '{}';
begin
  if v_login is null then raise exception 'sem_acesso: usuário não aprovado'; end if;
  if not tenho_funcao('financeiro') then raise exception 'sem_permissao: só admin ou Financeiro'; end if;
  if not acesso_obra(p_obra) then raise exception 'sem_acesso: você não tem acesso a esta obra'; end if;
  if jsonb_typeof(p_motivos) <> 'array' or jsonb_array_length(p_motivos) = 0 or jsonb_array_length(p_motivos) > 60 then raise exception 'lista de motivos inválida'; end if;
  for m in select * from jsonb_array_elements(p_motivos) loop
    if coalesce(btrim(m->>'txt'),'') = '' or length(m->>'txt') > 120 then raise exception 'motivo sem texto ou longo demais'; end if;
    if m->>'st' not in ('Liberado','Bloqueado') then raise exception 'status inválido no motivo %', m->>'txt'; end if;
    if lower(btrim(m->>'txt')) = any(v_txts) then raise exception 'motivo repetido: %', m->>'txt'; end if;
    v_txts := v_txts || lower(btrim(m->>'txt'));
  end loop;

  -- 1) renomear
  for r in select * from jsonb_array_elements(coalesce(p_renomear,'[]'::jsonb)) loop
    update unidades set financeiro_motivo = btrim(r->>'para'), atualizado_em = now()
     where id_obra = p_obra and financeiro_motivo = r->>'de' and coalesce(r->>'para','') <> '';
  end loop;

  -- 2) status de cada motivo
  for u in select x.*, (select mm->>'st' from jsonb_array_elements(p_motivos) mm where btrim(mm->>'txt') = x.financeiro_motivo limit 1) as novo_st
             from unidades x where x.id_obra = p_obra and x.id_cliente is not null and x.financeiro_status in ('Liberado','Bloqueado') for update loop
    if u.novo_st is null or u.novo_st = u.financeiro_status then continue; end if;
    v_sub := case when u.sub_etapa in (8,9,10) then case u.novo_st when 'Liberado' then 10 else 9 end else u.sub_etapa end;
    update unidades set financeiro_status = u.novo_st, sub_etapa = v_sub, atualizado_em = now() where id = u.id;
    insert into tarefas(id_obra, id_unidade, acao, etapa_antiga, etapa_nova, obs, repeticao, coluna, autor, data, agendamento)
    values (p_obra, u.id, 'financeiro', u.sub_etapa, v_sub, u.novo_st || ' · ' || u.financeiro_motivo || ' (motivo passou a ser ' || u.novo_st || ')', null, 'financeiro', v_login, now(), '')
    returning to_jsonb(tarefas.*) into v_t;
    v_tar := v_tar || v_t;
  end loop;

  -- 3) lista da obra
  update obras set config = config || jsonb_build_object('finMotivos',
           (select jsonb_agg(jsonb_build_object('txt', btrim(mm->>'txt'), 'st', mm->>'st')) from jsonb_array_elements(p_motivos) mm))
   where id = p_obra returning config into v_cfg;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'financeiro_status', financeiro_status, 'financeiro_motivo', financeiro_motivo, 'sub_etapa', sub_etapa)), '[]'::jsonb)
    into v_un from unidades where id_obra = p_obra;
  return jsonb_build_object('config', v_cfg, 'unidades', v_un, 'tarefas', v_tar);
end $$;
revoke execute on function public.salvar_motivos_fin(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.salvar_motivos_fin(bigint, jsonb, jsonb) to authenticated;
