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

function ecPeriodo(){ const I = S.ind; if(I.ecIni == null){ I.ecIni = ""; I.ecFim = ""; } return [I.ecIni || "", I.ecFim || ""]; }   // padrão: todo o período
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
    out.push({ tAg:t, tRes:res || null, tIni:ini || null, d, iso:isoData(d), hora:t.agendamento.slice(11, 16), u:x, cliente:c ? tituloCase(c.nome) : "", n:t.repeticao || 1,
      st:res ? (res.acao === "aprovar" ? "Aprovado" : "Reprovado") : aus ? "Ausente" : ini ? "Em andamento" : "Pendente",
      quem:res ? res.autor : ini ? (ini.responsavel || ini.autor) : "", reg:res && res.registrado_por || "", eng:!!(eng && eng.tem), engNome:eng && eng.nome || "",
      engInf:!!eng, obsAus:aus ? fecha.obs || "" : "" });
  }));
  return out.sort((a, b) => a.d - b.d || nivel1Nome(a.u).localeCompare(nivel1Nome(b.u), undefined, { numeric:true }) || numUnd(a.u.unidade) - numUnd(b.u.unidade));
}
function ecDados(){
  const [ini, fim] = ecPeriodo(), horas = ecHoras(), V = vistoriasCliente().filter(v => (!ini || v.iso >= ini) && (!fim || v.iso <= fim) && (!horas.length || horas.includes(v.hora)));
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
// tooltip das vistorias em andamento: unidade, quem está fazendo e o engenheiro do cliente
const ecTipAndamento = L => L.filter(v => v.st === "Em andamento").map(v => `${nivel1Nome(v.u)} · ${v.u.unidade}: ${v.quem ? nomeUsuario(v.quem) : "sem responsável"}${v.eng ? ` · eng. ${v.engNome || "sim"}` : ""}`).join("\n");
function ecTabEng(D, pdf){
  const tot = { c:D.cF, L:D.F };
  const lin = (rot, e, tag) => `<tr${tag ? ` class="${tag}"` : ""}><td>${rot}</td>${EC_FEITAS.map(k => `<td class="n"${k === "Em andamento" && e.c[k] && !pdf ? ` data-tip="${esc(ecTipAndamento(e.L))}" tabindex="0" style="cursor:help;text-decoration:underline dotted"` : ""}>${e.c[k] || (tag ? 0 : "")}</td>`).join("")}<td class="n"><b>${e.L.length}</b>${tag ? "" : ` <span class="muted small">${ecPct(e.L.length, D.F.length)}</span>`}</td><td class="n">${ecTaxa(e.c)}</td></tr>`;
  return `<table class="list ec-tab"><thead><tr><th>Engenheiro</th>${ecTh("Aprovado")}${ecTh("Reprovado")}${ecTh("Em andamento")}<th class="n">Total</th><th class="n" title="Aprovadas entre as concluídas (aprovadas + reprovadas)">Aprovação</th></tr></thead>
    <tbody>${D.eng.map(e => lin(e.rot, e)).join("")}</tbody><tfoot>${lin("Total", tot, "tot")}</tfoot></table>`;
}
function ecTabQuem(D){
  if(!D.quem.length) return `<p class="small muted">Nenhuma vistoria feita ou iniciada no período.</p>`;
  return `<table class="list ec-tab"><thead><tr><th>Responsável pela vistoria</th>${ecTh("Aprovado")}${ecTh("Reprovado")}${ecTh("Em andamento")}<th class="n">Total</th><th class="n" title="Aprovadas entre as concluídas (aprovadas + reprovadas)">Aprovação</th></tr></thead><tbody>
    ${D.quem.map(q => `<tr><td>${esc(q.nome)}${q.reg ? ` <span class="muted small" title="Registradas no app pelo RC">· ${q.reg} reg. pelo RC</span>` : ""}</td>${EC_FEITAS.map(k => `<td class="n">${q.c[k] || ""}</td>`).join("")}<td class="n"><b>${q.L.length}</b></td><td class="n">${ecTaxa(q.c)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td>${EC_FEITAS.map(k => `<td class="n">${D.cF[k]}</td>`).join("")}<td class="n">${D.F.length}</td><td class="n">${ecTaxa(D.cF)}</td></tr></tfoot></table>`;
}
// tempo de vistoria: do Iniciar vistoria até aprovar/reprovar, em minutos (só as que foram iniciadas no app)
function ecTempos(D){
  const L = D.V.filter(v => v.tIni && v.tRes).map(v => Math.round((new Date(v.tRes.data) - new Date(v.tIni.data)) / 60000)).filter(m => m >= 0);
  return L.length ? { n:L.length, med:Math.round(L.reduce((a, b) => a + b, 0) / L.length), min:Math.min(...L), max:Math.max(...L) } : { n:0 };
}
function ecCards(D, pdf){
  const c = D.c, ag = D.V.length, feitas = c.Aprovado + c.Reprovado, T = ecTempos(D), eng = D.F.filter(v => v.eng).length;
  const k = (cls, rot, n, sub) => `<div class="${pdf ? "a4-k" : "ec-kpi"} ${cls}"><span>${rot}</span><b class="tnum">${n}</b><small>${sub}</small></div>`;
  const aus = `${c.Ausente} ausente${c.Ausente === 1 ? "" : "s"}`;
  return `<div class="${pdf ? "a4-ks" : "ec-kpis"}">${k("", "Vistorias agendadas", ag, `${feitas + c["Em andamento"]} compareceram · ${aus}`)}
    ${k("ok", "Aprovadas", c.Aprovado, `${ecPct(c.Aprovado, feitas)} das ${feitas} vistorias feitas`)}
    ${k("bad", "Reprovadas", c.Reprovado, `${ecPct(c.Reprovado, feitas)} das ${feitas} vistorias feitas`)}
    ${k("pend", "Pendentes", c.Pendente + c["Em andamento"], `${c["Em andamento"] ? `${c["Em andamento"]} em andamento · ` : "sem resultado · "}${aus} (${ecPct(c.Ausente, ag)})`)}
    ${k("eng", "Com engenheiro", eng, `${ecPct(eng, D.F.length)} das vistorias feitas`)}
    ${k("tmp", "Tempo médio de vistoria", T.n ? `${T.med}<small class="ec-un"> min</small>` : "-", T.n ? `menor ${T.min} min · maior ${T.max} min` : "sem vistoria iniciada e concluída no app")}</div>`;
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

// principais reprovas: itens do checklist reprovados nas vistorias concluídas do período (mais reprovados em cima)
function ecReprovas(D){
  const C = D.V.filter(v => v.tRes && Array.isArray(v.tRes.checklist) && v.tRes.checklist.length), M = new Map();
  C.forEach(v => v.tRes.checklist.forEach(x => { if(!x || !x.item) return; const k = x.item;
    if(!M.has(k)) M.set(k, { item:k, cat:x.cat || "", n:0, aval:0, us:[] }); const e = M.get(k);
    if(!x.h) e.aval++; if(ckProb(x)){ e.n++; e.us.push(`${nivel1Nome(v.u)} · ${v.u.unidade}`); } }));
  const L = [...M.values()].filter(e => e.n).sort((a, b) => b.n - a.n || a.item.localeCompare(b.item, undefined, { numeric:true }));
  return { nCk:C.length, nRep:C.filter(v => v.tRes.checklist.some(ckProb)).length, L, cats:L.some(e => e.cat === "construtivo") };
}
function ecReprovasHTML(D){
  const R = ecReprovas(D); if(!R.L.length) return "";
  const max = R.L[0].n, tot = R.L.reduce((s, e) => s + e.n, 0);
  const lin = (e, i) => { const k = e.item.indexOf(" · "), g = k > 0 ? e.item.slice(0, k) : "", t = k > 0 ? e.item.slice(k + 3) : e.item;
    return `<tr data-tip="${esc(e.us.join(", "))}"><td class="n muted tnum">${i + 1}</td><td class="ec-rp-it">${g ? `<span class="muted">${esc(g)} · </span>` : ""}<b>${esc(t)}</b>${R.cats && e.cat === "construtivo" ? ` <span class="ec-rp-cat">Construtivo</span>` : ""}</td>
      <td class="ec-rp-bar"><span style="width:${Math.max(4, e.n / max * 100)}%"></span></td><td class="n tnum"><b>${e.n}</b></td><td class="n tnum muted" title="Vistorias em que o item foi reprovado, entre as que avaliaram o item">${ecPct(e.n, e.aval)}</td></tr>`; };
  return `<section class="panel ec-rp"><div class="row ec-rp-h"><h2 class="h3" style="margin:0">Principais reprovas</h2><span class="small muted">por item do checklist</span><span class="spacer"></span>
      <span class="ec-rp-k"><b class="tnum">${R.nCk}</b> vistoria${R.nCk === 1 ? "" : "s"} com checklist</span><span class="ec-rp-k bad"><b class="tnum">${R.nRep}</b> com item reprovado</span><span class="ec-rp-k"><b class="tnum">${tot}</b> reprova${tot === 1 ? "" : "s"} em ${R.L.length} ite${R.L.length === 1 ? "m" : "ns"}</span></div>
    <div class="scrollbox ec-rp-box"><table class="list ec-tab ec-rp-tab"><thead><tr><th class="n">#</th><th>Item</th><th></th><th class="n">Reprovas</th><th class="n" title="Vistorias em que o item foi reprovado, entre as que avaliaram o item">% das vistorias</th></tr></thead><tbody>${R.L.map(lin).join("")}</tbody></table></div>
    <p class="small muted ec-nota" style="margin:6px 0 0">Vistorias aprovadas ou reprovadas no período. Passe o mouse no item para ver as unidades.</p></section>`;
}

/* ---------- tela ---------- */
const EC_FILTROS = [["todas", "Todas"], ["Aprovado", "Aprovadas"], ["Reprovado", "Reprovadas"], ["pend", "Pendentes"], ["Ausente", "Ausentes"]];
// período no filtro do cabeçalho (gaveta dos indicadores)
function ecFiltroPeriodo(){
  const [ini, fim] = ecPeriodo(), hoje = isoData(new Date()), ontem = isoData(new Date(Date.now() - 864e5));
  const d7 = isoData(new Date(Date.now() - 6 * 864e5)), m1 = isoData(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const at = (a, b) => ini === a && fim === b ? "on" : "";
  return `<div class="fsec"><b class="flbl">Período</b><div class="ec-chips hor-cfgs"><button class="chip ${at(hoje, hoje)}" data-act="ecper" data-a="${hoje}" data-b="${hoje}">Hoje</button><button class="chip ${at(ontem, ontem)}" data-act="ecper" data-a="${ontem}" data-b="${ontem}">Ontem</button>
      <button class="chip ${at(d7, hoje)}" data-act="ecper" data-a="${d7}" data-b="${hoje}">Últimos 7 dias</button><button class="chip ${at(m1, hoje)}" data-act="ecper" data-a="${m1}" data-b="${hoje}">Este mês</button><button class="chip ${at("", "")}" data-act="ecper" data-a="" data-b="">Todo o período</button></div>
    <div class="field"><label for="ec-ini" class="small">Início</label><input type="date" class="inp" id="ec-ini" data-ind="ecIni" value="${esc(ini)}"></div><div class="field"><label for="ec-fim" class="small">Término</label><input type="date" class="inp" id="ec-fim" data-ind="ecFim" value="${esc(fim)}" min="${esc(ini)}"></div></div>
    ${ini && ini === fim ? (() => { const hs = [...new Set(vistoriasCliente().filter(v => v.iso === ini).map(v => v.hora))].sort(), sel = ecHoras();
      return `<hr><div class="fsec"><b class="flbl">Horário</b>${hs.length ? `<div class="ec-chips hor-cfgs">${hs.map(h => { const n = vistoriasCliente().filter(v => v.iso === ini && v.hora === h).length; return `<button class="chip ${sel.includes(h) ? "on" : ""}" data-act="echora" data-v="${h}">${h} <b class="tnum">${n}</b></button>`; }).join("")}</div>${sel.length ? `<button class="linkbtn small" data-act="echora" data-v="">Todos os horários</button>` : `<span class="small muted">Toque em um ou mais horários para ver só eles.</span>`}` : `<span class="small muted">Nenhuma vistoria agendada neste dia.</span>`}</div>`; })() : ""}`;
}
// filtro por horário: só quando o período é um dia
const ecHoras = () => { const [ini, fim] = ecPeriodo(); return ini && ini === fim ? (S.ind.ecHoras || []) : []; };
const ecHorasTxt = () => { const h = ecHoras(); return h.length ? ` · ${h.slice().sort().join(", ")}` : ""; };
const ecTituloCab = () => { const [ini, fim] = ecPeriodo(); return `Vistorias com o cliente - ${ecPeriodoTxt({ ini, fim })}${ecHorasTxt()}`; };
function indEntregaCliente(){
  const D = ecDados(), I = S.ind;
  if(!D.V.length) return `<div class="panel empty"><b>Nenhuma vistoria com cliente agendada no período</b><span>Mude o período ou os blocos no filtro.</span></div>`;
  const fl = I.ecFiltro || "todas", noFil = v => fl === "todas" || (fl === "pend" ? v.st === "Pendente" || v.st === "Em andamento" : v.st === fl);
  const nF = k => D.V.filter(v => k === "todas" || (k === "pend" ? v.st === "Pendente" || v.st === "Em andamento" : v.st === k)).length;
  const lista = D.V.filter(noFil).map(v => `<tr><td class="tnum">${D.dias.length > 1 ? fmtData(v.d).slice(0, 5) + " " : ""}${esc(v.hora)}</td><td style="white-space:nowrap"><button class="linkbtn" data-act="abrirund" data-id="${v.u.id}">${esc(nivel1Nome(v.u))} · <b>${esc(v.u.unidade)}</b></button></td><td>${esc(v.cliente)}</td><td class="n">${v.n}ª</td>
    <td><span class="pill ec-pill" style="background:${EC_TINT[v.st]}">${v.st === "Ausente" ? "Cliente ausente" : v.st}</span>${v.obsAus ? ` <span class="muted small" title="${esc(v.obsAus)}">${esc(v.obsAus.slice(0, 40))}</span>` : ""}</td>
    <td>${v.quem ? esc(nomeUsuario(v.quem)) : `<span class="muted">-</span>`}${v.reg ? `<span class="muted small"> · reg. ${esc(nomeUsuario(v.reg))}</span>` : ""}</td>
    <td>${EC_FEITAS.includes(v.st) ? (v.eng ? `Sim${v.engNome ? ` <span class="muted small">· ${esc(v.engNome)}</span>` : ""}` : "Não") : `<span class="muted">-</span>`}</td></tr>`).join("");
  const M = ecMapa(D);
  return `<div class="ec">${ecCards(D)}
    ${D.dias.length > 1 ? `<section class="panel ec-graf"><div class="row"><h2 class="h3" style="margin:0">Vistorias por dia</h2><span class="small muted">${esc(ecPeriodoTxt(D))}</span><span class="spacer"></span>${ecLegenda(EC_ST.map(e => e.k).filter(k => D.c[k]))}</div><div class="ec-svgwrap">${ecGraficoSVG(D)}</div></section>` : ""}
    ${ecReprovasHTML(D)}
    <div class="ec-2"><section class="panel"><h2 class="h3">Vistorias com engenheiro</h2><p class="small muted ec-nota">Só as vistorias feitas ou em andamento (o cliente compareceu).</p><div style="overflow-x:auto">${ecTabEng(D)}</div></section>
      <section class="panel"><h2 class="h3">Por responsável</h2><p class="small muted ec-nota">Quem fez a vistoria (na vistoria em duas etapas, o responsável escolhido).</p><div style="overflow-x:auto">${ecTabQuem(D)}</div></section></div>
    <section class="panel"><div class="row ec-mapa-h"><h2 class="h3" style="margin:0">Unidades</h2><span class="small muted">situação da vistoria agendada no período</span></div>${M.leg}${M.html}</section>
    <section class="panel"><div class="row ec-lista-h"><h2 class="h3" style="margin:0">Vistorias <span class="muted small">(${D.V.length})</span></h2><span class="spacer"></span><div class="hor-cfgs">${EC_FILTROS.map(([k, t]) => `<button class="chip ${fl === k ? "on" : ""}" data-act="ecfiltro" data-v="${k}">${t} <b class="tnum">${nF(k)}</b></button>`).join("")}</div></div>
      <div class="scrollbox" id="ec-lista" data-keep-scroll><table class="list ec-tab"><thead><tr><th>Horário</th><th>Unidade</th><th>Cliente</th><th class="n">Vistoria</th><th>Resultado</th><th>Responsável</th><th>Engenheiro</th></tr></thead><tbody>${lista || `<tr><td colspan="7" class="muted">Nenhuma vistoria com esse filtro.</td></tr>`}</tbody></table></div></section></div>`;
}

/* ---------- resumo A4 (em pé): página 1 resumo, página 2 unidades ---------- */
function ecCabA4(D, sub){
  return `<header class="a4-h"><img src="${LOGOS.preta}" alt=""><div><b>${ecUmDia(D) ? `Entregas de ${esc(ecPeriodoTxt(D).replace(/^./, c => c.toLowerCase()))}` : `Entregas · ${esc(ecPeriodoTxt(D))}`}${esc(ecHorasTxt())}</b><span>${esc(OBRA().nome)} · ${sub}${S.ind.fil.blocos.length ? ` · ${esc(S.ind.fil.blocos.join(", "))}` : ""}</span></div></header>`;
}
function ecPaginasA4(D){
  const prob = D.V.filter(v => v.st !== "Aprovado"), MAXL = D.dias.length > 1 ? 16 : 22;
  const ordem = { Reprovado:0, Ausente:1, "Em andamento":2, Pendente:3 }; prob.sort((a, b) => ordem[a.st] - ordem[b.st] || a.d - b.d);
  const linha = v => `<tr><td>${D.dias.length > 1 ? fmtData(v.d).slice(0, 5) + " " : ""}${esc(v.hora)}</td><td><b>${esc(nivel1Nome(v.u))} · ${esc(v.u.unidade)}</b></td><td>${esc(v.cliente)}</td>
    <td><span class="a4-p" style="background:${EC_TINT[v.st]}">${v.st === "Ausente" ? "Cliente ausente" : v.st}</span></td><td>${esc(v.quem ? nomeUsuario(v.quem) : "-")}</td><td>${EC_FEITAS.includes(v.st) ? (v.eng ? "Sim" : "Não") : "-"}</td></tr>`;
  const M = ecMapa(D, true), rod = `<footer class="a4-f">Gestor de Entrega · gerado em ${fmtDTL(new Date())} por ${esc(nomeUsuario(REAL_USER))}</footer>`;
  const p1 = `<section class="ec-a4">${ecCabA4(D, "Vistorias com o cliente · resumo")}${ecCards(D, true)}
    ${D.dias.length > 1 ? `<div class="a4-sec"><div class="a4-st"><b>Vistorias por dia</b>${ecLegenda(EC_ST.map(e => e.k).filter(k => D.c[k]))}</div>${ecGraficoSVG(D, true)}</div>` : ""}
    <div class="a4-sec"><div class="a4-st"><b>Vistorias com engenheiro</b><span>Só as vistorias feitas ou em andamento · aprovação = aprovadas entre as concluídas</span></div>${ecTabEng(D, true)}</div>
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
  ecper(el){ S.ind.ecIni = el.dataset.a; S.ind.ecFim = el.dataset.b; S.ind.ecHoras = []; },
  echora(el){ const h = el.dataset.v, L = S.ind.ecHoras || []; S.ind.ecHoras = !h ? [] : L.includes(h) ? L.filter(x => x !== h) : [...L, h]; },
  ecfiltro(el){ S.ind.ecFiltro = el.dataset.v; },
  ecresumo(el){ return gerarResumoEC(el.dataset.f); }
});

/* ---------- PDF das vistorias com o cliente: uma vistoria por página (registro com checklist, fotos e assinatura) ---------- */
async function assinaturasDe(ts){
  const falta = ts.filter(t => t && !t.assinatura && t.tem_assinatura && t.id > 0).map(t => t.id);
  if(MODO_DEMO || !falta.length) return;
  for(let i = 0; i < falta.length; i += 40){
    const { data, error } = await sb.from("tarefas").select("id,assinatura").in("id", falta.slice(i, i + 40)); if(error) throw error;
    (data || []).forEach(r => { const t = DB.tarefas.find(x => x.id === r.id); if(t) t.assinatura = r.assinatura; });
  }
}
async function gerarPdfVistoriasCli(){
  const D = ecDados(), L = D.V.filter(v => v.tRes);
  if(!L.length){ toast("Aviso", "Nenhuma vistoria concluída no período", "Só entram as vistorias aprovadas ou reprovadas."); return; }
  const obra = OBRA(); S.carregando = "Preparando o PDF das vistorias..."; render();
  const passo = t => { S.carregando = t; const ov = document.querySelector(".loading"); if(ov) ov.lastChild.textContent = t; };
  try{
    await carregarScript("js/vendor/jspdf.umd.min.js");
    passo("Buscando as assinaturas..."); await assinaturasDe(L.map(v => v.tRes));
    const pdf = new window.jspdf.jsPDF({ orientation:"portrait", unit:"mm", format:"a4", compress:true });
    const W = 210, M = 14, CW = W - 2 * M, BOT = 282; let y = M, atual = null;
    const txt = (t, x, sz = 9, st = "normal", cor = [40, 40, 40], w = CW) => { pdf.setFont("helvetica", st); pdf.setFontSize(sz); pdf.setTextColor(...cor); const Ls = pdf.splitTextToSize(String(t || ""), w); pdf.text(Ls, x, y + sz * 0.35); return Ls.length * sz * 0.42; };
    const logo = await cefImagem({ url:LOGOS.preta }), LH = 8, LW = logo ? LH * logo.w / logo.h : 0;
    const cab = () => { if(logo) pdf.addImage(logo.d, "JPEG", M, y, LW, LH);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5); pdf.setTextColor(110, 110, 110);
      pdf.text(`${obra.nome} · Vistoria com o cliente${atual ? " · " + nivel1Nome(atual.u) + " · " + atual.u.unidade : ""}`, M + LW + (logo ? 4 : 0), y + LH / 2, { baseline:"middle" });
      pdf.setFont("helvetica", "normal"); pdf.text(`gerado em ${fmtDTL(new Date())}`, W - M, y + LH / 2, { align:"right", baseline:"middle" });
      pdf.setDrawColor(255, 145, 20); pdf.setLineWidth(0.6); pdf.line(M, y + LH + 2.5, W - M, y + LH + 2.5); pdf.setLineWidth(0.2); y += LH + 7; };
    const espaco = h => { if(y + h > BOT){ pdf.addPage(); y = M; cab(); } };
    const fotos = async (F, x0) => { if(!F || !F.length) return; let x = x0; const H = 36;
      for(const f of F){ const im = await cefImagem(f); if(!im) continue; const w = Math.min(52, H * im.w / im.h), h = w * im.h / im.w;
        if(x + w > W - M){ x = x0; y += H + 3; } espaco(H + 3); pdf.addImage(im.d, "JPEG", x, y, w, h); x += w + 3; }
      y += H + 4; };
    const par = (rot, val, x, w) => { const y0 = y; txt(rot, x, 7.5, "normal", [120, 120, 120], w); y += 3.6; const h = txt(val || "-", x, 9.5, "bold", [35, 35, 35], w); y = y0; return 3.6 + h; };
    for(let k = 0; k < L.length; k++){
      const v = L[k], t = v.tRes, ok = t.acao === "aprovar", c = clienteById(v.u.id_cliente); atual = v;
      passo(`Montando o PDF (vistoria ${k + 1} de ${L.length})...`);
      if(k) pdf.addPage(); y = M; cab();
      // unidade e cliente
      y += txt(`${nivel1Nome(v.u)}${nivel2Nome(v.u) ? " · " + nivel2Nome(v.u) : ""} · ${v.u.unidade}`, M, 16, "bold"); y += 1.5;
      y += txt(`Cliente: ${v.cliente || "-"}${c && c.telefone ? "   ·   " + fmtTel(c.telefone) : ""}${c && c.email ? "   ·   " + c.email : ""}`, M, 9.5, "normal", [70, 70, 70]); y += 4;
      // resultado em destaque
      const BH = 22; pdf.setFillColor(...(ok ? [46, 125, 50] : [198, 40, 40])); pdf.roundedRect(M, y, CW, BH, 2.5, 2.5, "F");
      pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(22); pdf.text(ok ? "VISTORIA APROVADA" : "VISTORIA REPROVADA", M + 8, y + BH / 2, { baseline:"middle" });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.text(`${v.n}ª vistoria com o cliente`, W - M - 8, y + BH / 2 - 2.6, { align:"right", baseline:"middle" }); pdf.text(fmtDTL(new Date(t.data)), W - M - 8, y + BH / 2 + 2.6, { align:"right", baseline:"middle" });
      y += BH + 6;
      // dados
      const col = CW / 3, h1 = Math.max(par("Agendada para", v.tAg.agendamento, M, col - 4), par("Realizada em", fmtDTL(new Date(t.data)), M + col, col - 4), par("Responsável pela vistoria", nomeUsuario(t.autor), M + 2 * col, col - 4)); y += h1 + 3;
      const h2 = Math.max(par("Engenheiro / responsável técnico do cliente", v.eng ? `Sim${v.engNome ? " · " + v.engNome : ""}` : v.engInf ? "Não" : "Não informado", M, 2 * col - 4), par("Registrado no app por", t.registrado_por ? nomeUsuario(t.registrado_por) : nomeUsuario(t.autor), M + 2 * col, col - 4)); y += h2 + 4;
      // respostas e observações
      const resp = [...(v.tIni && v.tIni.campos || []), ...(t.campos || [])].filter(z => !/engenheiro|respons[aá]vel t[eé]cnico|corrigido pelo admin/i.test(z.r));
      if(t.obs || resp.length){ espaco(10); pdf.setDrawColor(230); pdf.line(M, y, W - M, y); y += 3;
        if(t.obs){ y += txt(`Observações: ${t.obs}`, M, 9, "normal", [50, 50, 50]) + 1.5; }
        resp.forEach(z => { espaco(6); y += txt(`${z.r}: ${z.v}`, M, 9, "normal", [50, 50, 50]) + 1.5; }); y += 2; }
      // checklist
      const ck = Array.isArray(t.checklist) ? t.checklist : null;
      if(ck){ espaco(12); y += txt(`Checklist (${ck.length} itens · ${ck.filter(ckProb).length} reprovado(s))`, M, 11, "bold") + 2;
        pdf.setFillColor(242, 242, 242); pdf.rect(M, y, CW, 6, "F"); y += 1; txt("Item", M + 1.5, 8, "bold", [90, 90, 90]); txt("Categoria", M + 115, 8, "bold", [90, 90, 90], 30); txt("Resultado", M + 150, 8, "bold", [90, 90, 90], 30); y += 5.5;
        for(const x of ck){ const pb = ckProb(x), cat = x.cat || (x.r === "acabamento" ? "acabamento" : "construtivo");
          espaco(7); pdf.setDrawColor(235); pdf.line(M, y + 5, W - M, y + 5);
          txt(x.item, M + 1.5, 9, pb ? "bold" : "normal", [40, 40, 40], 110); txt(CK_CAT_CURTO[cat] || "", M + 115, 8, "normal", [110, 110, 110], 30);
          txt(pb ? "Reprovado" : x.h ? "Aprovado antes" : "Aprovado", M + 150, 9, "bold", pb ? [198, 40, 40] : [46, 125, 50], 32); y += 6.5;
          if(pb && x.com){ espaco(6); y += txt(`Problema: ${x.com}`, M + 4, 8.5, "italic", [70, 70, 70], CW - 4) + 1.5; }
          if(x.fotos && x.fotos.length) await fotos(x.fotos, M + 4);
        }
        y += 3; }
      else { espaco(8); y += txt("Vistoria sem checklist registrado no app.", M, 9, "italic", [110, 110, 110]) + 4; }
      // anexos
      if(t.anexos && t.anexos.length){ const im = t.anexos.filter(a => /\.(jpe?g|png|webp)$/i.test(a.nome || ""));
        if(im.length){ espaco(10); y += txt("Anexos", M, 11, "bold") + 2; await fotos(im, M); }
        const outros = t.anexos.filter(a => !im.includes(a)); if(outros.length){ espaco(6); y += txt(`Outros anexos: ${outros.map(a => a.nome).join(", ")}`, M, 8.5, "normal", [90, 90, 90]) + 3; } }
      // assinatura
      espaco(52); y += 2; y += txt("Assinatura do cliente", M, 11, "bold") + 2;
      pdf.setDrawColor(200); pdf.roundedRect(M, y, 110, 36, 2, 2, "S");
      if(t.assinatura){ const im = await cefImagem({ url:t.assinatura }); if(im){ const k = Math.min(106 / im.w, 32 / im.h), w = im.w * k, h = im.h * k; pdf.addImage(im.d, "JPEG", M + 2 + (106 - w) / 2, y + 2 + (32 - h) / 2, w, h); } }
      else { const y0 = y; y += 15; txt(t.tem_assinatura ? "Assinatura não carregada" : "Sem assinatura registrada no app", M + 4, 9, "italic", [140, 140, 140], 100); y = y0; }
      y += 38; txt(v.cliente || "", M, 9, "bold", [60, 60, 60], 110); y += 4.5; txt(`Assinado no app em ${fmtDTL(new Date(t.data))}`, M, 8, "normal", [120, 120, 120], 110);
    }
    const n = pdf.getNumberOfPages(); for(let i = 1; i <= n; i++){ pdf.setPage(i); pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(140); pdf.text(`${i} / ${n}`, W - M, 292, { align:"right" }); }
    pdf.save(`Vistorias com cliente - ${obra.nome} - ${(ecUmDia(D) ? fmtData(new Date(D.ini + "T00:00")) : fmtData(new Date())).replace(/\//g, "-")}.pdf`);
    toast("Sucesso", "PDF das vistorias baixado", `${L.length} vistoria(s) · ${n} página(s)`);
  }catch(e){ console.error(e); toast("Erro", "Não foi possível gerar o PDF das vistorias", msgErro(e)); }
  S.carregando = ""; render();
}
Object.assign(ACOES_EXTRA, { ecvistpdf(){ return gerarPdfVistoriasCli(); } });
