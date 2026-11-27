-- =====================================================================
-- Gestor de Entrega · atualização 2.1.48 (rodar 1x, depois da 24)
--   1) Entregar chaves: Obra ou Qualidade (quem faz a vistoria com o cliente); o RC não entrega mais.
--   2) Cliente ausente: só o RC, e só 1h30 depois do horário marcado (admin pode antes).
-- =====================================================================
create or replace function public.pode_acao(p_tipo text, p_acao text, p_coluna text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if p_tipo = 'unidade' then
    if p_coluna like 'rep_teste_%' then
      return case when p_acao in ('aprovar','reprovar') then tenho_funcao('instalacoes')
                  when p_acao in ('liberar','cancelar','corrigir') then tenho_funcao('obra') else false end;
    elsif p_coluna = '' then
      return p_acao in ('finalizar','aprovarDireto','cancelar') and tenho_funcao('obra');
    elsif p_coluna in ('rep_vistoria_at','rep_vistoria_previa') then
      return case when p_acao in ('aprovar','reprovar') then tenho_funcao('qualidade')
                  when p_acao = 'corrigir' then tenho_funcao('obra') else false end;
    elsif p_coluna = 'agendamento' then
      return p_acao in ('agendar','cancelar','ausente') and tenho_funcao('rc');
    elsif p_coluna = 'rep_vistoria_cliente' then
      return case when p_acao in ('iniciar','aprovar','reprovar') then tenho_funcao('qualidade','obra')
                  when p_acao = 'corrigir' then tenho_funcao('obra') else false end;
    elsif p_coluna = 'entrega' then
      return p_acao = 'entregar' and tenho_funcao('obra','qualidade');   -- 2.1.48: quem faz a vistoria entrega as chaves
    end if;
  elsif p_tipo = 'area' then
    if p_coluna = '' then
      return p_acao in ('liberar','cancelar') and tenho_funcao('obra');
    elsif p_coluna in ('rep_vistoria_qualidade','rep_vistoria_sindico') then
      return case when p_acao in ('aprovar','reprovar') then tenho_funcao('qualidade')
                  when p_acao = 'corrigir' then tenho_funcao('obra') else false end;
    elsif p_coluna = 'rep_vistoria_arq' then
      return case when p_acao in ('aprovar','reprovar') then tenho_funcao('arquitetura')
                  when p_acao = 'corrigir' then tenho_funcao('obra') else false end;
    elsif p_coluna = 'agendamento' then
      return p_acao in ('agendar','cancelar') and tenho_funcao('rc');
    end if;
  end if;
  return false;
end $$;

create or replace function public.trg_ausente_90min() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ag text; v_quando timestamptz;
begin
  if new.acao <> 'ausente' or new.coluna <> 'agendamento' or sou_admin() then return new; end if;
  select t.agendamento into v_ag from tarefas t where t.id_unidade = new.id_unidade and t.acao = 'agendar' order by t.data desc, t.id desc limit 1;
  begin v_quando := (to_timestamp(v_ag, 'DD/MM/YYYY HH24:MI')::timestamp) at time zone 'America/Sao_Paulo';
  exception when others then return new; end;
  if coalesce(new.data, now()) < v_quando + interval '90 minutes' then
    raise exception 'ausente_cedo: Cliente ausente só pode ser marcado 1h30 depois do horário (%).', v_ag;
  end if;
  return new;
end $$;
drop trigger if exists ausente_90min on public.tarefas;
create trigger ausente_90min before insert on public.tarefas for each row execute function public.trg_ausente_90min();
