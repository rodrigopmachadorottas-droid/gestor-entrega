/* ================= EVENTOS ================= */
function trocarUsuario(login){ S.user=login; S.confirmReset=false; resetFiltros(); S.popup=null; S.lote={on:false,q:[]}; S.obraId=null; S.screen="home"; S.nav=false;
  toast("Info",login===REAL_USER?"Voltou para o seu acesso":"Simulando acesso",ME().nome); }
function aplicarTema(){ document.documentElement.dataset.theme=S.dark?"dark":"light"; const m=document.querySelector('meta[name="theme-color"]'); if(m) m.content=S.dark?"#212329":"#FF9114"; }
function aplicarPrefs(p){ p=p||{}; if(p.tema){ S.dark=p.tema==="dark"; aplicarTema(); try{localStorage.setItem("ge-tema",p.tema);}catch(_){} } }
const TELAS_INICIAIS=[["indicadores","Indicadores"],["unidades","Unidades"],["areas","Áreas Comuns"],["agenda","Agenda"]];
function telaInicialObra(){ const t=((S.perfil||{}).prefs||{}).tela; if(t==="areas"&&S.obraId&&!DB.areas.some(a=>a.id_obra===S.obraId)) return "indicadores"; if(t==="agenda"&&!can(ME(),"admin","obra","qualidade","rc","visualizador")) return "indicadores"; return TELAS_INICIAIS.some(x=>x[0]===t)?t:"indicadores"; }
// ao apagar unidades/áreas, some também o histórico e os laudos delas (no banco, um gatilho faz o mesmo)
function limparDependentes(unds,areas){ const U=new Set(unds||[]), A=new Set(areas||[]);
  if(U.size){ DB.tarefas=DB.tarefas.filter(t=>!U.has(t.id_unidade)); DB.laudos=(DB.laudos||[]).filter(l=>!U.has(l.id_unidade)); }
  if(A.size) DB.tarefas_ac=DB.tarefas_ac.filter(t=>!A.has(t.id_local)); }
function bloqueadoPorLote(){ if(S.lote.q.length){ toast("Aviso","Você tem ações em lote não salvas","Conclua ou toque em Cancelar antes de sair."); return true; } return false; }
function entrarObra(id){ S.obraId=id; S.screen=telaInicialObra(); S.nav=false; S.navObras=false; S.popup=null; S.busca=""; S.lote={on:false,q:[]}; S.acLote=null; S.fluxo=null; S.acFil=[]; S.loc={localId:null,n2:null,modal:null,cfgAberta:false}; S.hor=null; S.agd={mes:new Date(new Date().getFullYear(),new Date().getMonth(),1),dia:startOfDay(new Date()),busca:""}; resetFiltros(); }

document.addEventListener("click",e=>{
  const el=e.target.closest("[data-act]"); if(!el) return;
  const act=el.dataset.act, id=el.dataset.id?+el.dataset.id:null;
  const run={
    nav(){ if(!bloqueadoPorLote()){ S.nav=true; S.confirmReset=false; } },
    navclose(){ S.nav=false; S.navObras=false; },
    navobras(){ S.navObras=!S.navObras; },
    home(){ if(bloqueadoPorLote()) return; S.screen="home"; S.nav=false; S.navObras=false; S.popup=null; S.drawer=false; },
    adminpanel(){ if(!can(userByLogin(REAL_USER),"admin")) return; S.adminPanel=!S.adminPanel; S.simSel=""; S.confirmReset=false; },
    simular(){ if(!S.simSel){ toast("Erro","Selecione o usuário"); return; } trocarUsuario(S.simSel); S.adminPanel=false; },
    simvoltar(){ trocarUsuario(REAL_USER); S.adminPanel=false; },
    menuacoes(){ S.menuAcoes=!S.menuAcoes; },
    trocaobra(){ if(bloqueadoPorLote()) return; entrarObra(id); toast("Sucesso","Obra alterada",OBRA().nome); },
    ir(){ if(bloqueadoPorLote()) return; if(el.dataset.to==="clientes"&&!podeCadastrarClientes(ME())) return; if(el.dataset.to==="financeiro"&&!podeFinanceiro(ME())) return; if(el.dataset.to==="locais"&&!podeLocais(ME())) return; S.screen=el.dataset.to; S.nav=false; S.popup=null; S.drawer=false; if(S.screen==="horarios") S.hor=null; },
    tema(){ const v=el.dataset.v; S.dark = v? v==="dark" : !isDark(); aplicarTema(); try{localStorage.setItem("ge-tema",S.dark?"dark":"light");}catch(_){} API.salvarPrefs({tema:S.dark?"dark":"light"}); },
    telaini(){ API.salvarPrefs({tela:el.dataset.v}); toast("Sucesso","Tela inicial salva",TELAS_INICIAIS.find(x=>x[0]===el.dataset.v)[1]); },
    locaba(){ S.locAba=el.dataset.v; if(S.locAba==="ac") S.loc.localId="ac"; else if(S.loc.localId==="ac") S.loc.localId=null; },
    fotodel(){ API.removerMinhaFoto().then(()=>{ toast("Sucesso","Foto removida"); render(); }).catch(err=>toast("Erro","Não foi possível remover a foto",msgErro(err))); },

    agdinfo(){ S.agdInfo=!S.agdInfo; },
    laudoinfo(){ S.laudoInfo=!S.laudoInfo; },
    indmodo(){ S.ind.geralModo=el.dataset.v; },
    indlista(){ const c=IND_CEL[+el.dataset.i]; if(c) S.indLista={...c}; },
    indlistafechar(){ S.indLista=null; },
    agdabrir(){ S.popup={tipo:el.dataset.ac?"ac":"und",id}; S.agdInfo=false; },
    laudoaba(){ S.laudoAba=el.dataset.v; },
    laudoabrir(){ S.laudoRec={id,obs:"",arq:null}; },
    laudofechar(){ S.laudoRec=null; },
    laudook(){ const R=S.laudoRec, L=(DB.laudos||[]).find(z=>z.id===R.id); if(!L) return; S.carregando="Salvando...";
      API.laudoRecebido(L,R.obs,R.arq).then(()=>{ S.laudoRec=null; toast("Sucesso","Laudo marcado como recebido"); }).catch(err=>toast("Erro","Não foi possível salvar",msgErro(err))).finally(()=>{ S.carregando=""; render(); }); },
    sync(){ S.nav=false; if(MODO_DEMO){ carregarLocal(); toast("Sucesso","Informações da obra sincronizadas"); } else API.recarregar(true); },
    reset(){ if(!S.confirmReset){ S.confirmReset=true; return; } S.confirmReset=false; if(!MODO_DEMO) return; DB=gerarDadosTeste(); salvarLocal(); if(S.obraId) entrarObra(S.obraId); toast("Info","Dados de teste restaurados"); },
    obra(){ entrarObra(id); },
    drawer(){ S.drawer=!S.drawer; S.ddBloco=false; },
    ddbloco(){ S.ddBloco=!S.ddBloco; },
    limparfil(){ S.fil=filtrosPadrao(ME()); },
    filbloco(){ const b=el.dataset.b, L=S.fil.blocos; S.fil.blocos=L.includes(b)?L.filter(x=>x!==b):[...L,b]; },
    indbloco(){ const b=el.dataset.b, L=S.ind.fil.blocos; S.ind.fil.blocos=L.includes(b)?L.filter(x=>x!==b):[...L,b]; },
    indlimpar(){ S.ind.fil=filtrosPadrao(ME()); S.ind.ini=""; S.ind.fim=""; S.ind.ecIni=""; S.ind.ecFim=""; S.ind.ecHoras=[]; },
    indgrp(){ const f=el.dataset.f; S.ind.fechado[f]=!S.ind.fechado[f]; },
    abrirund(){ const x=DB.unidades.find(u=>u.id===id); if(ehHall(x)){ toast("Aviso","O HALL não tem fluxo de etapas"); return; } S.popup={tipo:"und",id}; },
    abrirac(){ S.popup={tipo:"ac",id}; },
    fecharpop(){ S.popup=null; S.ag=null; S.conf=null; },
    abrirconf(){ abrirConf(el.dataset.ctx,el.dataset.a,el.dataset.k); },
    conffechar(){ S.conf=null; },
    confok(){ return confirmarAcao(el.dataset.dec); },
    homeind(){ S.homeInd=S.homeInd?null:{etapa:"rep_teste_esgoto"}; },
    acaound(){
      const x=DB.unidades.find(u=>u.id===S.popup.id), a=el.dataset.a, col=el.dataset.col, k=el.dataset.k;
      if(a==="agendar"){ if(!x.id_cliente){ toast("Aviso","Essa unidade ainda não possui cliente cadastrado","Vincule o cliente em Clientes."); return; }
        S.ag=novoAg(x); return; }
      const f=document.getElementById(`obs-und-${k}`), isSel=f&&f.tagName==="SELECT";
      let obs=f?f.value.trim():"";
      if(isSel&&a==="reprovar"&&!obs){ toast("Erro","Selecione o motivo da reprova"); return; }
      if(isSel&&a!=="reprovar") obs="";
      const antes=x.sub_etapa; executarAcao(x,a,col,{autor:S.user,obs}); saveDB();
      toast("Sucesso",`${el.textContent.trim()}: ${x.unidade}`, x.sub_etapa!==antes?`Unidade passou para ${ETAPA[x.sub_etapa].n}`:"");
    },
    acaoac(){
      const ar=DB.areas.find(z=>z.id===S.popup.id), a=el.dataset.a, col=el.dataset.col, k=el.dataset.k;
      const obs=(document.getElementById(`obs-ac-${k}`)||{}).value||"";
      let ag="";
      if(a==="agendar"){ const v=(document.getElementById(`data-ac-${k}`)||{}).value; if(!v){ toast("Erro","Escolha a data da vistoria do síndico"); return; } const [y,m,d]=v.split("-"); ag=`${d}/${m}/${y}`; }
      executarAcaoAC(ar,a,col,{autor:S.user,obs:obs.trim(),agendamento:ag}); saveDB(); toast("Sucesso",`${el.textContent.trim()}: ${ar.descricao}`);
    },
    agfechar(){ S.ag=null; },
    agmes(){ const m=S.ag.mes; S.ag.mes=new Date(m.getFullYear(),m.getMonth()+ +el.dataset.d,1); },
    agdia(){ S.ag.dia=new Date(+el.dataset.t); S.ag.hora=null; },
    aghora(){ S.ag.hora=el.dataset.h; },
    agsalvar(){
      const A=S.ag; if(!A.dia||!A.hora){ toast("Erro","Selecione uma data e um horário"); return; }
      const x=DB.unidades.find(u=>u.id===A.id), str=fmtData(A.dia)+" "+A.hora, h=horariosDia(S.obraId,DIA_KEY[A.dia.getDay()]).find(z=>z.Horas===A.hora);
      if(h&&ocupacao(S.obraId,str,x.id)>=h.Pessoas){ toast("Erro","Esse horário já está lotado","Escolha outro horário."); return; }
      if(!can(ME(),"admin")&&!antecedenciaOk(str)){ toast("Erro",`Precisa de ${antecTxt(antecHoras())} de antecedência`,`Escolha um horário a partir de ${fmtDTL(new Date(Date.now()+antecHoras()*36e5))}.`); return; }
      const erro=validarCampos(A.def,A.f,"agendar"); if(erro){ toast("Erro",erro); return; }
      executarAcao(x,"agendar","agendamento",{autor:S.user,...coletarCampos(A.def,A.f),agendamento:str}); saveDB();
      S.ag=null; toast("Sucesso","Vistoria agendada",`${x.unidade} · ${str}`);
    },
    vistaund(){ S.vistaUnd=el.dataset.v; S.menuAcoes=false; try{ localStorage.setItem("ge-vista-und",S.vistaUnd); }catch(e){} },
    hiertog(){ const k=el.dataset.k, ab=el.getAttribute("aria-expanded")==="true"; (S.hier||(S.hier={}))[k]=!ab; },
    hiertodos(){ const v=el.dataset.v==="1"; S.hier={}; unidadesObra(true).forEach(x=>{ S.hier["b:"+nivel1Nome(x)]=v; S.hier["p:"+nivel1Nome(x)+"|"+x.nivel_2]=v; }); },
    lotecancel(){ S.lote={on:false,q:[]}; },
    lotecell(){ e.stopPropagation(); const col=el.dataset.col, q=S.lote.q, i=q.findIndex(z=>z.id===id&&z.col===col); if(i>=0) q.splice(i,1); else q.push({id,col}); },
    agdmes(){ const m=S.agd.mes; S.agd.mes=new Date(m.getFullYear(),m.getMonth()+ +el.dataset.d,1); },
    agdhoje(){ const n=new Date(); S.agd.mes=new Date(n.getFullYear(),n.getMonth(),1); S.agd.dia=startOfDay(n); },
    agddia(){ const d=new Date(+el.dataset.t); S.agd.dia=d; S.agd.det=true; if(d.getMonth()!==S.agd.mes.getMonth()) S.agd.mes=new Date(d.getFullYear(),d.getMonth(),1); },
    cfgtoggle(){ S.loc.cfgAberta=!S.loc.cfgAberta; },
    cfgtipo(){ const c=OBRA().config; c.tipo=el.dataset.v; if(c.tipo==="casa"&&!c.casasPorLinha) c.casasPorLinha=8; saveDB(); },
    locsel(){ S.loc.localId=id; S.loc.n2=+el.dataset.n; },
    locac(){ S.loc.localId="ac"; S.locAba="ac"; },
    acnova(){ S.loc.modal={tipo:"ac",id:null}; },
    acedit(){ S.loc.modal={tipo:"ac",id}; },
    acsalvar(){ salvarArea(); },
    acdel(){ if(!can(ME(),"admin")) return; const M=S.loc.modal; if(!M.del){ M.del=true; return; } DB.areas=DB.areas.filter(a=>a.id!==M.id); limparDependentes([],[M.id]); saveDB(); S.loc.modal=null; toast("Sucesso","Área comum excluída"); },
    locedit(){ S.loc.modal={tipo:"local",id}; },
    locnovo(){ S.loc.modal={tipo:"local",id:null}; setTimeout(()=>{ const i=document.getElementById("loc-n1"); if(i){ i.focus(); i.setSelectionRange(i.value.length,i.value.length); } },30); },
    undedit(){ S.loc.modal={tipo:"und",id}; },
    undnova(){ S.loc.modal={tipo:"und",id:null,sug:proximaUnidade()}; },
    locfechar(){ S.loc.modal=null; },
    undsalvar(){ const nome=document.getElementById("und-nome").value.trim().toUpperCase(); if(!nome){ toast("Erro","Informe o nome da unidade"); return; }
      const M=S.loc.modal;
      if(M.id){ DB.unidades.find(u=>u.id===M.id).unidade=nome; }
      else{ const casaO=OBRA().config.tipo==="casa"; if(DB.unidades.some(u=>u.nivel_1===S.loc.localId&&(casaO||u.nivel_2===S.loc.n2)&&u.unidade===nome)){ toast("Erro",casaO?"Já existe uma casa com esse nome nesta quadra":"Já existe uma unidade com esse nome neste pavimento"); return; }
        DB.unidades.push(novaUnidade(S.loc.localId,OBRA().config.tipo==="casa"?null:S.loc.n2,nome)); }
      saveDB(); S.loc.modal=null; toast("Sucesso","Unidade salva",nome); },
    unddel(){ if(!can(ME(),"admin")) return; const M=S.loc.modal; if(!M.del){ M.del=true; return; } DB.unidades=DB.unidades.filter(u=>u.id!==M.id); limparDependentes([M.id]); saveDB(); S.loc.modal=null; toast("Sucesso","Unidade excluída"); },
    locsalvar(){ const M=S.loc.modal, F=M.f, casa=OBRA().config.tipo==="casa", n1=(F.n1||"").trim();
      if(!n1||/^(bloco|quadra)$/i.test(n1)){ toast("Erro",casa?"Informe o nome da quadra":"Complete o nome do bloco (ex.: Bloco H)"); return; }
      let l=M.id?localById(M.id):null;
      if(DB.locais.some(x=>x.id_obra===S.obraId&&x!==l&&x.nivel1.toLowerCase()===n1.toLowerCase())){ toast("Erro","Já existe um local com esse nome"); return; }
      let niveis2="";
      if(!casa){ const pav=Math.max(1,Math.min(40,parseInt(F.pav)||1)), atuais=l&&l.niveis2?l.niveis2.split(", ").filter(Boolean):[];
        if(l&&DB.unidades.some(u=>u.nivel_1===l.id&&u.nivel_2>pav)){ toast("Erro","Existem unidades nos pavimentos que seriam removidos","Exclua essas unidades antes de diminuir os pavimentos."); return; }
        if(l&&DB.areas.some(a=>a.nivel_1===l.id&&a.nivel_2>pav)){ toast("Erro","Existe hall nos pavimentos que seriam removidos","Exclua esse hall em Áreas Comuns antes de diminuir os pavimentos."); return; }
        niveis2=Array.from({length:pav},(_,i)=>atuais[i]||`${i+1}° Pavimento`).join(", "); }
      if(l){ l.nivel1=n1; l.niveis2=niveis2; renomearAreasDoBloco(l.id); } else { l={id:nextId("locais"),id_obra:S.obraId,nivel1:n1,niveis2}; DB.locais.push(l); }
      let n=0; planoUnidades(F,l,casa).novas.forEach(x=>{ DB.unidades.push(novaUnidade(l.id,x.pav,x.nome)); n++; });
      saveDB(); S.loc.modal=null; S.loc.localId=l.id; S.loc.n2=casa?0:1; S.locAba="und";
      toast("Sucesso",casa?"Quadra salva":"Bloco salvo",n?`${n1} · ${n} unidade(s) criada(s)`:n1); },
    locdel(){ if(!can(ME(),"admin")) return; const M=S.loc.modal; if(!M.del){ M.del=true; return; }
      if(!can(ME(),"admin")&&DB.unidades.some(u=>u.nivel_1===M.id&&u.sub_etapa!==1&&!ehHall(u))){ toast("Erro","Há unidades que já saíram da Liberação de Testes"); return; }
      limparDependentes(DB.unidades.filter(u=>u.nivel_1===M.id).map(u=>u.id),DB.areas.filter(a=>a.nivel_1===M.id).map(a=>a.id)); DB.unidades=DB.unidades.filter(u=>u.nivel_1!==M.id); DB.areas=DB.areas.filter(a=>a.nivel_1!==M.id); DB.locais=DB.locais.filter(l=>l.id!==M.id); if(S.loc.localId===M.id) S.loc.localId=null; saveDB(); S.loc.modal=null; toast("Sucesso","Local excluído"); },
    cliaba(){ S.cli.aba=el.dataset.v; S.cli.edit=null; },
    clifiltro(){ S.cli.filtro=el.dataset.v; },
    cliund(){ S.cli.und=id; S.cli.q=""; S.cli.novo=false; },
    cliundfechar(){ S.cli.und=null; },
    clidesv(){ const x=DB.unidades.find(u=>u.id===S.cli.und); x.id_cliente=null; saveDB(); toast("Sucesso","Vínculo removido",x.unidade); },
    clivinc2(){ const x=DB.unidades.find(u=>u.id===S.cli.und), c=clienteById(+el.dataset.c); x.id_cliente=c.id; if(c.id_obra==null) c.id_obra=x.id_obra; S.cli.q=""; saveDB(); toast("Sucesso","Cliente vinculado",`${x.unidade} · ${tituloCase(c.nome)}`); },
    clinovotg(){ S.cli.novo=!S.cli.novo; S.cli.nform={nome:S.cli.novo?tituloCase(S.cli.q):"",telefone:"",email:""}; },
    clinovo(){ S.cli.edit="novo"; S.cli.form={nome:"",telefone:"",email:""}; S.cli.del=false; },
    cliedit(){ const c=clienteById(id); S.cli.edit=id; S.cli.form={nome:tituloCase(c.nome),telefone:c.telefone,email:c.email}; S.cli.del=false; },
    clicancel(){ S.cli.edit=null; },
    clidel(){ if(!S.cli.del){ S.cli.del=true; return; } const cid=S.cli.edit; DB.clientes=DB.clientes.filter(c=>c.id!==cid); DB.unidades.forEach(u=>{if(u.id_cliente===cid) u.id_cliente=null;}); saveDB(); S.cli.edit=null; toast("Sucesso","Cliente excluído"); },
    clivinc(){ S.cli.vincular=!S.cli.vincular; },
    horaba(){ S.hor.aba=el.dataset.v; S.hor.exc=null; },
    horcfg(){ carregarHor(+el.dataset.id); S.hor.aba="semana"; },
    horcfgnova(){ const d=S.hor.novaData; if(!d){ toast("Erro","Escolha a data em que a nova semana começa"); return; }
      if(DB.horarios.some(h=>h.id_obra===S.obraId&&h.valido_desde===d)){ toast("Erro","Já existe uma configuração começando nessa data"); return; }
      const D=S.hor.draft, rec={id:nextId("horarios"),id_obra:S.obraId,valido_desde:d}; DIAS.forEach(([k])=>{ rec[k]=JSON.stringify(D[k]); }); DB.horarios.push(rec); saveDB(); carregarHor(rec.id);
      toast("Sucesso","Nova configuração criada",`Vale a partir de ${fmtData(new Date(d+"T00:00"))}. Ajuste os horários e salve.`); },
    horcfgdel(){ const H=S.hor; if(!H.delCfg){ H.delCfg=true; return; } DB.horarios=DB.horarios.filter(h=>h.id!==H.cfgId); saveDB(); carregarHor(); toast("Sucesso","Configuração excluída"); },
    excnova(){ S.hor.exc={id:null,data:"",motivo:"",fechado:true,slots:[]}; },
    excedit(){ const e=DB.horarios_excecoes.find(z=>z.id===id); S.hor.exc={id:e.id,data:e.data,motivo:e.motivo||"",fechado:!!e.fechado,slots:parseHor(e.horarios)}; },
    exccancel(){ S.hor.exc=null; },
    excfechado(){ S.hor.exc.fechado=el.dataset.v==="1"; },
    excdel(){ const E=S.hor.exc; if(!E.del){ E.del=true; return; } DB.horarios_excecoes=DB.horarios_excecoes.filter(z=>z.id!==E.id); saveDB(); S.hor.exc=null; toast("Sucesso","Exceção excluída"); },
    excsalvar(){ const E=S.hor.exc; if(!E.data){ toast("Erro","Escolha a data"); return; }
      if(DB.horarios_excecoes.some(z=>z.id_obra===S.obraId&&z.data===E.data&&z.id!==E.id)){ toast("Erro","Essa data já tem uma exceção","Edite a que já existe."); return; }
      if(!E.fechado&&new Set(E.slots.map(h=>h.Horas)).size!==E.slots.length){ toast("Erro","Existem horários duplicados"); return; }
      const dados={data:E.data,motivo:E.motivo.trim(),fechado:E.fechado,horarios:JSON.stringify(E.fechado?[]:[...E.slots].sort((a,b)=>a.Horas.localeCompare(b.Horas)))};
      if(E.id) Object.assign(DB.horarios_excecoes.find(z=>z.id===E.id),dados); else DB.horarios_excecoes.push({id:nextId("horarios_excecoes"),id_obra:S.obraId,...dados});
      saveDB(); S.hor.exc=null; toast("Sucesso","Exceção salva",fmtData(new Date(dados.data+"T00:00"))); },
    pdfcfg(){ if(S.ind&&S.ind.visao==="Visão Entrega Cliente") return gerarResumoEC("pdf"); abrirPdfCfg(); },
    pdfcfgfechar(){ S.pdfCfg=null; },
    pdfetapas(){ const ops=indEtapas(); S.pdfCfg.etapas=S.pdfCfg.etapas.length===ops.length?[]:ops.map(o=>o.id); },
    async pdfgerar(){ const C=S.pdfCfg, cef=C.visoes.cef&&(C.cefBlocos||[]).slice(), outras=["unid","geral","aprov","usuarios"].some(k=>C.visoes[k]);
      if(cef&&!cef.length){ toast("Aviso","Escolha pelo menos um bloco para o relatório da Vistoria Qualidade"); return; }
      if(outras) await gerarPdf(); else S.pdfCfg=null; if(cef) await gerarPdfCef(cef); },
    impabrir(){ abrirImportar(); },
    impfechar(){ S.imp=null; },
    impaba(){ S.imp.aba=el.dataset.v; },
    impmodelo(){ baixarModeloClientes(); },
    impok(){ importarClientes(); },
    impsel(){ const k=+el.dataset.id, L=S.imp.sel; S.imp.sel=L.includes(k)?L.filter(x=>x!==k):[...L,k]; },
    impselall(){ const todos=clientesDeOutraObra().map(c=>c.id); S.imp.sel=S.imp.sel.length===todos.length?[]:todos; },
    horadd(){ if(el.dataset.k==="exc"){ const L=S.hor.exc.slots; L.push({ID:Math.max(0,...L.map(h=>h.ID))+1,Horas:"09:00",Pessoas:1}); return; } const L=S.hor.draft[el.dataset.k]; L.push({ID:Math.max(0,...L.map(h=>h.ID))+1,Horas:"07:00",Pessoas:1}); },
    hordel(){ (el.dataset.k==="exc"?S.hor.exc.slots:S.hor.draft[el.dataset.k]).splice(+el.dataset.i,1); },
    horsalvar(){ const D=S.hor.draft; const dup=DIAS.some(([k])=>new Set(D[k].map(h=>h.Horas)).size!==D[k].length);
      if(dup){ toast("Erro","Existem horários duplicados, corrija"); return; }
      const rec=DB.horarios.find(h=>h.id===S.hor.cfgId)||(DB.horarios.push({id:nextId("horarios"),id_obra:S.obraId,valido_desde:null}),DB.horarios[DB.horarios.length-1]);
      DIAS.forEach(([k])=>{ rec[k]=JSON.stringify([...D[k]].sort((a,b)=>a.Horas.localeCompare(b.Horas))); }); saveDB(); const cid=rec.id; carregarHor(cid); toast("Sucesso","Horários salvos"); }
  }[act] || (ACOES_EXTRA[act] && (()=>{ const r=ACOES_EXTRA[act](el,id,e); if(r&&r.then) r.then(()=>render()); }));
  if(run){ e.preventDefault(); run(); render(); }
});

document.addEventListener("input",e=>{
  const t=e.target, b=t.dataset.bind;
  for(const f of INPUT_EXTRA){ const r=f(t,"input"); if(r){ if(r==="render") render(); return; } }
  if(b==="busca"){ S.busca=t.value; render(); }
  else if(b==="acBusca"){ S.acBusca=t.value; render(); }
  else if(b==="agdBusca"){ S.agd.busca=t.value; render(); }
  else if(b==="cliBusca"){ S.cli.busca=t.value; render(); }
  else if(b==="locBusca"){ S.loc.busca=t.value; render(); }
  else if(b==="cliUBusca"){ S.cli.ubusca=t.value; render(); }
  else if(b==="cliQ"){ S.cli.q=t.value; render(); }
  else if(t.dataset.ncli){ S.cli.nform[t.dataset.ncli]= t.dataset.ncli==="telefone"? t.value.replace(/\D/g,"") : t.value; if(t.dataset.ncli==="telefone") t.value=S.cli.nform.telefone; }
  else if(t.dataset.locf&&!["gerar","hall"].includes(t.dataset.locf)&&S.loc.modal&&S.loc.modal.f){ S.loc.modal.f[t.dataset.locf]=t.value; atualizarPrevLocal(); }
  else if(t.dataset.exc&&S.hor&&S.hor.exc){ S.hor.exc[t.dataset.exc]=t.value; if(t.dataset.exc==="data") render(); }
  else if(t.id==="hor-nova-data"&&S.hor){ S.hor.novaData=t.value; }
  else if(t.id==="laudo-obs"&&S.laudoRec){ S.laudoRec.obs=t.value; }
  else if(t.dataset.conf&&S.conf){ S.conf[t.dataset.conf]=t.value; }
  else if(t.dataset.cli){ S.cli.form[t.dataset.cli]= t.dataset.cli==="telefone"? t.value.replace(/\D/g,"") : t.value; if(t.dataset.cli==="telefone") t.value=S.cli.form.telefone; }
});
document.addEventListener("change",e=>{
  const t=e.target;
  for(const f of INPUT_EXTRA){ const r=f(t,"change"); if(r){ if(r==="render") render(); return; } }
  if(t.dataset.actChange==="simsel"){ S.simSel=t.value; return; }
  if(t.id==="foto-eu"&&t.files[0]){ const f=t.files[0]; t.value=""; S.carregando="Enviando a foto..."; render();
    API.trocarMinhaFoto(f).then(()=>toast("Sucesso","Foto atualizada")).catch(err=>toast("Erro","Não foi possível trocar a foto",msgErro(err))).finally(()=>{ S.carregando=""; render(); }); return; }
  if(t.id==="foto-obra"&&t.files[0]){ const f=t.files[0]; t.value=""; S.carregando="Enviando a foto da obra..."; render();
    API.trocarFotoObra(OBRA(),f).then(()=>toast("Sucesso","Foto da obra atualizada")).catch(err=>toast("Erro","Não foi possível trocar a foto",msgErro(err))).finally(()=>{ S.carregando=""; render(); }); return; }
  if(t.id==="laudo-file"&&S.laudoRec){ S.laudoRec.arq=t.files[0]||null; render(); return; }
  if((t.id==="conf-file"||t.id==="conf-foto")&&formAtual()){ const F=formAtual(); [...t.files].forEach(f=>{ if(f.size>20*1024*1024){ toast("Erro","Arquivo muito grande",f.name+" passa de 20 MB"); return; } F.anexos.push({nome:f.name,tam:f.size,file:f}); }); t.value=""; render(); return; }
  if(t.dataset.conf&&S.conf){ S.conf[t.dataset.conf]=t.value; return; }
  if(t.dataset.hi){ S.homeInd.etapa=t.value; render(); return; }
  if(t.dataset.fil){ S.fil[t.dataset.fil]=t.checked; render(); return; }
  if(t.dataset.indfil){ S.ind.fil[t.dataset.indfil]=t.checked; render(); return; }
  if(t.dataset.ind){ S.ind[t.dataset.ind]=t.value; render(); return; }
  if(t.dataset.cfgteste){ const c=OBRA().config, k=t.dataset.cfgteste; c.testes=t.checked?TESTES.map(x=>x.k).filter(x=>x===k||c.testes.includes(x)):c.testes.filter(x=>x!==k); if(!c.testes.length){ c.testes=[k]; toast("Aviso","A obra precisa de pelo menos um teste"); } saveDB(); render(); return; }
  if(t.dataset.cfgnum){ OBRA().config[t.dataset.cfgnum]=Math.max(1,Math.min(40,parseInt(t.value)||8)); saveDB(); render(); return; }
  if((t.dataset.locf==="gerar"||t.dataset.locf==="hall")&&S.loc.modal&&S.loc.modal.f){ S.loc.modal.f[t.dataset.locf]=t.checked; render(); return; }
  if(t.dataset.pdfv&&S.pdfCfg){ S.pdfCfg.visoes[t.dataset.pdfv]=t.checked; render(); return; }
  if(t.dataset.pdfcb&&S.pdfCfg){ const L=S.pdfCfg.cefBlocos||[], b=t.dataset.pdfcb; S.pdfCfg.cefBlocos=t.checked?[...L,b]:L.filter(x=>x!==b); return; }
  if(t.dataset.pdfrep&&S.pdfCfg){ S.pdfCfg.rep=t.checked; return; }
  if(t.dataset.pdfe&&S.pdfCfg){ const L=S.pdfCfg.etapas, k=t.dataset.pdfe; S.pdfCfg.etapas=t.checked?[...L,k]:L.filter(x=>x!==k); render(); return; }
  if(t.id==="imp-arq"&&S.imp&&t.files[0]){ lerPlanilha(t.files[0]); t.value=""; return; }
  if(t.id==="imp-obra"&&S.imp){ S.imp.origem=+t.value||null; S.imp.sel=[]; render(); return; }
  if(t.dataset.cfgresp){ const c=OBRA().config, l=t.dataset.cfgresp, r=(c.responsaveis||[]).filter(x=>x!==l); if(t.checked) r.push(l); c.responsaveis=r; saveDB(); render(); return; }
  if(t.dataset.cfg){ OBRA().config[t.dataset.cfg]=t.checked; saveDB(); render(); return; }
  if(t.dataset.hor==="exc"){ const h=S.hor.exc.slots[+t.dataset.i]; h[t.dataset.f]= t.dataset.f==="Pessoas"? Math.max(1,+t.value||1) : t.value; return; }
  if(t.dataset.hor){ S.hor.sujo=true; const h=S.hor.draft[t.dataset.hor][+t.dataset.i]; h[t.dataset.f]= t.dataset.f==="Pessoas"? Math.max(1,+t.value||1) : t.value; return; }
  if(t.dataset.link){ const x=DB.unidades.find(u=>u.id===+t.dataset.link), m=/#(\d+)\s*$/.exec(t.value);
    if(!t.value.trim()){ x.id_cliente=null; saveDB(); toast("Sucesso","Cliente removido",x.unidade); return; }
    if(m&&clienteById(+m[1])){ x.id_cliente=+m[1]; if(clienteById(+m[1]).id_obra==null) clienteById(+m[1]).id_obra=x.id_obra; saveDB(); toast("Sucesso","Cliente vinculado",`${x.unidade} · ${tituloCase(clienteById(+m[1]).nome)}`); }
    else toast("Erro","Escolha um cliente da lista"); return; }
});
document.addEventListener("submit",e=>{
  if(e.target.dataset.form==="clinovo"){ e.preventDefault(); const F=S.cli.nform;
    if(!F.nome.trim()){ toast("Erro","Informe o nome do cliente"); return; }
    if(F.telefone&&(F.telefone.length<12||F.telefone.length>13)){ toast("Erro","Telefone incompleto","Use DDI + DDD + número, ex.: 5541995254849"); return; }
    const c={id:nextId("clientes"),id_obra:S.obraId,nome:F.nome.trim().toUpperCase(),telefone:F.telefone,email:F.email.trim().toLowerCase()}; DB.clientes.push(c);
    const x=DB.unidades.find(u=>u.id===S.cli.und); x.id_cliente=c.id; S.cli.novo=false; S.cli.q=""; saveDB(); toast("Sucesso","Cliente cadastrado e vinculado",`${x.unidade} · ${tituloCase(c.nome)}`); render(); return; }
  if(e.target.dataset.form!=="cli") return; e.preventDefault();
  const F=S.cli.form; if(!F.nome.trim()){ toast("Erro","Informe o nome do cliente"); return; }
  if(F.telefone&&(F.telefone.length<12||F.telefone.length>13)){ toast("Erro","Telefone incompleto","Use DDI + DDD + número, ex.: 5541995254849"); return; }
  if(S.cli.edit==="novo") DB.clientes.push({id:nextId("clientes"),id_obra:S.obraId,nome:F.nome.trim().toUpperCase(),telefone:F.telefone,email:F.email.trim().toLowerCase()});
  else Object.assign(clienteById(S.cli.edit),{nome:F.nome.trim().toUpperCase(),telefone:F.telefone,email:F.email.trim().toLowerCase()});
  saveDB(); S.cli.edit=null; toast("Sucesso","Cliente salvo"); render();
});
document.addEventListener("keydown",e=>{ if(e.key!=="Escape") return;
  if(S.imp) S.imp=null; else if(S.exp) S.exp=null; else if(S.lote&&S.lote.conf) S.lote.conf=null; else if(S.pdfCfg) S.pdfCfg=null; else if(S.laudoRec) S.laudoRec=null; else if(S.agdInfo) S.agdInfo=false; else if(S.conf) S.conf=null; else if(S.homeInd) S.homeInd=null; else if(S.menuAcoes) S.menuAcoes=false; else if(S.adminPanel) S.adminPanel=false; else if(S.navObras) S.navObras=false; else if(S.ag) S.ag=null; else if(S.popup) S.popup=null; else if(S.indLista) S.indLista=null; else if(S.loc.modal) S.loc.modal=null; else if(S.popup) S.popup=null; else if(S.drawer) S.drawer=false; else if(S.nav) S.nav=false; else return; render(); });

/* O início do app fica em main.js */
