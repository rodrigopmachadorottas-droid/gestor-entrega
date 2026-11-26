/* =====================================================================
   SEM INTERNET (fila no aparelho)
   - Ação do fluxo (iniciar, vistoriar, aprovar, agendar...) que não consegue
     ser enviada por falta de internet vai para a FILA do aparelho (IndexedDB),
     com fotos, assinatura e a hora em que foi feita. A tela já mostra o
     resultado ("aguardando envio") e nada do que foi preenchido se perde.
   - Quando a internet volta (ou a cada 20 s), o app envia a fila na ordem.
     Antes de aplicar, confere a unidade com o servidor: se só mudou o
     financeiro, refaz a etapa com o valor atual; se alguém mexeu na mesma
     etapa (ausente, cancelou, outro registrou), o item fica como CONFLITO
     (guardado) para o admin ver.
   - O app guarda no aparelho uma cópia dos dados a cada carga. Se abrir sem
     internet, entra com essa cópia (precisa ter entrado com internet antes).
   - sw.js guarda os arquivos do app para abrir sem internet.
   ===================================================================== */
const OFF = { fila:[], offline:false, enviando:false, snapEm:0, ver:false, refs:{} };
const ehErroRede = e => { const m = String((e && (e.message || e.error_description || e.msg || e.name)) || e || "");
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|AuthRetryableFetchError|timeout|abort|TypeError: Failed/i.test(m); };

/* ---------- IndexedDB (chave → valor) ---------- */
let _idb = null;
function idb(){ if(_idb) return _idb;
  _idb = new Promise((ok, falha) => { const r = indexedDB.open("gestor-entrega", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
  return _idb; }
async function idbGet(k){ try{ const d = await idb(); return await new Promise((ok, falha) => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => falha(q.error); }); }catch(e){ console.warn("idb", e); return null; } }
async function idbSet(k, v){ const d = await idb(); return new Promise((ok, falha) => { const tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => ok(); tx.onerror = () => falha(tx.error); tx.onabort = () => falha(tx.error); }); }

/* ---------- fila ---------- */
const offPend = () => OFF.fila.filter(x => x.estado === "aguardando");
const offNome = it => { if(it.tipo === "area"){ const a = DB.areas.find(z => z.id === it.id); return a ? a.descricao : "Área comum"; }
  const u = DB.unidades.find(z => z.id === it.id); return u ? `${nivel1Nome(u)} · ${u.unidade}` : `Unidade ${it.id}`; };
const offEtapa = it => it.tipo === "area" ? (nomeCampoDesf("ac", it.col) || "Liberação Local") : it.col === "entrega" ? "Entrega das Chaves" : (nomeCampoDesf("und", it.col) || "Finalizando Unidade");
async function offPersistir(){ try{ await idbSet("fila:" + REAL_USER, OFF.fila.map(x => ({ ...x }))); }catch(e){ console.error(e); toast("Erro", "Não foi possível guardar no aparelho", msgErro(e)); } }
async function offCarregarFila(){
  const L = await idbGet("fila:" + REAL_USER); OFF.fila = Array.isArray(L) ? L : [];
  OFF.fila.forEach(it => fotosVivas(it.tarefa));
}
// fotos guardadas como arquivo: recria o endereço para mostrar na tela
function fotosVivas(t){ if(!t) return;
  (t.checklist || []).forEach(x => (x.fotos || []).forEach(f => { if(f.file && !f.path) try{ f.url = URL.createObjectURL(f.file); }catch(_){} })); }
// ações feitas na tela → fila do aparelho (antes de enviar, para não perder nada se a internet cair no meio)
async function offGuardar(acoes){
  if(!acoes.length) return;
  acoes.forEach(a => { const t = a.tarefa;
    const it = { uid:"q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), criado:Date.now(), tipo:a.tipo, id:a.reg.id, idObra:a.reg.id_obra, acao:a.acao, col:a.col || "",
      antes:a.antes, depois:a.depois, laudo:a.laudo || null, tarefa:{ ...t }, quando:t.data, estado:"aguardando", erro:"", tentativas:0, semNet:!navigator.onLine || OFF.offline };
    it.nome = offNome(it); it.etapa = offEtapa(it); t._fila = it.uid; OFF.refs[it.uid] = { t, laudoLocal:a.laudoLocal || null }; OFF.fila.push(it); });
  await offPersistir();
}
// envia a fila, na ordem (roda na mesma "cadeia" das gravações para não atropelar)
function offEnviar(manual){
  if(MODO_DEMO || !sb || OFF.enviando || !offPend().length) return Promise.resolve();
  OFF.enviando = true; render();
  API.cadeia = API.cadeia.then(() => offEnviarAgora(manual)).catch(e => console.error(e)).finally(() => { OFF.enviando = false; render(); });
  return API.cadeia;
}
async function offEnviarAgora(manual){
  const estavaOff = OFF.offline || OFF.fila.some(x => x.semNet || x.tentativas);
  if(!navigator.onLine){ OFF.offline = true; if(manual) toast("Aviso", "Sem internet", "A fila continua guardada no aparelho."); return; }
  if(estavaOff){ try{ await sb.auth.getSession(); }catch(_){} }   // renova o login se ficou muito tempo sem internet
  let n = 0, recarregar = false;
  for(const it of offPend()){
    const ref = OFF.refs[it.uid];
    try{ await offEnviarItem(it, ref); OFF.fila = OFF.fila.filter(x => x !== it); delete OFF.refs[it.uid]; if(ref) delete ref.t._fila; n++; await offPersistir(); }
    catch(e){
      if(ref) it.tarefa = { ...ref.t };   // guarda as fotos que já subiram
      if(ehErroRede(e)){ OFF.offline = true; offPend().forEach(x => { x.semNet = true; }); await offPersistir();
        toast("Aviso", "Sem internet: guardado no aparelho", `${offPend().length} ação(ões) na fila. O envio é automático quando a internet voltar.`); break; }
      // feita agora, com internet: igual antes (avisa e recarrega); feita sem internet: fica guardada para o admin ver
      if(!it.semNet && it.tentativas === 0 && Date.now() - (it.criado || 0) < 120000){
        OFF.fila = OFF.fila.filter(x => x !== it); delete OFF.refs[it.uid]; recarregar = true; await offPersistir();
        if(/conflito/i.test(String(e && e.message))) toast("Aviso", "Alguém mexeu neste item antes de você", "Os dados foram atualizados. Confira e refaça a ação, se ainda fizer sentido.");
        else toast("Erro", "Não foi possível salvar", msgErro(e));
        continue; }
      it.tentativas++; it.estado = /conflito/i.test(String(e && e.message)) ? "conflito" : "erro"; it.erro = it.estado === "conflito" ? String(e.message).replace(/^.*?conflito:\s*/i, "") : msgErro(e); await offPersistir();
      toast("Aviso", `${it.nome}: não foi enviado`, it.erro);
    }
  }
  if(n || recarregar){ if(n) OFF.offline = false;
    const pend = offPend().length, prob = OFF.fila.filter(x => x.estado !== "aguardando").length;
    if(n && estavaOff) toast(prob ? "Aviso" : "Sucesso", `${n} ação(ões) guardada(s) no aparelho foram enviadas`, prob ? `${prob} com problema: toque no aviso da fila para ver.` : pend ? `${pend} ainda na fila.` : "Tudo sincronizado.");
    if(!pend && (estavaOff || recarregar)){ try{ await API.carregar(); }catch(_){} S.conf = null; }
  }
}
async function offEnviarItem(it, ref){
  const reg = { id:it.id, id_obra:it.idObra }, a = { tipo:it.tipo, reg, acao:it.acao, col:it.col, antes:it.antes, depois:it.depois, tarefa:ref ? ref.t : it.tarefa, laudo:it.laudo, laudoLocal:ref && ref.laudoLocal, dataReal:it.semNet ? it.quando : undefined };
  try{ await API.enviarAcao(a); }
  catch(e){
    if(!/conflito/i.test(String(e && e.message))) throw e;
    // alguém mexeu na unidade depois que a tela carregou: se não foi na mesma etapa, refaz com os dados atuais
    const { data:cur, error } = await sb.from(it.tipo === "area" ? "areas" : "unidades").select("*").eq("id", it.id).single(); if(error) throw error;
    const chaves = Object.keys(it.antes || {}).filter(k => k !== "financeiro_status");
    const mesma = chaves.every(k => String(cur[k] ?? "") === String(it.antes[k] ?? ""));
    if(!mesma){ const k = chaves.find(k => String(cur[k] ?? "") !== String(it.antes[k] ?? ""));
      throw new Error(`conflito: ${nomeCampoDesf(it.tipo === "area" ? "ac" : "und", k)} mudou de "${valorCampoDesf("und", k, it.antes[k])}" para "${valorCampoDesf("und", k, cur[k])}" enquanto estava sem internet`); }
    it.antes = Object.fromEntries(Object.keys(it.antes).map(k => [k, cur[k] ?? ""]));
    if(it.tipo === "unidade" && it.col === "rep_vistoria_cliente" && it.acao === "aprovar" && cur.sub_etapa === 6){ it.depois = { ...it.depois, sub_etapa:etapaPorFin(cur.financeiro_status) }; a.tarefa.etapa_nova = it.depois.sub_etapa; }
    a.antes = it.antes; a.depois = it.depois;
    await API.enviarAcao(a);
  }
}
// depois de recarregar do servidor, mostra de novo o que ainda está na fila
function offReaplicar(){
  offPend().forEach(it => { const reg = (it.tipo === "area" ? DB.areas : DB.unidades).find(z => z.id === it.id); if(!reg) return;
    Object.assign(reg, it.depois); const t = { ...it.tarefa, id:--API.tmp, _fila:it.uid }; fotosVivas(t);
    (it.tipo === "area" ? DB.tarefas_ac : DB.tarefas).push(t); });
}

/* ---------- cópia dos dados no aparelho ---------- */
let _snapT = null;
function offSalvarSnap(agora){
  if(MODO_DEMO || !DB || !S.perfil || !S.perfil.id) return;
  clearTimeout(_snapT);
  _snapT = setTimeout(async () => { try{ await idbSet("snap", { perfil:S.perfil, DB, em:Date.now() }); OFF.snapEm = Date.now(); }catch(e){ console.warn("snap", e); } }, agora ? 0 : 1500);
}
async function entrarOffline(){
  passo("Sem internet", "Abrindo com os dados guardados neste aparelho");
  const snap = await idbGet("snap"); let sess = null;
  try{ sess = (await sb.auth.getSession()).data.session; }catch(_){}
  if(!snap || !snap.DB || !snap.perfil || !sess || sess.user.id !== snap.perfil.id){
    S.auth = { tela:"erro", erro:"Sem internet e sem dados guardados neste aparelho. Abra o app uma vez com internet (com o seu login) para poder usar sem internet depois." }; render(); return; }
  S.perfil = snap.perfil; REAL_USER = snap.perfil.login; S.user = REAL_USER; aplicarPrefs(snap.perfil.prefs);
  DB = snap.DB; API.tirarFoto(); API.carregadoEm = snap.em; OFF.snapEm = snap.em; OFF.offline = true;
  await offCarregarFila(); DB.tarefas.forEach(fotosVivas);
  S.auth = { tela:null }; S.screen = "home"; S.obraId = null; resetFiltros(); render();
  toast("Aviso", "Sem internet", `Usando os dados guardados em ${fmtDTL(new Date(snap.em))}. As ações ficam no aparelho e são enviadas quando a internet voltar.`);
}

/* ---------- aviso na tela e popup da fila ---------- */
function offAviso(){
  if(MODO_DEMO || S.auth.tela) return "";
  const p = offPend().length, prob = OFF.fila.length - p;
  if(!OFF.offline && !OFF.fila.length) return "";
  // tocar fecha o aviso (volta sozinho quando muda alguma coisa: entra item na fila, envia, dá problema)
  const assin = `${OFF.offline}|${p}|${prob}|${OFF.enviando}`; if(OFF.fechado === assin) return "";
  const txt = OFF.offline ? `Sem internet${OFF.snapEm ? ` · dados de ${fmtDTL(new Date(OFF.snapEm))}` : ""}${p ? ` · ${p} aguardando envio` : ""}` : OFF.enviando ? `Enviando ${p} ação(ões)...` : p ? `${p} aguardando envio` : "";
  return `<button class="off-aviso ${OFF.offline ? "off" : prob ? "prob" : ""}" data-act="offfecharaviso" data-assin="${esc(assin)}" title="Toque para fechar. A lista fica no menu: Guardado no aparelho">${OFF.enviando ? `<span class="spin" aria-hidden="true"></span>` : `<i class="off-dot"></i>`}<span>${esc(txt || "Fila do aparelho")}${prob ? ` · <b>${prob} com problema</b>` : ""}</span><span class="off-x" aria-hidden="true">×</span></button>`;
}
function popupFila(){
  const L = OFF.fila, ic = { aguardando:"Aguardando envio", conflito:"Conflito", erro:"Erro" };
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="Fila do aparelho"><div class="scrim" data-act="offfechar"></div><div class="box sm2">
    <div class="mhead"><div class="t"><b class="conf-t">Guardado neste aparelho</b><div class="small muted">${OFF.offline ? "Sem internet agora. " : ""}O envio é automático quando há internet.</div></div><button class="iconbtn" data-act="offfechar" aria-label="Fechar">${IC.close}</button></div>
    <div class="mbody">${L.length ? `<ul class="off-lista">${L.map(it => `<li class="${it.estado}"><div><b>${esc(it.nome)}</b> · ${esc(it.etapa)} · <span class="act ${ACAO_CLS[it.acao] || ""}" style="min-width:0">${esc(it.acao)}</span>
        <div class="small muted">Feita em ${fmtDTL(new Date(it.quando))} · ${ic[it.estado] || it.estado}${it.erro ? `: ${esc(it.erro)}` : ""}</div></div>
        ${it.estado !== "aguardando" ? `<div class="row" style="gap:6px"><button class="btn sm ghost" data-act="offtentar" data-uid="${it.uid}">Tentar de novo</button>${souAdminReal() ? `<button class="btn sm ${OFF.descartar === it.uid ? "bad" : "ghost"}" data-act="offdescartar" data-uid="${it.uid}">${OFF.descartar === it.uid ? "Confirmar descarte" : "Descartar"}</button>` : ""}</div>` : ""}</li>`).join("")}</ul>`
      : `<div class="empty"><b>Nada guardado</b><span>Tudo o que foi feito neste aparelho já foi enviado.</span></div>`}
      ${L.some(x => x.estado === "conflito") ? `<span class="small muted">Conflito: alguém mexeu na mesma etapa enquanto este aparelho estava sem internet (ex.: marcou cliente ausente). Confira a unidade; o que foi preenchido continua guardado aqui. Só o admin descarta.</span>` : ""}</div>
    <div class="mfoot"><span class="small muted">${OFF.snapEm ? `Dados do aparelho de ${fmtDTL(new Date(OFF.snapEm))}` : ""}</span><span class="spacer"></span><button class="btn primary btn-ic" data-act="offenviar" ${offPend().length && !OFF.enviando ? "" : "disabled"}>${IC.upload}Enviar agora</button></div></div></div>`;
}
Object.assign(ACOES_EXTRA, {
  offver(){ OFF.ver = true; S.nav = false; },
  offfecharaviso(el){ OFF.fechado = el.dataset.assin; },
  offfechar(){ OFF.ver = false; OFF.descartar = null; },
  offenviar(){ return offEnviar(true); },
  offtentar(el){ const it = OFF.fila.find(x => x.uid === el.dataset.uid); if(!it) return; it.estado = "aguardando"; it.erro = ""; offPersistir(); return offEnviar(true); },
  async offdescartar(el){ if(!souAdminReal()) return; const uid = el.dataset.uid; if(OFF.descartar !== uid){ OFF.descartar = uid; return; }
    OFF.fila = OFF.fila.filter(x => x.uid !== uid); OFF.descartar = null; await offPersistir(); toast("Sucesso", "Item descartado da fila"); }
});

/* ---------- internet indo e voltando ---------- */
window.addEventListener("online", () => { if(MODO_DEMO) return; OFF.offline = false; render(); offEnviar(); });
window.addEventListener("offline", () => { if(MODO_DEMO) return; OFF.offline = true; render(); });
setInterval(() => { if(!MODO_DEMO && sb && navigator.onLine && offPend().length && !OFF.enviando && !S.auth.tela) offEnviar(); }, 20000);

/* ---------- arquivos do app guardados para abrir sem internet ---------- */
if("serviceWorker" in navigator && location.protocol !== "file:"){
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => {
      const lista = () => [location.pathname.replace(/[^/]*$/, ""), ...[...document.querySelectorAll("script[src],link[rel=stylesheet][href],link[rel=icon][href],link[rel=manifest],img[src]")].map(e => e.src || e.href)]
        .filter(u => u && (u.startsWith(location.origin) || u.startsWith("/")));
      const manda = sw => sw && sw.postMessage({ tipo:"guardar", urls:lista() });
      manda(reg.active || reg.waiting || reg.installing);
      navigator.serviceWorker.ready.then(r => manda(r.active));
    }).catch(e => console.warn("sw", e));
  });
}
