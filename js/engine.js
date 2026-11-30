/* ================= MOTOR DE REGRAS (equivalente ao botão oculto "Ação Final") ================= */
const isoData=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseHor=txt=>{ try{ return JSON.parse(txt||"[]").map(x=>({ID:+x.ID,Horas:String(x.Horas),Pessoas:+x.Pessoas})).sort((a,b)=>a.Horas.localeCompare(b.Horas)); }catch(e){ return []; } };
// configuração semanal que vale numa data: a de "válido desde" mais recente que já começou (sem data = desde sempre)
function cfgHorarioNaData(obraId,iso){
  const L=DB.horarios.filter(h=>h.id_obra===obraId&&(!h.valido_desde||h.valido_desde<=iso));
  return L.sort((a,b)=>String(b.valido_desde||"").localeCompare(String(a.valido_desde||"")))[0]||null;
}
const excecaoNaData=(obraId,iso)=>(DB.horarios_excecoes||[]).find(e=>e.id_obra===obraId&&e.data===iso)||null;
// horários de vistoria num dia: exceção (feriado/dia especial) > semana que está valendo
function horariosNaData(obraId,d){
  const iso=isoData(d), ex=excecaoNaData(obraId,iso);
  if(ex) return ex.fechado?[]:parseHor(ex.horarios);
  const dk=DIA_KEY[d.getDay()], h=cfgHorarioNaData(obraId,iso); return dk&&h?parseHor(h[dk]):[];
}
function horariosDia(obraId,dk,cfgId){
  const h=cfgId?DB.horarios.find(x=>x.id===cfgId):cfgHorarioNaData(obraId,isoData(new Date())); if(!h) return [];
  try{ return JSON.parse(h[dk]||"[]").map(x=>({ID:+x.ID,Horas:String(x.Horas),Pessoas:+x.Pessoas})).sort((a,b)=>a.Horas.localeCompare(b.Horas)); }catch(e){ return []; }
}
function ocupacao(obraId,agStr,exceto){ return DB.unidades.filter(u=>u.id_obra===obraId&&u.agendamento===agStr&&u.id!==exceto).length; }

// depois da vistoria do cliente aprovada, o financeiro decide: Liberado → Entrega das Chaves, Bloqueado → Negociação, Pendente → espera na Análise
const AUSENTE_MIN=90;   // minutos depois do horário marcado para o RC poder marcar Cliente ausente
const etapaPorFin=st=>st==="Liberado"?10:st==="Bloqueado"?9:8;
// vistoria do cliente "Em andamento": o RC iniciou (informou quem da obra faz) e ainda não concluiu
function inicioVistCli(u,T){
  if(!has(u.rep_vistoria_cliente,"Pendente")) return null;
  const L=(T||DB.tarefas.filter(t=>t.id_unidade===u.id)).filter(t=>t.coluna==="rep_vistoria_cliente"||(t.coluna==="agendamento"&&t.acao==="cancelar")).sort((a,b)=>a.data.localeCompare(b.data)).at(-1);
  return L&&L.acao==="iniciar"&&L.repeticao===repN(u.rep_vistoria_cliente)?L:null;
}
const statusVistCli=(u,T)=>inicioVistCli(u,T)?"Em andamento":u.rep_vistoria_cliente;
function recalcEtapa(old,u,cfg,explicita){
  let s = explicita ?? old;
  const testes=cfg.testes.map(k=>u["rep_teste_"+k]);
  switch(old){
    case 1: if(testes.every(x=>!blank(x))) s=2; break;
    case 2: if(testes.some(blank)) s=1; else if(testes.every(x=>has(x,"Aprovado"))) s=3; break;
    case 4: if(has(u.rep_vistoria_at,"Aprovado")) s=cfg.previa?41:5; else if(has(u.rep_vistoria_at,"Reprovado")) s=7; break;
    case 41: if(has(u.rep_vistoria_previa,"Aprovado")) s=5; else if(has(u.rep_vistoria_previa,"Reprovado")) s=7; break;
    case 6: if(has(u.rep_vistoria_cliente,"Aprovado")) s=etapaPorFin(u.financeiro_status); else if(has(u.rep_vistoria_cliente,"Reprovado")) s=7; break;
  }
  return s;
}

// o que a ação muda na unidade (sem gravar nada): campos, repetição, agendamento e etapa explícita
function calcAcaoUnd(u,acao,col,o){
  const cfg=obraById(u.id_obra).config;
  const p={}; let rep=null, tAg="", sub;
  const n=repN(u[col]);
  if(col.startsWith("rep_teste_")){
    if(acao==="liberar"){ rep=1; p[col]="Pendente 1°"; }
    else if(acao==="cancelar"){ p[col]=""; }
    else if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; }
  } else if(col===""){
    if(acao==="finalizar"){ sub=4; p.rep_vistoria_at="Pendente 1°"; }
    else if(acao==="aprovarDireto"){ sub=5; p.rep_vistoria_at="Aprovado 1°"; p.agendamento="Pendente"; }
    else if(acao==="cancelar"){ sub=3; p.rep_vistoria_at=""; }
  } else if(col==="rep_vistoria_at"){
    if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; if(cfg.previa) p.rep_vistoria_previa="Pendente 1°"; else p.agendamento="Pendente"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=4; p.agendamento=""; }
  } else if(col==="rep_vistoria_previa"){
    if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; p.agendamento="Pendente"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=41; p.agendamento=""; }
  } else if(col==="agendamento"){
    const m=repN(u.rep_vistoria_cliente)||1;
    if(acao==="agendar"){ rep=m; tAg=o.agendamento; sub=6; p.agendamento=o.agendamento; p.rep_vistoria_cliente=`Pendente ${m}°`; }
    else if(acao==="cancelar"||acao==="ausente"){ sub=5; p.agendamento="Pendente"; p.rep_vistoria_cliente= m>1?`Pendente ${m}°`:""; }   // ausente: o cliente não veio; o RC agenda de novo
  } else if(col==="rep_vistoria_cliente"){
    if(acao==="iniciar"){ rep=n; }
    else if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; p.agendamento="Concluído"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=5; p.agendamento="Pendente"; }
  } else if(col==="entrega"){
    if(acao==="entregar") sub=11;
  }
  return {p,rep,tAg,sub};
}
// como a unidade fica se a ação for feita a partir do estado base (usado para trocar o resultado)
function estadoAposUnd(base,acao,col){
  const u={...base}, r=calcAcaoUnd(u,acao,col,{}); Object.assign(u,r.p); u.sub_etapa=recalcEtapa(base.sub_etapa,u,obraById(u.id_obra).config,r.sub); return u;
}

/* Executa uma ação numa unidade: atualiza a unidade e registra a tarefa. */
function executarAcao(u,acao,col,o){
  const cfg=obraById(u.id_obra).config;
  const old=u.sub_etapa, {p,rep,tAg,sub}=calcAcaoUnd(u,acao,col,o);
  const antes={sub_etapa:old}; Object.keys(p).forEach(k=>antes[k]=u[k]??"");
  if(col==="rep_vistoria_cliente"&&acao==="aprovar") antes.financeiro_status=u.financeiro_status??"";   // a etapa seguinte depende do financeiro
  Object.assign(u,p);
  u.sub_etapa=recalcEtapa(old,u,cfg,sub);
  const t={id:nextId("tarefas"),id_obra:u.id_obra,id_unidade:u.id,acao:acao==="aprovarDireto"?"finalizar":acao,
    etapa_antiga:old,etapa_nova:u.sub_etapa,obs:o.obs||"",repeticao:rep,coluna:col,autor:o.autor,data:(o.data||agoraSrv()).toISOString(),agendamento:tAg};
  // RC registra a vistoria: no Iniciar fica quem da obra vai fazer; na conclusão, conta para essa pessoa e guarda quem registrou no app
  if(o.responsavel){ if(acao==="iniciar") t.responsavel=o.responsavel; else if(o.responsavel!==o.autor){ t.autor=o.responsavel; t.registrado_por=o.autor; } }
  if(o.anexos&&o.anexos.length) t.anexos=o.anexos; if(o.checklist) t.checklist=o.checklist; if(o.assinatura) t.assinatura=o.assinatura; if(o.campos&&o.campos.length) t.campos=o.campos;
  DB.tarefas.push(t);
  let laudo=null;
  if(o.laudo&&col==="rep_vistoria_cliente"){ DB.laudos=DB.laudos||[]; laudo={id:nextId("laudos"),id_obra:u.id_obra,id_unidade:u.id,id_tarefa:t.id,engenheiro:o.laudo.engenheiro||"",status:"pendente",criado_em:t.data,criado_por:o.autor,recebido_em:null,recebido_por:null,obs:""}; DB.laudos.push(laudo); }
  aoAcao({tipo:"unidade",reg:u,acao,col,antes,depois:{...p,sub_etapa:u.sub_etapa},tarefa:t,laudo:laudo?{engenheiro:laudo.engenheiro}:null,laudoLocal:laudo});
  return t;
}

function calcAcaoAC(a,acao,col,o){
  const p={}; let rep=null, tAg="", sub;
  const n=repN(a[col]);
  if(col===""){
    if(acao==="liberar"){ sub=2; p.rep_vistoria_qualidade="Pendente 1°"; rep=1; }
    else if(acao==="cancelar"){ sub=1; p.rep_vistoria_qualidade=""; }
  } else if(col==="rep_vistoria_qualidade"){
    if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; if(!areaDeBloco(a)) p.rep_vistoria_arq="Pendente 1°"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=2; }
  } else if(col==="rep_vistoria_arq"){
    if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; p.agendamento="Pendente"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=3; }
  } else if(col==="agendamento"){
    const m=repN(a.rep_vistoria_sindico)||1;
    if(acao==="agendar"){ rep=m; tAg=o.agendamento; sub=5; p.agendamento=o.agendamento; p.rep_vistoria_sindico=`Pendente ${m}°`; }
    else if(acao==="cancelar"){ sub=4; p.agendamento="Pendente"; p.rep_vistoria_sindico= m>1?`Pendente ${m}°`:""; }
  } else if(col==="rep_vistoria_sindico"){
    if(acao==="aprovar"){ rep=n; p[col]=`Aprovado ${n}°`; p.agendamento="Concluído"; }
    else if(acao==="reprovar"){ rep=n; p[col]=`Reprovado ${n}°`; }
    else if(acao==="corrigir"){ rep=n+1; p[col]=`Pendente ${n+1}°`; sub=4; p.agendamento="Pendente"; }
  }
  return {p,rep,tAg,sub};
}
function etapaAposAC(old,a,sub){
  let s=sub??old;
  if(old===2){ if(has(a.rep_vistoria_qualidade,"Aprovado")) s=areaDeBloco(a)?7:3; else if(has(a.rep_vistoria_qualidade,"Reprovado")) s=6; }
  if(old===3){ if(has(a.rep_vistoria_arq,"Aprovado")) s=4; else if(has(a.rep_vistoria_arq,"Reprovado")) s=6; }
  if(old===5){ if(has(a.rep_vistoria_sindico,"Aprovado")) s=7; else if(has(a.rep_vistoria_sindico,"Reprovado")) s=6; }
  return s;
}
function estadoAposAC(base,acao,col){ const a={...base}, r=calcAcaoAC(a,acao,col,{}); Object.assign(a,r.p); a.sub_etapa=etapaAposAC(base.sub_etapa,a,r.sub); return a; }
function executarAcaoAC(a,acao,col,o){
  const old=a.sub_etapa, {p,rep,tAg,sub}=calcAcaoAC(a,acao,col,o);
  const antes={sub_etapa:old}; Object.keys(p).forEach(k=>antes[k]=a[k]??"");
  Object.assign(a,p);
  const s=etapaAposAC(old,a,sub);
  a.sub_etapa=s;
  const t={id:nextId("tarefas_ac"),id_obra:a.id_obra,id_local:a.id,acao,etapa_antiga:old,etapa_nova:s,obs:o.obs||"",repeticao:rep,coluna:col,autor:o.autor,data:(o.data||agoraSrv()).toISOString(),agendamento:tAg};
  if(o.anexos&&o.anexos.length) t.anexos=o.anexos; if(o.checklist) t.checklist=o.checklist; if(o.assinatura) t.assinatura=o.assinatura; if(o.campos&&o.campos.length) t.campos=o.campos;
  DB.tarefas_ac.push(t);
  aoAcao({tipo:"area",reg:a,acao,col,antes,depois:{...p,sub_etapa:a.sub_etapa},tarefa:t});
  return t;
}

const CHECKLIST_QUALIDADE=["Pintura (paredes e teto)","Revestimentos e rejuntes","Pisos e rodapés","Esquadrias e vidros","Portas e ferragens","Louças e metais","Instalações elétricas","Instalações hidráulicas","Impermeabilização (box e sacada)","Limpeza final"];
const CK_OPCOES=[["ok","Aprovado"],["construtivo","Construtivo"],["acabamento","Acabamento"]];
/* ================= SEÇÕES DO POPUP (visibilidade + botões por permissão) ================= */
const can = (user,...ps)=>ps.some(p=>user.perms.includes(p));
function secaoVisivel(user,...ps){ return can(user,"admin","visualizador",...ps); }   // visualizador vê tudo, sem ações

function secoesUnidade(u,user,fases){
  const cfg=obraById(u.id_obra).config, T=DB.tarefas.filter(t=>t.id_unidade===u.id).sort((a,b)=>a.data.localeCompare(b.data));
  const S=[];
  if(fases.f1 && secaoVisivel(user,"obra","instalacoes","qualidade")){
    cfg.testes.forEach(k=>{
      const te=TESTES.find(x=>x.k===k), v=u[te.col], acts=[];
      if(blank(v)&&can(user,"obra")) acts.push({a:"liberar",l:"Liberar",k:"info"});
      if(v==="Pendente 1°"&&can(user,"obra")) acts.push({a:"cancelar",l:"Cancelar",k:"dark"});
      if(has(v,"Pendente")&&can(user,"instalacoes")){ acts.push({a:"aprovar",l:"Aprovar",k:"ok"}); acts.push({a:"reprovar",l:"Reprovar",k:"bad"}); }
      if(has(v,"Reprovado")&&can(user,"obra")) acts.push({a:"corrigir",l:"Corrigir",k:"primary"});
      S.push({key:te.col,col:te.col,titulo:te.nome,status:v,moves:T.filter(t=>t.coluna===te.col).map(t=>movTeste(t)),acts,motivos:MOTIVOS[k]&&acts.some(x=>x.a==="reprovar")?MOTIVOS[k]:null});
    });
  }
  if(fases.f1 && secaoVisivel(user,"obra") && u.sub_etapa>=3){
    const acts=[];
    if(u.sub_etapa===3&&can(user,"obra")){ acts.push({a:"finalizar",l:"Finalizar",k:"info"}); if(cfg.aprovarDireto) acts.push({a:"aprovarDireto",l:"Aprovar direto",k:"ok"}); }
    if(u.sub_etapa===4&&u.rep_vistoria_at==="Pendente 1°"&&can(user,"obra")) acts.push({a:"cancelar",l:"Cancelar",k:"dark"});
    const mv=T.filter(t=>(t.coluna===""&&["finalizar","cancelar"].includes(t.acao))||(t.etapa_antiga===2&&t.etapa_nova===3)).map(t=>{
      if(t.etapa_antiga===2) return mov(t,"ok","terminou de aprovar todos os testes da unidade.");
      if(t.acao==="finalizar"&&t.etapa_nova===5) return mov(t,"ok","liberou a unidade para agendamento (pulando a vistoria Qualidade).");
      if(t.acao==="finalizar") return mov(t,"info","indicou que a unidade está finalizada e pronta para vistoria da Qualidade.");
      return mov(t,"neutral","cancelou a finalização.");
    });
    S.push({key:"finalizando",col:"",titulo:"Finalizando Unidade",status:u.sub_etapa<=3?"Pendente":"Concluído",moves:mv,acts});
  }
  if(fases.f2 && secaoVisivel(user,"obra","qualidade") && !blank(u.rep_vistoria_at)){
    const v=u.rep_vistoria_at, acts=[];
    if(has(v,"Pendente")&&can(user,"qualidade")){ acts.push({a:"aprovar",l:"Aprovar",k:"ok"}); acts.push({a:"reprovar",l:"Reprovar",k:"bad"}); }
    if(has(v,"Reprovado")&&can(user,"obra")) acts.push({a:"corrigir",l:"Corrigir",k:"primary"});
    const mv=T.filter(t=>t.coluna==="rep_vistoria_at"||(t.coluna===""&&t.acao==="finalizar"&&t.etapa_nova===4)).map(t=>t.coluna===""?mov(t,"info","liberou a unidade para vistoria Qualidade."):movVist(t));
    S.push({key:"rep_vistoria_at",col:"rep_vistoria_at",titulo:"Vistoria Qualidade",status:v,moves:mv,acts});
  }
  if(fases.f2 && cfg.previa && secaoVisivel(user,"obra","qualidade") && !blank(u.rep_vistoria_previa)){
    const v=u.rep_vistoria_previa, acts=[];
    if(has(v,"Pendente")&&can(user,"qualidade")){ acts.push({a:"aprovar",l:"Aprovar",k:"ok"}); acts.push({a:"reprovar",l:"Reprovar",k:"bad"}); }
    if(has(v,"Reprovado")&&can(user,"obra")) acts.push({a:"corrigir",l:"Corrigir",k:"primary"});
    const mv=T.filter(t=>t.coluna==="rep_vistoria_previa"||(t.coluna==="rep_vistoria_at"&&t.acao==="aprovar"&&t.etapa_nova===41)).map(t=>t.coluna==="rep_vistoria_at"?mov(t,"info","liberou a unidade para vistoria Prévia."):movVist(t));
    S.push({key:"rep_vistoria_previa",col:"rep_vistoria_previa",titulo:"Vistoria Prévia",status:v,moves:mv,acts});
  }
  if(fases.f2 && secaoVisivel(user,"rc") && !blank(u.agendamento)){
    const acts=[];
    if(u.agendamento==="Pendente"&&can(user,"rc")) acts.push({a:"agendar",l:"Agendar",k:"info",abre:"agenda"});
    // até o horário marcado dá para cancelar; "Cliente ausente" só 1h30 depois do horário (se a vistoria não foi iniciada)
    if(u.sub_etapa===6&&has(u.rep_vistoria_cliente,"Pendente")&&can(user,"rc")){ const dt=parseAg(u.agendamento);
      if(!dt||dt>new Date()) acts.push({a:"cancelar",l:"Cancelar agendamento",k:"dark"});
      else if(!inicioVistCli(u,T)&&Date.now()-dt>=AUSENTE_MIN*60000) acts.push({a:"ausente",l:"Cliente ausente",k:"bad"}); }
    const mv=T.filter(t=>t.coluna==="agendamento"||(t.etapa_nova===5&&t.acao==="aprovar")||(t.coluna===""&&t.etapa_nova===5)||(t.coluna==="rep_vistoria_cliente"&&t.acao==="corrigir")).map(t=>{
      if(t.coluna==="agendamento") return t.acao==="agendar"?mov(t,"ok",`agendou a vistoria com o cliente para ${t.agendamento}.`):t.acao==="ausente"?mov(t,"bad","informou que o cliente não compareceu à vistoria (cliente ausente). Precisa agendar de novo."):mov(t,"neutral","cancelou o agendamento.");
      if(t.acao==="corrigir") return mov(t,"primary","ajustou os apontamentos do cliente e liberou para agendamento novamente.");
      return mov(t,"info","liberou a unidade para agendamento.");
    });
    S.push({key:"agendamento",col:"agendamento",titulo:"Agendamento com Cliente",status:u.agendamento,moves:mv,acts});
  }
  if(fases.f2 && secaoVisivel(user,"obra","qualidade",...(cfg.rcVistoria?["rc"]:[])) && !blank(u.rep_vistoria_cliente)){
    const v=u.rep_vistoria_cliente, acts=[], agendado=has(u.agendamento,"/"), ini=inicioVistCli(u,T);
    // obra com "RC registra a vistoria": precisa Iniciar (informar quem da obra faz) antes de concluir; o RC também conclui
    const quem=cfg.rcVistoria?["qualidade","obra","rc"]:["qualidade","obra"];
    if(cfg.rcVistoria&&has(v,"Pendente")&&agendado&&!ini&&can(user,...quem)) acts.push({a:"iniciar",l:"Iniciar vistoria",k:"info"});
    // duas etapas: só o responsável escolhido no Iniciar ou o RC (e o admin) registram o resultado
    const podeConcluir=cfg.rcVistoria?!!ini&&(can(user,"admin","rc")||user.login===ini.responsavel):can(user,...quem);
    if(has(v,"Pendente")&&agendado&&podeConcluir){ acts.push({a:"aprovar",l:"Aprovar",k:"ok"}); acts.push({a:"reprovar",l:"Reprovar",k:"bad"}); }
    if(has(v,"Reprovado")&&can(user,"obra")) acts.push({a:"corrigir",l:"Corrigir",k:"primary"});
    // agendamento: só o último de cada vistoria (1ª, 2ª...); os cancelados e remarcados ficam no box Agendamento com Cliente
    const ultAg=new Map(); T.filter(t=>t.coluna==="agendamento"&&t.acao==="agendar").forEach(t=>ultAg.set(t.repeticao||1,t.id));
    const mv=T.filter(t=>t.coluna==="rep_vistoria_cliente"||(t.coluna==="agendamento"&&t.acao==="agendar"&&ultAg.get(t.repeticao||1)===t.id)).map(t=>t.coluna==="agendamento"?mov(t,"info",`agendou a ${t.repeticao}ª vistoria com o cliente para ${t.agendamento}.`)
      :t.acao==="iniciar"?mov(t,"info",`iniciou a ${t.repeticao?t.repeticao+"ª ":""}vistoria com o cliente e informou o responsável pela vistoria: ${nomeUsuario(t.responsavel||"")}.`):movVist(t));
    S.push({key:"rep_vistoria_cliente",col:"rep_vistoria_cliente",titulo:"Vistoria do Cliente",status:ini?"Em andamento":v,moves:mv,acts,aviso:[has(v,"Pendente")&&!agendado?"Aguardando agendamento pelo RC.":"",ini?`Em andamento desde ${fmtDT(new Date(ini.data))} · responsável: ${nomeUsuario(ini.responsavel||"")}.`:"",...(DB.laudos||[]).filter(L=>L.id_unidade===u.id).map(L=>L.status==="pendente"?`Laudo do engenheiro (${L.engenheiro||"responsável do cliente"}) pendente de envio desde ${fmtData(new Date(L.criado_em))}.`:`Laudo do engenheiro recebido em ${fmtData(new Date(L.recebido_em))}.`)].filter(Boolean).join(" ")});
  }
  // Negociação Financeira: unidade bloqueada no financeiro depois da vistoria do cliente aprovada
  const passouNeg=T.some(t=>t.etapa_nova===9);
  if(fases.f3 && (u.sub_etapa===9||passouNeg) && (podeFinanceiro(user)||secaoVisivel(user,"rc","financeiro"))){
    const acts=[]; if(u.sub_etapa===9&&podeFinanceiro(user)) acts.push({a:"aprovar",l:"Aprovar negociação",k:"ok"});
    const mv=T.filter(t=>t.etapa_nova===9||(t.etapa_antiga===9&&t.etapa_nova!==9)).map(t=>t.etapa_nova===9
      ?mov(t,"bad",t.coluna==="financeiro"?`bloqueou o financeiro (${t.obs}) e a unidade foi para negociação.`:"aprovou a vistoria com o cliente; o financeiro está bloqueado e a unidade foi para negociação.")
      :mov(t,"ok",t.etapa_nova===10?`aprovou a negociação (${t.obs}) e liberou a unidade para a entrega das chaves.`:`mudou o financeiro para ${t.obs} e a unidade voltou para a Análise Financeira.`));
    S.push({key:"negociacao",col:"negociacao",titulo:"Negociação Financeira",status:u.sub_etapa===9?"Pendente":"Concluído",moves:mv,acts,
      aviso:u.sub_etapa===9?`Financeiro bloqueado: ${u.financeiro_motivo||"sem motivo"}.`:""});
  }
  // Entrega das Chaves: quem fez a vistoria com o cliente (Obra ou Qualidade) entrega as chaves
  if(fases.f3 && u.sub_etapa>=10 && secaoVisivel(user,"obra","qualidade","rc","financeiro")){
    const acts=[]; if(u.sub_etapa===10&&can(user,"obra","qualidade")) acts.push({a:"entregar",l:"Entregar chaves",k:"ok"});
    const mv=T.filter(t=>t.coluna==="entrega"||(t.etapa_nova===10&&t.etapa_antiga!==10)).map(t=>t.coluna==="entrega"?mov(t,"ok","entregou as chaves ao cliente. Unidade concluída.")
      :mov(t,"info",t.coluna==="financeiro"?"liberou o financeiro e a unidade foi para a entrega das chaves.":"aprovou a vistoria com o cliente (financeiro liberado) e liberou a entrega das chaves."));
    S.push({key:"entrega",col:"entrega",titulo:"Entrega das Chaves",status:u.sub_etapa===10?"Pendente":"Concluído",moves:mv,acts});
  }
  return S.map(s=>vistAplicar(s,"und"));
}
function mov(t,tipo,txt){ if(t._fila) txt+=" (guardado no aparelho, aguardando envio)"; return {data:new Date(t.data),autor:t.autor,tipo,txt,obs:t.obs,anexos:t.anexos,checklist:t.checklist,campos:t.campos,assinatura:t.assinatura,temAss:t.tem_assinatura,tid:t.id}; }
function movTeste(t){
  const m={liberar:["info","liberou a unidade para teste."],aprovar:["ok",`aprovou a unidade no ${t.repeticao?t.repeticao+"° ":""}teste.`],reprovar:["bad",`reprovou a unidade no ${t.repeticao?t.repeticao+"° ":""}teste.`],cancelar:["neutral","cancelou a liberação."],corrigir:["primary",`corrigiu as pendências e liberou a unidade para fazer o ${t.repeticao?t.repeticao+"° ":"próximo "}teste.`]}[t.acao]||["neutral",t.acao];
  return mov(t,m[0],m[1]);
}
function movVist(t){
  const n=t.repeticao?`${t.repeticao}ª `:"";
  const m={aprovar:["ok",`aprovou a unidade na ${n}vistoria.`],reprovar:["bad",`reprovou a unidade na ${n}vistoria.`],corrigir:["primary",`corrigiu as pendências e liberou a unidade para fazer a ${n}vistoria.`]}[t.acao]||["neutral",t.acao];
  return mov(t,m[0],m[1]+(t.registrado_por?` (registrado no app por ${nomeUsuario(t.registrado_por)})`:""));
}

function secoesArea(a,user){
  const T=DB.tarefas_ac.filter(t=>t.id_local===a.id).sort((x,y)=>x.data.localeCompare(y.data));
  const S=[];
  { const acts=[];
    if(blank(a.rep_vistoria_qualidade)&&can(user,"obra")) acts.push({a:"liberar",l:"Liberar",k:"info"});
    if(a.rep_vistoria_qualidade==="Pendente 1°"&&a.sub_etapa===2&&can(user,"obra")) acts.push({a:"cancelar",l:"Cancelar",k:"dark"});
    S.push({key:"lib",col:"",titulo:"Liberação Local",status:blank(a.rep_vistoria_qualidade)?"Pendente":"Concluído",acts,
      moves:T.filter(t=>t.coluna==="").map(t=>t.acao==="liberar"?mov(t,"info","liberou o local para vistoria Qualidade."):mov(t,"neutral","cancelou a liberação."))}); }
  const vist=(col,titulo,quem)=>{ const v=a[col]; if(blank(v)) return; const acts=[];
    if(has(v,"Pendente")&&(col!=="rep_vistoria_sindico"||has(a.agendamento,"/"))&&can(user,quem)){ acts.push({a:"aprovar",l:"Aprovar",k:"ok"}); acts.push({a:"reprovar",l:"Reprovar",k:"bad"}); }
    if(has(v,"Reprovado")&&a.sub_etapa===6&&can(user,"obra")) acts.push({a:"corrigir",l:"Corrigir",k:"primary"});
    S.push({key:col,col,titulo,status:v,acts,moves:T.filter(t=>t.coluna===col).map(movVist)}); };
  vist("rep_vistoria_qualidade","Vistoria Qualidade","qualidade");
  vist("rep_vistoria_arq","Vistoria Arquitetura","arquitetura");
  if(!blank(a.agendamento)){ const acts=[];
    if(a.agendamento==="Pendente"&&can(user,"rc")) acts.push({a:"agendar",l:"Agendar",k:"info",data:true});
    if(has(a.agendamento,"/")&&has(a.rep_vistoria_sindico,"Pendente")&&can(user,"rc")) acts.push({a:"cancelar",l:"Cancelar agendamento",k:"dark"});
    S.push({key:"agendamento",col:"agendamento",titulo:"Agendamento com Síndico",status:a.agendamento,acts,
      moves:T.filter(t=>t.coluna==="agendamento"||(t.coluna==="rep_vistoria_arq"&&t.acao==="aprovar")).map(t=>t.coluna==="rep_vistoria_arq"?mov(t,"info","liberou o local para agendamento com o síndico."):t.acao==="agendar"?mov(t,"ok",`agendou a vistoria do síndico para ${t.agendamento}.`):mov(t,"neutral","cancelou o agendamento."))}); }
  vist("rep_vistoria_sindico","Vistoria do Síndico","qualidade");
  return S.map(s=>vistAplicar(s,"ac"));
}

/* status → classe de cor */
function stClass(v){
  if(blank(v)) return "";
  if(has(v,"Reprovado")||v==="Bloqueado") return "bad";
  if(v==="Em andamento") return "info";
  if(has(v,"Aprovado")||v==="Concluído"||v==="Liberado"||v==="Finalizado"||v==="Corrigido") return "ok";
  if(has(v,"/")||v==="Agendado") return "info";
  if(has(v,"Pendente")) return "warn";
  return "";
}
