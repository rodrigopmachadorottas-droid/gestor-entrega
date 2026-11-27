/* =====================================================================
   DESFAZER MOVIMENTAÇÕES (só admin)
   No histórico do popup da unidade/área, o admin escolhe uma movimentação
   e o app desfaz ela e todas as que vieram depois (de trás para frente),
   calculando como cada campo estava antes de cada uma. A etapa volta
   sozinha. No banco, a função admin_desfazer_tarefas (SQL 18) apaga as
   tarefas, acerta os campos e guarda tudo em tarefas_desfeitas.
   ===================================================================== */
const DESF_CAMPOS_UND = ["sub_etapa", "rep_teste_esgoto", "rep_teste_aguafria", "rep_teste_dreno", "rep_teste_eletrico", "rep_teste_gas", "rep_vistoria_at", "rep_vistoria_previa", "agendamento", "rep_vistoria_cliente"];
const DESF_CAMPOS_AC = ["sub_etapa", "rep_vistoria_qualidade", "rep_vistoria_arq", "agendamento", "rep_vistoria_sindico"];
function nomeCampoDesf(ctx, k){
  if(k === "sub_etapa") return "Etapa";
  const te = TESTES.find(t => t.col === k); if(te) return te.nome;
  return { rep_vistoria_at:"Vistoria Qualidade", rep_vistoria_previa:"Vistoria Prévia", rep_vistoria_cliente:"Vistoria Cliente", rep_vistoria_qualidade:"Vistoria Qualidade",
    rep_vistoria_arq:"Vistoria Arquitetura", rep_vistoria_sindico:"Vistoria Síndico", agendamento:ctx === "ac" ? "Agendamento Síndico" : "Agendamento Cliente", entrega:"Entrega das Chaves" }[k] || k;
}
const valorCampoDesf = (ctx, k, v) => k === "sub_etapa" ? ((ctx === "ac" ? ETAPA_AC : ETAPA)[v] || {}).n || v : (v || "(vazio)");
const ordemTarefa = (a, b) => String(a.data).localeCompare(String(b.data)) || a.id - b.id;

// como o registro estava ANTES da tarefa t (s = como está depois dela)
function antesDaTarefa(ctx, reg, s, t, T){
  const c = t.coluna || "", a = t.acao, b = { ...s };
  if(t.etapa_antiga != null) b.sub_etapa = t.etapa_antiga;
  const n = col => repN(s[col]) || t.repeticao || 1, pend = col => `Pendente ${n(col)}°`, repAnt = col => `Reprovado ${Math.max(1, n(col) - 1)}°`;
  const ultAg = () => { const ag = T.filter(x => x.coluna === "agendamento" && x.acao === "agendar" && ordemTarefa(x, t) < 0).at(-1); return ag ? ag.agendamento || "" : ""; };
  if(ctx === "ac"){
    const sind = "rep_vistoria_sindico", m = repN(s[sind]) || 1;
    if(c === ""){ if(a === "liberar") b.rep_vistoria_qualidade = ""; else if(a === "cancelar") b.rep_vistoria_qualidade = "Pendente 1°"; }
    else if(c === "rep_vistoria_qualidade"){ if(a === "aprovar"){ b[c] = pend(c); if(!areaDeBloco(reg)) b.rep_vistoria_arq = ""; } else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir") b[c] = repAnt(c); }
    else if(c === "rep_vistoria_arq"){ if(a === "aprovar"){ b[c] = pend(c); b.agendamento = ""; } else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir") b[c] = repAnt(c); }
    else if(c === "agendamento"){ if(a === "agendar"){ b.agendamento = "Pendente"; b[sind] = m > 1 ? `Pendente ${m}°` : ""; } else if(a === "cancelar"){ b.agendamento = ultAg(); b[sind] = `Pendente ${m}°`; } }
    else if(c === sind){ if(a === "aprovar"){ b[c] = pend(c); b.agendamento = ultAg(); } else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir"){ b[c] = repAnt(c); b.agendamento = ultAg(); } }
    return b;
  }
  const cli = "rep_vistoria_cliente", cfg = (obraById(reg.id_obra) || {}).config || {};
  if(c.startsWith("rep_teste_")){
    if(a === "liberar") b[c] = ""; else if(a === "cancelar") b[c] = "Pendente 1°";
    else if(a === "aprovar" || a === "reprovar") b[c] = pend(c); else if(a === "corrigir") b[c] = repAnt(c);
  } else if(c === ""){
    if(a === "finalizar"){ b.rep_vistoria_at = ""; if(t.etapa_nova === 5) b.agendamento = ""; }
    else if(a === "cancelar") b.rep_vistoria_at = "Pendente 1°";
  } else if(c === "rep_vistoria_at"){
    if(a === "aprovar"){ b[c] = pend(c); if(cfg.previa) b.rep_vistoria_previa = ""; else b.agendamento = ""; }
    else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir"){ b[c] = repAnt(c); b.agendamento = ""; }
  } else if(c === "rep_vistoria_previa"){
    if(a === "aprovar"){ b[c] = pend(c); b.agendamento = ""; } else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir"){ b[c] = repAnt(c); b.agendamento = ""; }
  } else if(c === "agendamento"){
    const m = repN(s[cli]) || 1;
    if(a === "agendar"){ b.agendamento = "Pendente"; b[cli] = m > 1 ? `Pendente ${m}°` : ""; }
    else if(a === "cancelar" || a === "ausente"){ b.agendamento = ultAg(); b[cli] = `Pendente ${m}°`; }
  } else if(c === cli){
    if(a === "aprovar"){ b[c] = pend(c); b.agendamento = ultAg(); } else if(a === "reprovar") b[c] = pend(c); else if(a === "corrigir"){ b[c] = repAnt(c); b.agendamento = ultAg(); }
  }
  return b;
}
// plano: a partir da tarefa escolhida, desfaz ela e as seguintes
function planoDesfazer(ctx, id, tid){
  const reg = ctx === "ac" ? DB.areas.find(a => a.id === id) : DB.unidades.find(u => u.id === id); if(!reg) return null;
  const T = tarefasDe(ctx, id).filter(t => t.acao !== "financeiro").sort(ordemTarefa), i = T.findIndex(t => t.id === tid); if(i < 0) return null;
  const rem = T.slice(i), campos = ctx === "ac" ? DESF_CAMPOS_AC : DESF_CAMPOS_UND;
  const atual = Object.fromEntries(campos.map(k => [k, reg[k] ?? ""]));
  let s = { ...atual }; [...rem].reverse().forEach(t => { s = antesDaTarefa(ctx, reg, s, t, T); });
  const mud = campos.filter(k => String(s[k] ?? "") !== String(atual[k] ?? ""));
  return { reg, rem, atual, novo:s, mud, antes:Object.fromEntries(mud.map(k => [k, atual[k]])), depois:Object.fromEntries(mud.map(k => [k, s[k]])) };
}
function popupDesfazer(){
  if(S.desf.troca) return popupTroca();
  if(S.desf.remIni) return popupRemoverIni();
  const D = S.desf, P = planoDesfazer(D.ctx, D.id, D.tid); if(!P) return "";
  const nome = D.ctx === "ac" ? P.reg.descricao : `${nivel1Nome(P.reg)} · ${P.reg.unidade}`;
  const secao = t => t.coluna ? nomeCampoDesf(D.ctx, t.coluna) : D.ctx === "ac" ? "Liberação Local" : "Finalizando Unidade";
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Desfazer movimentações"><div class="scrim" data-act="desffechar"></div><div class="box sm2">
    <div class="mhead"><div class="t"><b class="conf-t">Desfazer movimentações</b><div class="small muted">${esc(nome)} · ID ${P.reg.id}</div></div><button class="iconbtn" data-act="desffechar" aria-label="Fechar">${IC.close}</button></div>
    <div class="mbody">
      <div class="field"><label>Vão ser apagadas (${P.rem.length})</label><ul class="desf-lista">${P.rem.map(t => `<li><b class="tnum">${fmtDT(new Date(t.data))}</b> · ${esc(secao(t))} · <span class="act ${ACAO_CLS[t.acao] || ""}">${esc(t.acao)}</span> · ${esc(nomeUsuario(t.autor))}${t.repeticao ? ` <span class="muted small">(${t.repeticao}ª)</span>` : ""}</li>`).join("")}</ul>
      ${P.rem.length > 1 ? `<span class="small muted">Para desfazer uma movimentação, as que vieram depois dela também são desfeitas.</span>` : ""}</div>
      <div class="field"><label>Como fica</label>${P.mud.length ? `<table class="list desf-tab"><tbody>${P.mud.map(k => `<tr><td>${esc(nomeCampoDesf(D.ctx, k))}</td><td class="muted">${esc(valorCampoDesf(D.ctx, k, P.atual[k]))}</td><td>→</td><td><b>${esc(valorCampoDesf(D.ctx, k, P.novo[k]))}</b></td></tr>`).join("")}</tbody></table>` : `<span class="small muted">Nenhum campo muda; só o histórico.</span>`}</div>
      <div class="aviso-box">As tarefas somem do histórico. Uma cópia fica guardada no Supabase (tabela tarefas_desfeitas), mas não dá para desfazer pelo app.</div></div>
    <div class="mfoot"><button class="btn ghost" data-act="desffechar">Cancelar</button><button class="btn bad" data-act="desfok">Desfazer ${P.rem.length} movimentaç${P.rem.length > 1 ? "ões" : "ão"}</button></div></div></div>`;
}
async function executarDesfazer(){
  const D = S.desf, P = planoDesfazer(D.ctx, D.id, D.tid); if(!P) return;
  if(API.ocupado || (API.fila && API.fila.length)){ toast("Aviso", "Espere terminar de salvar", "Tente de novo em alguns segundos."); return; }
  const ids = P.rem.map(t => t.id);
  S.carregando = "Desfazendo..."; render();
  try{
    if(!MODO_DEMO){ const { error } = await sb.rpc("admin_desfazer_tarefas", { p_tipo:D.ctx === "ac" ? "area" : "unidade", p_id:P.reg.id, p_tarefas:ids, p_antes:P.antes, p_depois:P.depois }); if(error) throw error; }
    Object.assign(P.reg, P.depois);
    const set = new Set(ids);
    if(D.ctx === "ac") DB.tarefas_ac = DB.tarefas_ac.filter(t => !set.has(t.id));
    else { DB.tarefas = DB.tarefas.filter(t => !set.has(t.id)); DB.laudos = (DB.laudos || []).filter(l => !set.has(l.id_tarefa)); }
    if(MODO_DEMO) salvarLocal();
    S.desf = null; toast("Sucesso", `${ids.length} movimentaç${ids.length > 1 ? "ões desfeitas" : "ão desfeita"}`, P.mud.includes("sub_etapa") ? `Voltou para ${valorCampoDesf(D.ctx, "sub_etapa", P.novo.sub_etapa)}` : "");
  }catch(e){ toast("Erro", "Não foi possível desfazer", /admin_desfazer/.test(String(e && e.message)) ? "Rode o 18_atualizacao_2.1.30.sql no Supabase." : msgErro(e)); if(/conflito/.test(String(e && e.message))){ S.desf = null; try{ await API.carregar(); }catch(_){} } }
  S.carregando = "";
}
/* ---------- TROCAR O RESULTADO (só admin) ----------
   Apertou Reprovar em vez de Aprovar (ou o contrário) na última movimentação:
   troca só o resultado, sem perder checklist, fotos, assinatura e campos.
   A etapa e os status ficam como se o botão certo tivesse sido apertado.
   No banco: admin_trocar_resultado (SQL 24). */
IC.troca = sv('<path d="M7 4L3 8l4 4"/><path d="M3 8h13a4 4 0 014 4"/><path d="M17 20l4-4-4-4"/><path d="M21 16H8a4 4 0 01-4-4"/>');
function planoTroca(ctx, id, tid){
  const P = planoDesfazer(ctx, id, tid); if(!P || P.rem.length !== 1) return null;
  const t = P.rem[0]; if(t.acao !== "aprovar" && t.acao !== "reprovar") return null;
  const nova = t.acao === "aprovar" ? "reprovar" : "aprovar", base = { ...P.reg, ...P.novo };
  const fim = ctx === "ac" ? estadoAposAC(base, nova, t.coluna || "") : estadoAposUnd(base, nova, t.coluna || "");
  const campos = ctx === "ac" ? DESF_CAMPOS_AC : DESF_CAMPOS_UND, mud = campos.filter(k => String(fim[k] ?? "") !== String(P.atual[k] ?? ""));
  const ck = Array.isArray(t.checklist) ? t.checklist : null, rep = ck ? ck.filter(ckProb) : [];
  const aviso = !ck ? "" : nova === "aprovar" && rep.some(x => x.cat === "construtivo") ? `O checklist tem item construtivo reprovado (${rep.filter(x => x.cat === "construtivo").map(x => x.item).join(", ")}). Normalmente o app não deixaria aprovar.`
    : nova === "reprovar" && !rep.length ? "O checklist não tem nenhum item reprovado." : "";
  return { reg:P.reg, t, nova, atual:P.atual, fim, mud, aviso, antes:Object.fromEntries(mud.map(k => [k, P.atual[k] ?? ""])), depois:Object.fromEntries(mud.map(k => [k, fim[k]])) };
}
// só a última movimentação (aprovação ou reprova) mostra o botão
function podeTrocar(ctx, id, tid, col){
  const T = tarefasDe(ctx, id).filter(t => t.acao !== "financeiro").sort(ordemTarefa), t = T.at(-1);
  return !!t && t.id === tid && (t.acao === "aprovar" || t.acao === "reprovar") && (col == null || (t.coluna || "") === col);
}
function popupTroca(){
  const D = S.desf, P = planoTroca(D.ctx, D.id, D.tid); if(!P) return "";
  const nome = D.ctx === "ac" ? P.reg.descricao : `${nivel1Nome(P.reg)} · ${P.reg.unidade}`, t = P.t, ap = P.nova === "aprovar";
  const res = a => `<span class="act ${a === "aprovar" ? "s-ok" : "s-bad"}">${a === "aprovar" ? "Aprovado" : "Reprovado"}</span>`;
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Trocar resultado"><div class="scrim" data-act="desffechar"></div><div class="box sm2">
    <div class="mhead"><div class="t"><b class="conf-t">Trocar resultado</b><div class="small muted">${esc(nome)} · ID ${P.reg.id}</div></div><button class="iconbtn" data-act="desffechar" aria-label="Fechar">${IC.close}</button></div>
    <div class="mbody">
      <div class="field"><label>${esc(t.coluna ? nomeCampoDesf(D.ctx, t.coluna) : "Etapa")}${t.repeticao ? ` · ${t.repeticao}ª` : ""} · ${fmtDT(new Date(t.data))} · ${esc(nomeUsuario(t.autor))}</label>
        <div class="troca-res">${res(t.acao)}<span>→</span>${res(P.nova)}</div></div>
      <div class="field"><label>Como fica</label>${P.mud.length ? `<table class="list desf-tab"><tbody>${P.mud.map(k => `<tr><td>${esc(nomeCampoDesf(D.ctx, k))}</td><td class="muted">${esc(valorCampoDesf(D.ctx, k, P.atual[k]))}</td><td>→</td><td><b>${esc(valorCampoDesf(D.ctx, k, P.fim[k]))}</b></td></tr>`).join("")}</tbody></table>` : `<span class="small muted">Nenhum campo muda; só o resultado no histórico.</span>`}</div>
      ${P.aviso ? `<div class="aviso-box">${esc(P.aviso)}</div>` : ""}
      <span class="small muted">Checklist, fotos, assinatura, campos e observações ficam como estão. O histórico mostra que o resultado foi corrigido pelo admin.</span></div>
    <div class="mfoot"><button class="btn ghost" data-act="desffechar">Cancelar</button><button class="btn ${ap ? "ok" : "bad"}" data-act="trocaok">Trocar para ${ap ? "Aprovado" : "Reprovado"}</button></div></div></div>`;
}
async function executarTroca(){
  const D = S.desf, P = planoTroca(D.ctx, D.id, D.tid); if(!P) return;
  if(API.ocupado || (API.fila && API.fila.length)){ toast("Aviso", "Espere terminar de salvar", "Tente de novo em alguns segundos."); return; }
  S.carregando = "Trocando o resultado..."; render();
  try{
    let novo;
    if(!MODO_DEMO){ const { data, error } = await sb.rpc("admin_trocar_resultado", { p_tipo:D.ctx === "ac" ? "area" : "unidade", p_id:P.reg.id, p_tarefa:P.t.id, p_antes:P.antes, p_depois:P.depois }); if(error) throw error; novo = normTarefa(data); }
    else novo = { ...P.t, id:nextId(D.ctx === "ac" ? "tarefas_ac" : "tarefas"), acao:P.nova, etapa_nova:P.fim.sub_etapa,
      campos:[...(P.t.campos || []), { r:"Resultado corrigido pelo admin", v:`${P.nova === "aprovar" ? "Reprovado → Aprovado" : "Aprovado → Reprovado"} · ${REAL_USER} · ${fmtDT(new Date())}` }] };
    const L = D.ctx === "ac" ? DB.tarefas_ac : DB.tarefas, i = L.indexOf(P.t);
    if(D.ctx !== "ac") (DB.laudos || []).forEach(l => { if(l.id_tarefa === P.t.id) l.id_tarefa = novo.id; });
    if(i >= 0) L[i] = novo; else L.push(novo);
    Object.assign(P.reg, P.depois);
    if(MODO_DEMO) salvarLocal();
    S.desf = null; toast("Sucesso", `Resultado trocado para ${P.nova === "aprovar" ? "Aprovado" : "Reprovado"}`, P.mud.includes("sub_etapa") ? `Etapa: ${valorCampoDesf(D.ctx, "sub_etapa", P.fim.sub_etapa)}` : "");
  }catch(e){ toast("Erro", "Não foi possível trocar o resultado", /admin_trocar/.test(String(e && e.message)) ? "Rode o 24_atualizacao_2.1.45.sql no Supabase." : msgErro(e)); if(/conflito|nao_ultima/.test(String(e && e.message))){ S.desf = null; try{ await API.carregar(); }catch(_){} } }
  S.carregando = "";
}

/* ---------- REMOVER INICIAR DUPLICADO (só admin) ----------
   Duas pessoas tocaram em Iniciar vistoria na mesma vistoria (ex.: o responsável
   estava sem internet e não viu que o RC já tinha iniciado). Remove só aquela
   movimentação, sem desfazer as que vieram depois. O Iniciar não muda nenhum
   campo da unidade, então nada mais muda. Usa admin_desfazer_tarefas (SQL 18). */
IC.lixo = IC.trash || sv('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>');
function podeRemoverIni(ctx, id, tid){
  if(ctx === "ac") return false;
  const t = DB.tarefas.find(x => x.id === tid); if(!t || t.acao !== "iniciar" || t.coluna !== "rep_vistoria_cliente") return false;
  return DB.tarefas.some(x => x.id !== tid && x.id_unidade === id && x.acao === "iniciar" && x.coluna === "rep_vistoria_cliente" && x.repeticao === t.repeticao);
}
function popupRemoverIni(){
  const D = S.desf, t = DB.tarefas.find(x => x.id === D.tid), u = DB.unidades.find(x => x.id === D.id); if(!t || !u) return "";
  const outros = DB.tarefas.filter(x => x.id !== t.id && x.id_unidade === u.id && x.acao === "iniciar" && x.coluna === "rep_vistoria_cliente" && x.repeticao === t.repeticao);
  const temLaudo = (DB.laudos || []).some(l => l.id_tarefa === t.id);
  const lin = x => `<li><b class="tnum">${fmtDT(new Date(x.data))}</b> · ${esc(nomeUsuario(x.autor))} iniciou · responsável: ${esc(nomeUsuario(x.responsavel || ""))}</li>`;
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Remover início duplicado"><div class="scrim" data-act="desffechar"></div><div class="box sm2">
    <div class="mhead"><div class="t"><b class="conf-t">Remover início duplicado</b><div class="small muted">${esc(nivel1Nome(u))} · ${esc(u.unidade)} · ${t.repeticao || 1}ª vistoria</div></div><button class="iconbtn" data-act="desffechar" aria-label="Fechar">${IC.close}</button></div>
    <div class="mbody">
      <div class="field"><label>Vai ser removida</label><ul class="desf-lista">${lin(t)}</ul></div>
      <div class="field"><label>Continua${outros.length > 1 ? "m" : ""}</label><ul class="desf-lista">${outros.map(lin).join("")}</ul></div>
      ${temLaudo ? `<div class="aviso-box">Este início registrou um laudo de engenheiro pendente; ele sai junto.</div>` : ""}
      <span class="small muted">Só esta movimentação sai do histórico. A etapa e o resto do histórico não mudam. Uma cópia fica guardada no Supabase (tabela tarefas_desfeitas).</span></div>
    <div class="mfoot"><button class="btn ghost" data-act="desffechar">Cancelar</button><button class="btn bad" data-act="reminiok">Remover</button></div></div></div>`;
}
async function executarRemoverIni(){
  const D = S.desf; if(!podeRemoverIni(D.ctx, D.id, D.tid)) return;
  if(API.ocupado || (API.fila && API.fila.length)){ toast("Aviso", "Espere terminar de salvar", "Tente de novo em alguns segundos."); return; }
  S.carregando = "Removendo..."; render();
  try{
    if(!MODO_DEMO){ const { error } = await sb.rpc("admin_desfazer_tarefas", { p_tipo:"unidade", p_id:D.id, p_tarefas:[D.tid], p_antes:{}, p_depois:{} }); if(error) throw error; }
    DB.tarefas = DB.tarefas.filter(t => t.id !== D.tid); DB.laudos = (DB.laudos || []).filter(l => l.id_tarefa !== D.tid);
    if(MODO_DEMO) salvarLocal();
    S.desf = null; toast("Sucesso", "Início duplicado removido", "");
  }catch(e){ toast("Erro", "Não foi possível remover", msgErro(e)); }
  S.carregando = "";
}

// botão no histórico (só para admin de verdade, não na simulação de outro usuário)
const btnDesfazer = (ctx, m, id, col) => m.tid == null || !souAdminReal() || S.user !== REAL_USER ? "" :
  (podeRemoverIni(ctx, id, m.tid) ? `<button class="mv-del" data-act="remini" data-id="${id}" data-tid="${m.tid}" title="Remover só este início (duplicado)" aria-label="Remover este início duplicado">${IC.lixo}</button>` : "")
  + (podeTrocar(ctx, id, m.tid, col) ? `<button class="mv-del mv-troca" data-act="trocares" data-ctx="${ctx}" data-id="${id}" data-tid="${m.tid}" title="Trocar resultado (apertou o botão errado)" aria-label="Trocar o resultado desta movimentação">${IC.troca}</button>` : "")
  + `<button class="mv-del" data-act="desfazer" data-ctx="${ctx}" data-id="${id}" data-tid="${m.tid}" title="Desfazer a partir daqui (tarefa ${m.tid})" aria-label="Desfazer esta movimentação">${IC.undo}</button>`;
Object.assign(ACOES_EXTRA, {
  desfazer(el, id, e){ if(e) e.stopPropagation(); S.desf = { ctx:el.dataset.ctx, id, tid:+el.dataset.tid }; },
  remini(el, id, e){ if(e) e.stopPropagation(); S.desf = { ctx:"und", id, tid:+el.dataset.tid, remIni:true }; },
  reminiok(){ return executarRemoverIni(); },
  trocares(el, id, e){ if(e) e.stopPropagation(); S.desf = { ctx:el.dataset.ctx, id, tid:+el.dataset.tid, troca:true }; },
  trocaok(){ return executarTroca(); },
  desffechar(){ S.desf = null; },
  desfok(){ return executarDesfazer(); }
});
document.addEventListener("keydown", e => { if(e.key !== "Escape" || !S.desf) return; e.stopImmediatePropagation(); S.desf = null; render(); }, true);
