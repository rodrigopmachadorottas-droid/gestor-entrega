# Gestor de Entrega · Rottas Construtora

App web do controle de entrega das unidades (antes em Power Apps + SharePoint).
Site estático (HTML + JS, sem build) hospedado na **Vercel**, com banco, login e arquivos no **Supabase**.

O passo a passo completo para colocar no ar está no documento
"Gestor de Entrega: passo a passo para colocar no ar" (Claude Docs).

## Estrutura

| Caminho | O que é |
|---|---|
| `index.html` | página única do app |
| `css/style.css` | visual (tema claro/escuro) — é o que vale no celular |
| `css/style-desktop.css` | o mesmo visual 10% menor para o computador (zoom de 90%). **Gerado** por `ferramentas/escala_css.py`: depois de mexer no style.css, rode `python3 ferramentas/escala_css.py` |
| `js/config.js` | **URL e chave anon do Supabase** (vazio = modo demonstração) |
| `js/api.js` | leitura e gravação no Supabase |
| `js/auth.js` | login, pedido de acesso e tela Usuários |
| `js/engine.js` | regras do fluxo (etapas, testes, vistorias) |
| `js/ui*.js`, `js/events.js` | telas e cliques |
| `js/campos.js` | campos dos popups de ação e a tela de configuração (admin) |
| `js/financeiro.js` | tela Análise Financeira e importação da planilha |
| `js/frases.js` | tela Definir frases (admin) |
| `js/gestao.js` | minhas pendências, ações em lote, exportar/backup e tela Obras (admin) |
| `js/desfazer.js` | admin desfaz movimentações de uma unidade/área (volta a etapa sozinho) |
| `js/areas.js` | áreas comuns por tipo (geral, hall, cobertura, entorno), nomes automáticos e o lugar delas nos indicadores |
| `js/fluxo.js` | fluxograma das unidades e das áreas comuns; liberar áreas em lote |
| `js/manutencao.js` | modo manutenção (aviso com contagem para quem não é admin) |
| `js/vistoria.js` | vistoria com checklist (Vistoriar, fotos dos itens, correção com foto e Ver checklist) |
| `js/apelidos.js` | apelidos e frase da tela inicial |
| `js/indleg.js` | legendas, cores e explicações da Visão Unidades |
| `js/demo.js` | gerador de dados fictícios do modo demonstração |
| `js/vendor/` | bibliotecas: supabase-js 2.117.2, jsPDF 2.5.2 e html2canvas 1.4.1 (PDF), SheetJS 0.18.5 (planilhas) — licenças ao lado |
| `img/` | logos e fotos das obras |
| `supabase/01_estrutura.sql` | cria tabelas, regras de acesso e funções (rodar 1x) |
| `supabase/converter_sharepoint.py` | converte os CSV do SharePoint em SQL de importação |
| `supabase/03_usuarios_antigos.sql` | cria os logins de quem já usava o app (senha inicial Rottas@2026, troca obrigatória) |
| `supabase/04_atualizacao_2.1.2.sql` | fotos (usuário e obra) e preferências — rodar 1x no projeto que já está no ar |
| `supabase/05_atualizacao_2.1.3.sql` | funções novas (Qualidade no lugar de Excelência, sem Gerente, Admin exclusivo) e casas sem pavimento — rodar 1x depois da 04 |
| `supabase/06_atualizacao_2.1.4.sql` | laudos de engenheiro e regra das 24 h de antecedência no agendamento — rodar 1x depois da 05 |
| `supabase/07_atualizacao_2.1.5.sql` | função Líder de área, clientes por obra e exceções de horário — rodar 1x depois da 06 |
| `supabase/12_atualizacao_2.1.18.sql` | função Visualizador — rodar 1x depois da 11 |
| `supabase/13_atualizacao_2.1.23.sql` | apagar unidade/bloco/área apaga junto o histórico e os laudos; limpa os que já ficaram órfãos — rodar 1x depois da 12 |
| `supabase/14_atualizacao_2.1.24.sql` | modo manutenção (deixa ler o aviso antes do login) — rodar 1x depois da 13 |
| `supabase/15_correcao_teste_gas.sql` | correção dos dados do Teste Gás (bug do Power Apps que apagava o teste aprovado) — rodar 1x |
| `supabase/16_gas_porto_aurora.sql` | Teste Gás do Porto Aurora: "Aprovado 1°" nas unidades antigas sem tarefa de gás — rodar 1x depois da 15 |
| `supabase/17_atualizacao_2.1.27.sql` | tipo das áreas comuns (hall, cobertura, entorno) e converte os halls de Unidades — rodar 1x depois da 16 |
| `supabase/18_atualizacao_2.1.30.sql` | admin desfaz movimentações (função admin_desfazer_tarefas e tabela tarefas_desfeitas) — rodar 1x depois da 17 |
| `supabase/19_atualizacao_2.1.31.sql` | novo fluxo depois da vistoria do cliente (financeiro move a etapa, negociação, entrega de chaves), RC registra a vistoria (responsável e registrado por) — rodar 1x depois da 18 |
| `supabase/20_atualizacao_2.1.32.sql` | funções novas Clientes e Locais (Líder de área não libera mais clientes nem Análise Financeira), excluir locais só admin — rodar 1x depois da 19 |
| `supabase/21_atualizacao_2.1.33.sql` | RC marca "Cliente ausente" depois do horário da vistoria — rodar 1x depois da 20 |
| `supabase/22_atualizacao_2.1.35.sql` | motivos da Análise Financeira por obra (renomear, Liberado/Bloqueado) — rodar 1x depois da 21 |
| `supabase/23_atualizacao_2.1.40.sql` | vistoria em duas etapas (só o responsável escolhido ou o RC registram) e hora real das ações feitas sem internet — rodar 1x depois da 22 |
| `supabase/24_atualizacao_2.1.45.sql` | admin troca o resultado da última vistoria (Aprovar ↔ Reprovar) sem perder checklist e assinatura — rodar 1x depois da 23 |
| `supabase/25_atualizacao_2.1.48.sql` | Entregar chaves passa para Obra/Qualidade e Cliente ausente só 1h30 depois do horário — rodar 1x depois da 24 |
| `supabase/26_atualizacao_2.1.52.sql` | ação feita sem internet nunca fica antes da última movimentação (relógio do aparelho errado) — rodar 1x depois da 25 |
| `supabase/27_atualizacao_2.1.54.sql` | antecedência mínima do agendamento por obra (0 a 48 h, padrão 24), configurada em Horários — rodar 1x depois da 26 |
| `supabase/11_atualizacao_2.1.14.sql` | campos configuráveis também nas áreas comuns — rodar 1x depois da 10 |
| `supabase/10_atualizacao_2.1.10.sql` | líder do RC grava a análise financeira — rodar 1x depois da 09 |
| `supabase/09_atualizacao_2.1.8.sql` | apelidos por pessoa e motivo Inadimplente — rodar 1x depois da 08 |
| `supabase/08_atualizacao_2.1.7.sql` | popups de ação configuráveis (config_global), campos extras nas tarefas e análise financeira — rodar 1x depois da 07 |
| `supabase/99_zerar_tudo.sql` | apaga tudo para recomeçar (cuidado) |

## Rodar no computador

Qualquer servidor estático serve, por exemplo: `python3 -m http.server 8000` dentro da pasta e abrir http://localhost:8000.
Com `js/config.js` vazio, abre em modo demonstração.

## Login e permissões

- A pessoa cria a conta em **Pedir acesso** (e-mail + senha). Ela fica **pendente** e não vê nada.
- O admin abre **Usuários** (botão no topo da tela inicial ou no menu), marca as **funções** e as **obras** e clica em **Aprovar acesso**.
- O login é a parte antes do @ para e-mails @rottasconstrutora.com.br (igual ao app antigo). Por isso as obras e as funções do SharePoint aparecem já marcadas como sugestão.
- Quem esquece a senha clica em **Esqueci minha senha**: o admin vê o aviso em Usuários e define uma **senha provisória**. No login seguinte o app obriga a pessoa a criar uma senha própria.
- O e-mail em `admins_iniciais` (no `01_estrutura.sql`) vira admin automaticamente no primeiro cadastro.
- As regras valem no banco (RLS): mesmo quem abrir o console do navegador só lê as obras que tem acesso e só faz as ações das suas funções.

## Importar os dados do SharePoint

1. Exporte cada lista em **CSV com esquema** (ge_obras, ge_usuarios, ge_clientes, ge_obras_locais, ge_obras_horarios, ge_unidades, ge_tarefas, ge_areas_comuns, ge_tarefas_ac e, se der, ge_bases_json).
2. `python3 supabase/converter_sharepoint.py <pasta-dos-csv> <pasta-saida>`
3. Rode no SQL Editor, nesta ordem: `02_dados_1_cadastros.sql`, `02_dados_2_tarefas_*.sql`, `02_dados_3_final.sql`.
4. Rode `supabase/03_usuarios_antigos.sql`: cada pessoa do ge_usuarios ganha login aprovado (mesmas funções e obras) com a senha `Rottas@2026`, que o app obriga a trocar no primeiro acesso.

A importação **apaga e regrava** os dados do app (unidades, clientes, tarefas, laudos, horários, exceções, áreas). Mantém logins, funções, acessos às obras e a foto/configuração das obras que já existem. Obras que não estão nos CSV são apagadas. Serve também para **voltar ao estado dos CSV** depois que o app já está em uso.
Não rode o `03_usuarios_antigos.sql` de novo numa restauração (ele recoloca a senha provisória).
Os arquivos `02_dados_*.sql` e os CSV têm dados pessoais de clientes: **não suba no GitHub** (o `.gitignore` já bloqueia).

## Publicar uma nova versão

Altere os arquivos, troque `?v=2.1.54` no `index.html` pela nova versão (força o navegador a baixar de novo) e faça commit/push: a Vercel publica sozinha.
