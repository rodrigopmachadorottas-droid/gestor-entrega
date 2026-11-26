/* =====================================================================
   VISÃO ENTREGA CLIENTE (Indicadores)
   Uma linha por vistoria com o cliente AGENDADA no período (pelo dia
   marcado). Resultado: Aprovado, Reprovado, Em andamento (o RC iniciou),
   Ausente (o RC marcou "Cliente ausente" depois do horário) ou Pendente
   (ainda sem resultado: o RC fecha o dia marcando os ausentes).
   Agendamento cancelado antes do horário não entra.
   Tela: números do dia, gráfico por dia (só quando o período tem mais de um
   dia), com/sem engenheiro e por responsável (só vistorias feitas ou em
   andamento), mapa das unidades e a lista. Resumo A4 (PDF com 2 páginas ou
   2 imagens): resumo + mapa das unidades.
   ===================================================================== */
const EC_ST = [
  { k:"Aprovado",     cor:"#43A047", tint:"rgba(76,175,80,.45)" },
  { k:"Reprovado",    cor:"#E04B3F", tint:"rgba(244,67,54,.42)" },
  { k:"Em andamento", cor:"#2E7EDF", tint:"rgba(46,126,223,.40)" },
  { k:"Pendente",     cor:"#F2A33A", tint:"rgba(255,152,0,.42)" },
  { k:"Ausente",      cor:"#8E7CC3", tint:"rgba(142,124,195,.45)" }
];
const EC_COR = Object.fromEntries(EC_ST.map(s => [s.k, s.cor])), EC_TINT = Object.fromEntries(EC_ST.map(s => [s.k, s.tint]));
const EC_FEITAS = ["Aprovado", "Reprovado", "Em andamento"];   // o cliente veio
const podeVerEntregaCli = u => can(u, "admin", "lider", "visualizador");

function ecPeriodo(){ const I = S.ind; if(I.ecIni == null){ const h = isoData(new Date()); I.ecIni = h; I.ecFim = h; } return [I.ecIni || "", I.ecFim || ""]; }
// pergunta do engenheiro (no Iniciar ou na conclusão): true / false / null
function ecEngenheiro(...ts){
  for(const t of ts){ const c = t && (t.campos || []).find(x => /engenheiro|respons[aá]vel t[eé]cnico/i.test(x.r)); if(!c) continue;
    const v = String(c.v || ""); if(/^sim/i.test(v)) return { tem:true, nome:v.split(" · ").slice(1).join(" · ") }; if(/^n[aã]o/i.test(v)) return { tem:false, nome:"" }; }
  return null;
}
// todas as vistorias com cliente agendadas (não canceladas) das unidades filtradas
function vistoriasCliente(){
  const um = new Map(unidadesInd().map(x => [x.id, x])), porU = new Map();
  DB.tarefas.filter(t => t.id_obra === S.obraId && um.has(t.id_unidade) && (t.coluna === "agendamento" || t.coluna === "rep_vistoria_cliente"))
    .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id).forEach(t => { if(!porU.has(t.id_unidade)) porU.set(t.id_unidade, []); porU.get(t.id_unidade).push(t); });
  const out = [];
  porU.forEach((L, idU) => L.forEach((t, i) => {
    if(t.coluna !== "agendamento" || t.acao !== "agendar") return;
    const d = parseAg(t.agendamento); if(!d) return;
    const j = L.findIndex((z, k) => k > i && z.coluna === "agendamento"), fecha = j >= 0 ? L[j] : null, seg = L.slice(i + 1, j < 0 ? L.length : j);
    if(fecha && fecha.acao === "cancelar") return;   // cancelado antes do horário: não conta
    const res = seg.find(z => z.coluna === "rep_vistoria_cliente" && (z.acao === "aprovar" || z.acao === "reprovar")), ini = seg.find(z => z.acao === "iniciar");
    const aus = fecha && fecha.acao === "ausente" && !res;
    const x = um.get(idU), c = clienteById(x.id_cliente), eng = ecEngenheiro(res, ini);
    out.push({ d, iso:isoData(d), hora:t.agendamento.slice(11, 16), u:x, cliente:c ? tituloCase(c.nome) : "", n:t.repeticao || 1,
      st:res ? (res.acao === "aprovar" ? "Aprovado" : "Reprovado") : aus ? "Ausente" : ini ? "Em andamento" : "Pendente",
      quem:res ? res.autor : ini ? (ini.responsavel || ini.autor) : "", reg:res && res.registrado_por || "", eng:!!(eng && eng.tem), engNome:eng && eng.nome || "",
      engInf:!!eng, obsAus:aus ? fecha.obs || "" : "" });
  }));
  return out.sort((a, b) => a.d - b.d || nivel1Nome(a.u).localeCompare(nivel1Nome(b.u), undefined, { numeric:true }) || numUnd(a.u.unidade) - numUnd(b.u.unidade));
}
function ecDados(){
  const [ini, fim] = ecPeriodo(), V = vistoriasCliente().filter(v => (!ini || v.iso >= ini) && (!fim || v.iso <= fim));
  const cnt = L => Object.fromEntries(EC_ST.map(s => [s.k, L.filter(v => v.st === s.k).length]));
  const dias = [...new Set(V.map(v => v.iso))].sort();
  const grupos = dias.map(iso => { const d = new Date(iso + "T00:00"); return { rot:`${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, L:V.filter(v => v.iso === iso) }; });
  const F = V.filter(v => EC_FEITAS.includes(v.st));   // vistorias feitas ou em andamento
  const eng = [["Com engenheiro", true], ["Sem engenheiro", false]].map(([rot, t]) => { const L = F.filter(v => v.eng === t); return { rot, L, c:cnt(L) }; });
  const quem = [...new Set(F.map(v => v.quem).filter(Boolean))].map(q => { const L = F.filter(v => v.quem === q); return { q, nome:nomeUsuario(q), L, c:cnt(L), reg:L.filter(v => v.reg).length }; })
    .sort((a, b) => b.L.length - a.L.length || a.nome.localeCompare(b.nome));
  return { ini, fim, V, F, c:cnt(V), cF:cnt(F), dias, grupos, eng, quem };
}
const ecPct = (n, t) => t ? Math.round(n / t * 100) + "%" : "-";
const ecTaxa = c => ecPct(c.Aprovado, c.Aprovado + c.Reprovado);   // aprovação entre as concluídas
const ecFmtDia = iso => { const d = new Date(iso + "T00:00"); return `${DIAS_SEMANA[d.getDay()].replace(/^./, c => c.toUpperCase())}, ${fmtData(d)}`; };
function ecPeriodoTxt(D){
  if(!D.ini && !D.fim) return "Todo o período";
  if(D.ini && D.ini === D.fim) return ecFmtDia(D.ini);
  return `${D.ini ? fmtData(new Date(D.ini + "T00:00")) : "início"} até ${D.fim ? fmtData(new Date(D.fim + "T00:00")) : "hoje"}`;
}
const ecUmDia = D => !!D.ini && D.ini === D.fim;

/* ---------- gráfico por dia (barras empilhadas, SVG) ---------- */
function ecGraficoSVG(D, pdf){
  const G = D.grupos; if(G.length < 2) return "";
  const W = pdf ? 680 : Math.max(520, G.length * 30), H = pdf ? 180 : 230, top = 22, bot = 26, left = 30, right = 8;
  const max = Math.max(1, ...G.map(g => g.L.length)), passo = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : max <= 120 ? 20 : 50, ymax = Math.ceil(max / passo) * passo;
  const ph = H - top - bot, pw = W - left - right, bw = Math.min(pdf ? 44 : 38, pw / G.length * 0.62), y = v => top + ph - v / ymax * ph;
  const cada = Math.max(1, Math.ceil(G.length * 40 / pw)), comTotal = bw >= 12;
  const tx = pdf ? "#555" : "var(--fg-2)", grid = pdf ? "#E4E4E4" : "var(--border)";
  let s = "";
  for(let v = 0; v <= ymax; v += passo) s += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="${grid}" stroke-width="1"/><text x="${left - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" fill="${tx}">${v}</text>`;
  G.forEach((g, i) => {
    const cx = left + pw * (i + 0.5) / G.length, x = cx - bw / 2; let acc = 0; const n = Object.fromEntries(EC_ST.map(e => [e.k, g.L.filter(v => v.st === e.k).length]));
    const segs = EC_ST.filter(e => n[e.k]);
    segs.forEach((e, k) => { const y0 = y(acc), y1 = y(acc + n[e.k]), h = Math.max(0, y0 - y1 - (k < segs.length - 1 ? 2 : 0)), rr = k === segs.length - 1 ? Math.min(4, h / 2, bw / 2) : 0;
      const d = rr ? `M${x},${y0}V${y0 - h + rr}Q${x},${y0 - h} ${x + rr},${y0 - h}H${x + bw - rr}Q${x + bw},${y0 - h} ${x + bw},${y0 - h + rr}V${y0}Z` : `M${x},${y0}V${y0 - h}H${x + bw}V${y0}Z`;
      s += `<path d="${d}" fill="${e.cor}"/>`; acc += n[e.k]; });
    if(comTotal) s += `<text x="${cx}" y="${y(g.L.length) - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="${pdf ? "#222" : "var(--fg)"}">${g.L.length}</text>`;
    if(i % cada === 0) s += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="${tx}">${esc(g.rot)}</text>`;
    if(!pdf) s += `<rect x="${cx - pw / G.length / 2}" y="${top}" width="${pw / G.length}" height="${ph}" fill="transparent" data-tip="${esc(g.rot)} · ${g.L.length} agendadas · ${EC_ST.filter(e => n[e.k]).map(e => `${e.k}: ${n[e.k]}`).join(" · ")}"/>`;
  });
  s += `<line x1="${left}" x2="${W - right}" y1="${y(0)}" y2="${y(0)}" stroke="${pdf ? "#999" : "var(--border-2)"}" stroke-width="1"/>`;
  const st = pdf ? `width:${W}px;height:${H}px` : G.length > 30 ? `width:${W}px;height:${H}px` : `width:100%;max-width:${W}px;height:auto;aspect-ratio:${W}/${H}`;
  return `<svg class="ec-svg" viewBox="0 0 ${W} ${H}" style="${st}" role="img" aria-label="Vistorias por dia: ${G.map(g => `${g.rot} ${g.L.length}`).join(", ")}">${s}</svg>`;
}
const ecLegenda = (ks, cnt) => `<div class="ec-leg">${EC_ST.filter(e => ks.includes(e.k)).map(e => `<span><i style="background:${e.cor}"></i>${e.k}${cnt ? ` <b>${cnt[e.k] || 0}</b>` : ""}</span>`).join("")}</div>`;

/* ---------- caixas (tela e resumo) ---------- */
const ecTh = (k, rot) => `<th class="n"><span class="act ${k === "Aprovado" ? "s-ok" : k === "Reprovado" ? "s-bad" : "s-info"}" style="min-width:0">${rot || k}</span></th>`;
function ecTabEng(D){
  const tot = { c:D.cF, L:D.F };
  const lin = (rot, e, tag) => `<tr${tag ? ` class="${tag}"` : ""}><td>${rot}</td>${EC_FEITAS.map(k => `<td class="n">${e.c[k] || (tag ? 0 : "")}</td>`).join("")}<td class="n"><b>${e.L.length}</b>${tag ? "" : ` <span class="muted small">${ecPct(e.L.length, D.F.length)}</span>`}</td><td class="n">${ecTaxa(e.c)}</td></tr>`;
  return `<table class="list ec-tab"><thead><tr><th>Engenheiro</th>${ecTh("Aprovado")}${ecTh("Reprovado")}${ecTh("Em andamento")}<th class="n">Total</th><th class="n" title="Aprovadas entre as concluídas (aprovadas + reprovadas)">Aprovação</th></tr></thead>
    <tbody>${D.eng.map(e => lin(e.rot, e)).join("")}</tbody><tfoot>${lin("Total", tot, "tot")}</tfoot></table>`;
}
function ecTabQuem(D){
  if(!D.quem.length) return `<p class="small muted">Nenhuma vistoria feita ou iniciada no período.</p>`;
  return `<table class="list ec-tab"><thead><tr><th>Responsável pela vistoria</th>${ecTh("Aprovado")}${ecTh("Reprovado")}${ecTh("Em andamento")}<th class="n">Total</th><th class="n" title="Aprovadas entre as concluídas (aprovadas + reprovadas)">Aprovação</th></tr></thead><tbody>
    ${D.quem.map(q => `<tr><td>${esc(q.nome)}${q.reg ? ` <span class="muted small" title="Registradas no app pelo RC">· ${q.reg} reg. pelo RC</span>` : ""}</td>${EC_FEITAS.map(k => `<td class="n">${q.c[k] || ""}</td>`).join("")}<td class="n"><b>${q.L.length}</b></td><td class="n">${ecTaxa(q.c)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td>${EC_FEITAS.map(k => `<td class="n">${D.cF[k]}</td>`).join("")}<td class="n">${D.F.length}</td><td class="n">${ecTaxa(D.cF)}</td></tr></tfoot></table>`;
}
function ecCards(D, pdf){
  const c = D.c, ag = D.V.length, eng = D.F.filter(v => v.eng).length, feitas = c.Aprovado + c.Reprovado;
  const k = (cls, rot, n, sub) => `<div class="${pdf ? "a4-k" : "ec-kpi"} ${cls}"><span>${rot}</span><b class="tnum">${n}</b><small>${sub}</small></div>`;
  return `<div class="${pdf ? "a4-ks" : "ec-kpis"}">${k("", "Vistorias agendadas", ag, `${feitas + c["Em andamento"]} compareceram · ${c.Ausente} ausente${c.Ausente === 1 ? "" : "s"}`)}
    ${k("ok", "Aprovadas", c.Aprovado, `${ecPct(c.Aprovado, ag)} das agendadas`)}
    ${k("bad", "Reprovadas", c.Reprovado, `${ecPct(c.Reprovado, ag)} das agendadas`)}
    ${k("pend", "Pendentes", c.Pendente + c["Em andamento"], c["Em andamento"] ? `${c["Em andamento"]} em andamento · ${c.Pendente} sem resultado` : "sem resultado ainda")}
    ${k("aus", "Clientes ausentes", c.Ausente, `${ecPct(c.Ausente, ag)} das agendadas`)}
    ${k("eng", "Com engenheiro", eng, `${ecPct(eng, D.F.length)} das vistorias feitas`)}</div>`;
}
// mapa das unidades: situação da última vistoria agendada no período (cinza = sem vistoria no período)
function ecMapa(D, pdf){
  const ult = new Map(); D.V.forEach(v => ult.set(v.u.id, v));
  const us = unidadesInd(), blocos = [...new Set(us.map(nivel1Nome))].sort((a, b) => a.localeCompare(b, undefined, { numeric:true })), cfg = OBRA().config;
  const sem = us.filter(x => !ult.has(x.id)).length, cnt = Object.fromEntries(EC_ST.map(e => [e.k, [...ult.values()].filter(v => v.st === e.k).length]));
  const leg = `<div class="ec-leg ec-leg-mapa">${EC_ST.map(e => `<span><i style="background:${e.tint}"></i>${e.k} <b>${cnt[e.k]}</b></span>`).join("")}<span><i class="ec-sem"></i>Sem vistoria no período <b>${sem}</b></span></div>`;
  // casas: uma quadra embaixo da outra, com quantas casas couberem na linha; prédio: um andar por linha
  const casa = cfg.tipo === "casa";
  const bl = b => { const ub = us.filter(x => nivel1Nome(x) === b), L = casa ? [[...ub].sort((p, q) => numUnd(p.unidade) - numUnd(q.unidade))] : linhasBloco(ub, cfg), cols = Math.max(1, ...L.map(r => r.length));
    return `<div class="ec-bl"><b class="ec-bl-t">${esc(b)} <span>(${ub.length})</span></b><div class="ec-tiles" style="grid-template-columns:${casa ? "repeat(auto-fill,minmax(var(--ec-tw),1fr))" : `repeat(${cols},var(--ec-tw))`}">${L.map(r => r.map(x => { const v = ult.get(x.id);
      return `<${pdf ? "span" : "button"} class="ec-t" style="background:${v ? EC_TINT[v.st] : ""}" ${pdf ? "" : `data-act="abrirund" data-id="${x.id}" data-tip="${esc(x.unidade)}: ${v ? `${v.st} · ${v.hora}${v.cliente ? " · " + esc(v.cliente) : ""}` : "sem vistoria no período"}"`}>${esc(x.unidade.replace(/^(AP|CASA) /, ""))}</${pdf ? "span" : "button"}>`; }).join("") + (casa ? "" : "<span></span>".repeat(cols - r.length))).join("")}</div></div>`; };
  return { leg, html:`<div class="ec-mapa${casa ? " casa" : ""}">${blocos.map(bl).join("")}</div>` };
}

/* ---------- tela ---------- */
const EC_FILTROS = [["todas", "Todas"], ["Aprovado", "Aprovadas"], ["Reprovado", "Reprovadas"], ["pend", "Pendentes"], ["Ausente", "Ausentes"]];
function indEntregaCliente(){
  const D = ecDados(), I = S.ind, hoje = isoData(new Date()), ontem = isoData(new Date(Date.now() - 864e5));
  const d7 = isoData(new Date(Date.now() - 6 * 864e5)), m1 = isoData(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const at = (a, b) => D.ini === a && D.fim === b ? "on" : "";
  const filtros = `<div class="ec-fil panel"><div class="ec-chips hor-cfgs"><button class="chip ${at(hoje, hoje)}" data-act="ecper" data-a="${hoje}" data-b="${hoje}">Hoje</button><button class="chip ${at(ontem, ontem)}" data-act="ecper" data-a="${ontem}" data-b="${ontem}">Ontem</button>
      <button class="chip ${at(d7, hoje)}" data-act="ecper" data-a="${d7}" data-b="${hoje}">Últimos 7 dias</button><button class="chip ${at(m1, hoje)}" data-act="ecper" data-a="${m1}" data-b="${hoje}">Este mês</button><button class="chip ${at("", "")}" data-act="ecper" data-a="" data-b="">Tudo</button></div>
    <div class="ec-datas"><label class="small" for="ec-ini">De</label><input type="date" class="inp" id="ec-ini" data-ind="ecIni" value="${esc(D.ini)}"><label class="small" for="ec-fim">até</label><input type="date" class="inp" id="ec-fim" data-ind="ecFim" value="${esc(D.fim)}" min="${esc(D.ini)}"></div>
    <span class="spacer"></span><button class="btn sm ghost btn-ic" data-act="ecresumo" data-f="png" ${D.V.length ? "" : "disabled"}>${IC.download}Imagens A4</button><button class="btn sm primary btn-ic" data-act="ecresumo" data-f="pdf" ${D.V.length ? "" : "disabled"}>${IC.pdf}Resumo A4 (PDF)</button></div>`;
  const titulo = `<h2 class="ec-titulo">${ecUmDia(D) ? `Entregas de ${esc(ecPeriodoTxt(D).replace(/^./, c => c.toLowerCase()))}` : `Entregas · ${esc(ecPeriodoTxt(D))}`}${I.fil.blocos.length ? ` <span class="muted small">· ${esc(I.fil.blocos.join(", "))}</span>` : ""}</h2>`;
  if(!D.V.length) return filtros + titulo + `<div class="panel empty"><b>Nenhuma vistoria com cliente agendada no período</b><span>Mude o período ou os blocos no filtro.</span></div>`;
  const fl = I.ecFiltro || "todas", noFil = v => fl === "todas" || (fl === "pend" ? v.st === "Pendente" || v.st === "Em andamento" : v.st === fl);
  const nF = k => D.V.filter(v => k === "todas" || (k === "pend" ? v.st === "Pendente" || v.st === "Em andamento" : v.st === k)).length;
  const lista = D.V.filter(noFil).map(v => `<tr><td class="tnum">${D.dias.length > 1 ? fmtData(v.d).slice(0, 5) + " " : ""}${esc(v.hora)}</td><td style="white-space:nowrap"><button class="linkbtn" data-act="abrirund" data-id="${v.u.id}">${esc(nivel1Nome(v.u))} · <b>${esc(v.u.unidade)}</b></button></td><td>${esc(v.cliente)}</td><td class="n">${v.n}ª</td>
    <td><span class="pill ec-pill" style="background:${EC_TINT[v.st]}">${v.st === "Ausente" ? "Cliente ausente" : v.st}</span>${v.obsAus ? ` <span class="muted small" title="${esc(v.obsAus)}">${esc(v.obsAus.slice(0, 40))}</span>` : ""}</td>
    <td>${v.quem ? esc(nomeUsuario(v.quem)) : `<span class="muted">-</span>`}${v.reg ? `<span class="muted small"> · reg. ${esc(nomeUsuario(v.reg))}</span>` : ""}</td>
    <td>${EC_FEITAS.includes(v.st) ? (v.eng ? `Sim${v.engNome ? ` <span class="muted small">· ${esc(v.engNome)}</span>` : ""}` : "Não") : `<span class="muted">-</span>`}</td></tr>`).join("");
  const M = ecMapa(D);
  return filtros + titulo + `<div class="ec">${ecCards(D)}
    ${D.dias.length > 1 ? `<section class="panel ec-graf"><div class="row"><h2 class="h3" style="margin:0">Vistorias por dia</h2><span class="small muted">${esc(ecPeriodoTxt(D))}</span><span class="spacer"></span>${ecLegenda(EC_ST.map(e => e.k).filter(k => D.c[k]))}</div><div class="ec-svgwrap">${ecGraficoSVG(D)}</div></section>` : ""}
    <div class="ec-2"><section class="panel"><h2 class="h3">Vistorias com engenheiro</h2><p class="small muted ec-nota">Só as vistorias feitas ou em andamento (o cliente compareceu).</p><div style="overflow-x:auto">${ecTabEng(D)}</div></section>
      <section class="panel"><h2 class="h3">Por responsável</h2><p class="small muted ec-nota">Quem fez a vistoria (no RC registrando, o responsável escolhido).</p><div style="overflow-x:auto">${ecTabQuem(D)}</div></section></div>
    <section class="panel"><div class="row ec-mapa-h"><h2 class="h3" style="margin:0">Unidades</h2><span class="small muted">situação da vistoria agendada no período</span></div>${M.leg}${M.html}</section>
    <section class="panel"><div class="row ec-lista-h"><h2 class="h3" style="margin:0">Vistorias <span class="muted small">(${D.V.length})</span></h2><span class="spacer"></span><div class="hor-cfgs">${EC_FILTROS.map(([k, t]) => `<button class="chip ${fl === k ? "on" : ""}" data-act="ecfiltro" data-v="${k}">${t} <b class="tnum">${nF(k)}</b></button>`).join("")}</div></div>
      <div class="scrollbox" id="ec-lista" data-keep-scroll><table class="list ec-tab"><thead><tr><th>Horário</th><th>Unidade</th><th>Cliente</th><th class="n">Vistoria</th><th>Resultado</th><th>Responsável</th><th>Engenheiro</th></tr></thead><tbody>${lista || `<tr><td colspan="7" class="muted">Nenhuma vistoria com esse filtro.</td></tr>`}</tbody></table></div></section></div>`;
}

/* ---------- resumo A4 (em pé): página 1 resumo, página 2 unidades ---------- */
function ecCabA4(D, sub){
  return `<header class="a4-h"><img src="${LOGOS.preta}" alt=""><div><b>${ecUmDia(D) ? `Entregas de ${esc(ecPeriodoTxt(D).replace(/^./, c => c.toLowerCase()))}` : `Entregas · ${esc(ecPeriodoTxt(D))}`}</b><span>${esc(OBRA().nome)} · ${sub}${S.ind.fil.blocos.length ? ` · ${esc(S.ind.fil.blocos.join(", "))}` : ""}</span></div></header>`;
}
function ecPaginasA4(D){
  const prob = D.V.filter(v => v.st !== "Aprovado"), MAXL = D.dias.length > 1 ? 16 : 22;
  const ordem = { Reprovado:0, Ausente:1, "Em andamento":2, Pendente:3 }; prob.sort((a, b) => ordem[a.st] - ordem[b.st] || a.d - b.d);
  const linha = v => `<tr><td>${D.dias.length > 1 ? fmtData(v.d).slice(0, 5) + " " : ""}${esc(v.hora)}</td><td><b>${esc(nivel1Nome(v.u))} · ${esc(v.u.unidade)}</b></td><td>${esc(v.cliente)}</td>
    <td><span class="a4-p" style="background:${EC_TINT[v.st]}">${v.st === "Ausente" ? "Cliente ausente" : v.st}</span></td><td>${esc(v.quem ? nomeUsuario(v.quem) : "-")}</td><td>${EC_FEITAS.includes(v.st) ? (v.eng ? "Sim" : "Não") : "-"}</td></tr>`;
  const M = ecMapa(D, true), rod = `<footer class="a4-f">Gestor de Entrega · gerado em ${fmtDTL(new Date())} por ${esc(nomeUsuario(REAL_USER))}</footer>`;
  const p1 = `<section class="ec-a4">${ecCabA4(D, "Vistorias com o cliente · resumo")}${ecCards(D, true)}
    ${D.dias.length > 1 ? `<div class="a4-sec"><div class="a4-st"><b>Vistorias por dia</b>${ecLegenda(EC_ST.map(e => e.k).filter(k => D.c[k]))}</div>${ecGraficoSVG(D, true)}</div>` : ""}
    <div class="a4-sec"><div class="a4-st"><b>Vistorias com engenheiro</b><span>Só as vistorias feitas ou em andamento · aprovação = aprovadas entre as concluídas</span></div>${ecTabEng(D)}</div>
    <div class="a4-sec"><div class="a4-st"><b>Por responsável pela vistoria</b></div>${ecTabQuem(D)}</div>
    ${prob.length ? `<div class="a4-sec"><div class="a4-st"><b>Reprovadas, ausentes e pendentes (${prob.length})</b></div><table class="list ec-tab a4-lista"><thead><tr><th>Horário</th><th>Unidade</th><th>Cliente</th><th>Resultado</th><th>Responsável</th><th>Eng.</th></tr></thead><tbody>${prob.slice(0, MAXL).map(linha).join("")}</tbody></table>${prob.length > MAXL ? `<p class="a4-m">+ ${prob.length - MAXL} unidade(s): veja a lista completa no app.</p>` : ""}</div>` : ""}
    ${rod}</section>`;
  const p2 = `<section class="ec-a4">${ecCabA4(D, "Vistorias com o cliente · unidades")}<div class="a4-sec"><div class="a4-st"><b>Unidades</b><span>Situação da vistoria agendada no período</span></div>${M.leg}</div>${M.html}${rod}</section>`;
  return [p1, p2];
}
async function gerarResumoEC(formato){
  const D = ecDados(); if(!D.V.length){ toast("Aviso", "Nenhuma vistoria no período"); return; }
  S.carregando = "Gerando o resumo..."; render();
  try{
    await libsPdf();
    const nome = `Entregas - ${OBRA().nome} - ${(ecUmDia(D) ? fmtData(new Date(D.ini + "T00:00")) : fmtData(new Date())).replace(/\//g, "-")}`;
    const box = caixaMedida(); box.className = "gerando";
    const telas = [];
    for(const html of ecPaginasA4(D)){ box.innerHTML = html; await new Promise(r => setTimeout(r, 40));
      telas.push(await window.html2canvas(box.firstElementChild, { scale:2, backgroundColor:"#ffffff", logging:false, useCORS:true })); }
    box.remove();
    if(formato === "png"){
      // cada página vira uma imagem no tamanho da folha A4 (em pé), pronta para mandar no grupo
      telas.forEach((cv, i) => { const A = document.createElement("canvas"); A.width = 1588; A.height = 2246; const g = A.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, A.width, A.height);
        const s = Math.min((A.width - 120) / cv.width, (A.height - 120) / cv.height); g.drawImage(cv, (A.width - cv.width * s) / 2, 60, cv.width * s, cv.height * s);
        const a = document.createElement("a"); a.href = A.toDataURL("image/png"); a.download = `${nome} - ${i ? "2 unidades" : "1 resumo"}.png`; document.body.appendChild(a); a.click(); a.remove(); });
      toast("Sucesso", `${telas.length} imagens baixadas`, "Resumo e unidades, no tamanho A4.");
    } else {
      const pdf = new window.jspdf.jsPDF({ orientation:"portrait", unit:"mm", format:"a4", compress:true });
      telas.forEach((cv, i) => { if(i) pdf.addPage("a4", "portrait");
        const r = cv.height / cv.width, w = Math.min(194, 281 / r), h = w * r; pdf.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", (210 - w) / 2, 8, w, h); });
      pdf.save(nome + ".pdf"); toast("Sucesso", "PDF baixado", "Página 1: resumo · página 2: unidades.");
    }
  }catch(e){ console.error(e); toast("Erro", "Não foi possível gerar o resumo", msgErro(e)); document.getElementById("print")?.remove(); }
  S.carregando = ""; render();
}

Object.assign(ACOES_EXTRA, {
  ecper(el){ S.ind.ecIni = el.dataset.a; S.ind.ecFim = el.dataset.b; },
  ecfiltro(el){ S.ind.ecFiltro = el.dataset.v; },
  ecresumo(el){ return gerarResumoEC(el.dataset.f); }
});
