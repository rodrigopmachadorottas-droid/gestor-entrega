-- =====================================================================
-- 2.1.32 — rodar 1x no SQL Editor do Supabase (depois da 19)
--   1) funções novas: Clientes (cadastro de clientes) e Locais (cadastro da obra, sem excluir)
--   2) Líder de área deixa de liberar clientes e Análise Financeira
--      (quem hoje é RC + Líder ganha a função Clientes; tire de quem não precisa)
--   3) excluir bloco/unidade/área comum: só admin
-- =====================================================================
insert into public.funcoes values ('clientes','Clientes',8), ('locais','Locais',9)
  on conflict (codigo) do update set nome = excluded.nome;

update public.perfis set funcoes = array_append(funcoes, 'clientes')
 where 'rc' = any(funcoes) and 'lider' = any(funcoes) and not 'clientes' = any(funcoes);

-- CLIENTES ------------------------------------------------------------------
drop policy if exists "clientes criar"  on public.clientes;
drop policy if exists "clientes mudar"  on public.clientes;
drop policy if exists "clientes apagar" on public.clientes;
create policy "clientes criar" on public.clientes for insert to authenticated
  with check (public.tenho_funcao('clientes') and id_obra is not null and public.acesso_obra(id_obra));
create policy "clientes mudar" on public.clientes for update to authenticated
  using (public.tenho_funcao('clientes') and (id_obra is null or public.acesso_obra(id_obra)))
  with check (id_obra is not null and public.acesso_obra(id_obra));
create policy "clientes apagar" on public.clientes for delete to authenticated
  using (public.tenho_funcao('clientes') and (id_obra is null or public.acesso_obra(id_obra)));

-- LOCAIS, UNIDADES E ÁREAS ----------------------------------------------------
drop policy if exists "obra cria local"  on public.locais;
drop policy if exists "obra muda local"  on public.locais;
drop policy if exists "obra apaga local" on public.locais;
create policy "obra cria local"  on public.locais for insert to authenticated with check (public.tenho_funcao('obra','locais') and public.acesso_obra(id_obra));
create policy "obra muda local"  on public.locais for update to authenticated using (public.tenho_funcao('obra','locais') and public.acesso_obra(id_obra)) with check (public.acesso_obra(id_obra));
create policy "obra apaga local" on public.locais for delete to authenticated using (public.sou_admin());

drop policy if exists "obra cria unidade"  on public.unidades;
drop policy if exists "muda unidade"       on public.unidades;
drop policy if exists "obra apaga unidade" on public.unidades;
create policy "obra cria unidade"  on public.unidades for insert to authenticated
  with check (public.tenho_funcao('obra','locais') and public.acesso_obra(id_obra) and sub_etapa = 1);
create policy "muda unidade"       on public.unidades for update to authenticated
  using (public.tenho_funcao('obra','rc','clientes','locais') and public.acesso_obra(id_obra)) with check (public.acesso_obra(id_obra));
create policy "obra apaga unidade" on public.unidades for delete to authenticated using (public.sou_admin());

drop policy if exists "obra cria area"  on public.areas;
drop policy if exists "obra muda area"  on public.areas;
drop policy if exists "obra apaga area" on public.areas;
create policy "obra cria area"  on public.areas for insert to authenticated with check (public.tenho_funcao('obra','locais') and public.acesso_obra(id_obra) and sub_etapa = 1);
create policy "obra muda area"  on public.areas for update to authenticated using (public.tenho_funcao('obra','locais') and public.acesso_obra(id_obra)) with check (public.acesso_obra(id_obra));
create policy "obra apaga area" on public.areas for delete to authenticated using (public.sou_admin());

-- ANÁLISE FINANCEIRA: só admin e Financeiro -----------------------------------
create or replace function public.salvar_financeiro(p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_login text := meu_login();
  it jsonb; u record; v_st text; v_mot text; v_out jsonb := '[]'::jsonb; v_tar jsonb; v_lin jsonb; v_sub int;
begin
  if v_login is null then raise exception 'sem_acesso: usuário não aprovado'; end if;
  if not tenho_funcao('financeiro') then raise exception 'sem_permissao: só admin ou Financeiro'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 2000 then raise exception 'lista inválida'; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_st := it->>'status'; v_mot := left(coalesce(it->>'motivo',''), 200);
    if v_st not in ('Pendente','Liberado','Bloqueado') then raise exception 'status inválido: %', v_st; end if;
    if v_st <> 'Pendente' and v_mot = '' then raise exception 'falta o motivo (%)', v_st; end if;
    if v_st = 'Pendente' then v_mot := ''; end if;
    select * into u from unidades where id = (it->>'id')::bigint for update;
    if not found then raise exception 'nao_encontrado: unidade %', it->>'id'; end if;
    if not acesso_obra(u.id_obra) then raise exception 'sem_acesso: você não tem acesso a esta obra'; end if;
    if u.financeiro_status = v_st and u.financeiro_motivo = v_mot then continue; end if;
    v_sub := case when u.sub_etapa in (8,9,10) then case v_st when 'Liberado' then 10 when 'Bloqueado' then 9 else 8 end else u.sub_etapa end;
    update unidades set financeiro_status = v_st, financeiro_motivo = v_mot, sub_etapa = v_sub, atualizado_em = now()
     where id = u.id returning to_jsonb(unidades.*) into v_lin;
    insert into tarefas(id_obra, id_unidade, acao, etapa_antiga, etapa_nova, obs, repeticao, coluna, autor, data, agendamento)
    values (u.id_obra, u.id, 'financeiro', u.sub_etapa, v_sub, v_st || case when v_mot <> '' then ' · ' || v_mot else '' end,
            null, 'financeiro', v_login, now(), '')
    returning to_jsonb(tarefas.*) into v_tar;
    v_out := v_out || jsonb_build_object('linha', v_lin, 'tarefa', v_tar);
  end loop;
  return v_out;
end $$;
revoke execute on function public.salvar_financeiro(jsonb) from public, anon;
grant execute on function public.salvar_financeiro(jsonb) to authenticated;
