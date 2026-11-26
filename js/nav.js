/* =====================================================================
   NAVEGAÇÃO (botão Voltar do celular e do navegador)
   Cada mudança de tela, obra, unidade aberta ou popup vira um passo no
   histórico do navegador. Voltar fecha o popup/menu aberto ou volta para
   a tela anterior, em vez de fechar o app. Fechar um popup pelo X também
   "volta" um passo, para o histórico não crescer à toa.
   ===================================================================== */
const NAV = { pilha:[], restaurando:false };
// tudo que é "por cima" da tela (Voltar fecha)
const navOverlays = () => [S.conf, S.ag, S.loc && S.loc.modal, S.loc && S.loc.cfgAberta, S.fin && S.fin.mot, S.fin && S.fin.imp, S.colsCfg, S.pdfCfg, S.exp, OFF.ver, S.desf, S.fluxo,
  S.ckVer, S.fotoVer, S.laudoRec, S.imp, S.indLista, S.lote && S.lote.conf, S.menuAcoes, S.manutCfg, S.homeInd, S.adminPanel, S.senhaModal, S.screen === "agenda" && S.agd && S.agd.det && window.innerWidth <= 860];
function navEstado(){
  return { screen:S.screen, obraId:S.obraId || null, popup:S.popup ? { tipo:S.popup.tipo, id:S.popup.id } : null, drawer:!!S.drawer, nav:!!S.nav, modal:navOverlays().filter(Boolean).length };
}
function navFecharOverlays(){
  S.conf = null; S.ag = null; if(S.loc){ S.loc.modal = null; S.loc.cfgAberta = false; } if(S.fin){ S.fin.mot = null; S.fin.imp = null; }
  S.colsCfg = null; S.pdfCfg = null; S.exp = null; OFF.ver = false; S.desf = null; S.fluxo = null; S.ckVer = null; S.fotoVer = null; S.laudoRec = null; S.imp = null;
  S.indLista = null; if(S.lote) S.lote.conf = null; S.menuAcoes = false; S.manutCfg = null; S.homeInd = null; S.adminPanel = false; S.senhaModal = null; if(S.agd) S.agd.det = false;
}
// chamado no fim de cada render
function navSync(){
  if(MODO_DEMO && !window.history) return;
  if(S.auth.tela){ NAV.pilha = []; return; }
  const st = navEstado(), k = JSON.stringify(st);
  if(NAV.restaurando){ NAV.restaurando = false; NAV.pilha[NAV.pilha.length - 1] = k; return; }
  const n = NAV.pilha.length;
  if(!n){ NAV.pilha = [k]; try{ history.replaceState({ ge:st }, ""); }catch(_){} return; }
  if(NAV.pilha[n - 1] === k) return;
  if(n > 1 && NAV.pilha[n - 2] === k){ NAV.pilha.pop(); NAV.pulaPop = true; try{ history.back(); }catch(_){} return; }   // fechou pelo X: volta um passo
  NAV.pilha.push(k); try{ history.pushState({ ge:st }, ""); }catch(_){}
}
window.addEventListener("popstate", e => {
  if(NAV.pulaPop){ NAV.pulaPop = false; return; }
  const st = e.state && e.state.ge; if(!st || S.auth.tela) return;
  if(NAV.pilha.length > 1) NAV.pilha.pop();
  // não perde o que está sendo preenchido sem avisar
  if(S.conf && !st.modal && (S.conf.f && (Object.keys(S.conf.f.v || {}).length || Object.keys(S.conf.f.ck || {}).length || S.conf.f.sig || (S.conf.f.anexos || []).length)) && !NAV.confirmouSair){
    NAV.confirmouSair = true; NAV.pilha.push(JSON.stringify(navEstado())); try{ history.pushState({ ge:navEstado() }, ""); }catch(_){}
    toast("Aviso", "O formulário tem coisas preenchidas", "Toque em Voltar de novo para fechar sem salvar."); return; }
  NAV.confirmouSair = false;
  if(!st.modal) navFecharOverlays();
  S.drawer = st.drawer; S.nav = st.nav;
  if(st.obraId !== S.obraId || st.screen !== S.screen){ S.obraId = st.obraId; S.screen = st.screen; }
  S.popup = st.popup ? (S.popup && S.popup.id === st.popup.id && S.popup.tipo === st.popup.tipo ? S.popup : { ...st.popup }) : null;
  if(S.popup && !(S.popup.tipo === "und" ? DB.unidades : DB.areas).some(x => x.id === S.popup.id)) S.popup = null;
  if(S.obraId && !obraById(S.obraId)){ S.obraId = null; S.screen = "home"; }
  NAV.restaurando = true; render();
});
