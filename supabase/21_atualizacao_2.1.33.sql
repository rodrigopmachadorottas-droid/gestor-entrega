-- =====================================================================
-- 2.1.33 — rodar 1x no SQL Editor do Supabase (depois da 20)
--   RC pode marcar "Cliente ausente" depois do horário da vistoria
--   (a unidade volta para Agendamento com Cliente para marcar outro dia)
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
      return p_acao = 'entregar' and tenho_funcao('rc');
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
