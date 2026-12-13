/* ============================================================
   CONTROLE DE PRODUÇÃO — app.js  (interface e fluxos)
   ============================================================ */
(function () {
  'use strict';
  const VERSAO_APP = '2.0.2';
  const ARQUIVO_MODELO = 'Controle_Producao_Entregas.xlsx';          // na raiz do site
  const ARQUIVO_MODELO_ALT = 'modelo/Controle_Producao_Entregas.xlsx'; // cópia antiga (reserva)
  const $ = (s, r) => (r || document).querySelector(s);
  const app = $('#app');

  /* ---------- utilitários ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const p2 = (n) => String(n).padStart(2, '0');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const fmtData = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const fmtDataCurta = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}` : ''; };
  const fmtDataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const lerQtd = (s) => { const d = String(s || '').replace(/\D/g, '').slice(0, 9); return d ? parseInt(d, 10) : 0; };
  const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s + 'T00:00:00')) && s >= '2000-01-01' && s <= '2100-12-31';
  const ordProd = (a, b) => (a.data === b.data ? (a.registradoEm || '').localeCompare(b.registradoEm || '') : a.data.localeCompare(b.data));

  const I = {
    lancar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M12 8v8M8 12h8"/></svg>',
    prog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M8 15h3M13 15h3"/></svg>',
    print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><rect x="7" y="14" width="10" height="7" rx="1"/></svg>',
    hist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
    volta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    lixo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    xls: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 11l5 5 5-5M4 20h16"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg>'
  };

  /* ---------- toast / carregando / modal ---------- */
  let tToast;
  function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => { t.hidden = true; }, ms || 2800); }
  const carregando = (txt) => { $('#carregando-txt').textContent = txt || 'Aguarde…'; $('#carregando').hidden = false; };
  const pronto = () => { $('#carregando').hidden = true; };

  function modal(html, botoes) {
    return new Promise((res) => {
      const m = $('#modal');
      m.innerHTML = `<div class="caixa" role="dialog" aria-modal="true">${html}<div class="pilha">${botoes.map((b, i) => `<button class="btn ${b.c || ''}" data-m="${i}">${b.t}</button>`).join('')}</div></div>`;
      m.hidden = false;
      const fechar = () => { m.hidden = true; m.innerHTML = ''; m.onclick = null; };
      m.onclick = (e) => {
        const b = e.target.closest('[data-m]');
        if (b) {
          const bt = botoes[+b.dataset.m];
          if (bt.validar) { const msg = bt.validar(m); if (msg) { toast(msg); return; } }
          const val = bt.coletar ? bt.coletar(m) : undefined;
          fechar(); res({ i: +b.dataset.m, val });
        } else if (e.target === m) { fechar(); res({ i: -1 }); }
      };
    });
  }
  const confirmar = async (titulo, texto, sim, perigo) =>
    (await modal(`<h3>${esc(titulo)}</h3><p>${texto}</p>`, [{ t: sim, c: perigo ? 'perigo' : 'azul' }, { t: 'CANCELAR', c: 'fantasma' }])).i === 0;

  /* ============================================================
     DADOS EM MEMÓRIA (a programação original e o cálculo)
     ============================================================ */
  let MODELO = null;       // { bytes: ArrayBuffer, nome, personalizado }
  let BASE = null;         // programação original lida da planilha modelo
  let PROD = [];           // lançamentos de produção
  let CALC = null;         // { linhas, resumo }

  async function carregarModelo() {
    const salvo = await DB.modeloAtivo();
    if (salvo && salvo.bytes) {
      try { const b = await Xlsx.lerBase(salvo.bytes); return { bytes: salvo.bytes, nome: salvo.nome, personalizado: true, base: b }; }
      catch (e) { console.warn('Modelo personalizado inválido, usando o original', e); }
    }
    let r = await fetch(ARQUIVO_MODELO, { cache: 'no-cache' }).catch(() => null);
    if (!r || !r.ok) r = await fetch(ARQUIVO_MODELO_ALT).catch(() => null);
    if (!r || !r.ok) throw new Error('Não foi possível carregar a planilha modelo (' + ARQUIVO_MODELO + ').');
    const bytes = await r.arrayBuffer();
    return { bytes, nome: 'Controle_Producao_Entregas.xlsx', personalizado: false, base: await Xlsx.lerBase(bytes) };
  }
  async function carregarTudo() {
    const m = await carregarModelo();
    MODELO = m; BASE = m.base;
    await recarregarProducao();
  }
  async function recarregarProducao() {
    PROD = (await DB.todasProducoes()).sort(ordProd);
    recalcular();
  }
  function recalcular() { CALC = Motor.calcular(BASE.itens, PROD); }

  /* ---------- roteador ---------- */
  const ir = (h) => { if (location.hash === h) render(); else location.hash = h; };
  let token = 0;
  let sessaoResultado = null;
  let P = { aba: 'entregas', mat: '', cd: '', so: false };                 // tela Programação
  let H = { mat: '', de: '', ate: '', limite: 100 };                       // tela Histórico
  let L = { material: '', data: '' };                                      // rascunho do lançamento
  let incluirDetalhe = true;

  async function render() {
    const meu = ++token;
    const rota = (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
    window.scrollTo(0, 0);
    try {
      const r = rota[0] || 'inicio';
      let html;
      if (r === 'inicio') html = await telaInicio();
      else if (r === 'lancar') html = telaLancar();
      else if (r === 'salvo') html = telaSalvo();
      else if (r === 'programacao') html = telaProgramacao();
      else if (r === 'imprimir') html = telaImprimir();
      else if (r === 'historico') html = telaHistorico();
      else if (r === 'backup') html = await telaBackup();
      else html = await telaInicio();
      if (meu !== token) return;
      app.innerHTML = html;
      if (r === 'lancar') atualizarPrevia();
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="aviso erro"><b>Ocorreu um erro.</b><br>${esc(e.message || e)}</div><button class="btn" data-ir="#/">VOLTAR AO INÍCIO</button>`;
    }
  }
  const redirecionar = (h) => { setTimeout(() => ir(h), 0); return ''; };
  const topo = (titulo, volta) => `<div class="topo"><button class="voltar" data-ir="${volta || '#/'}" aria-label="Voltar">${I.volta}</button><h2>${esc(titulo)}</h2></div>`;
  const opcoesMaterial = (sel, todos) => (todos ? `<option value="">Todos os materiais</option>` : `<option value="" disabled ${sel ? '' : 'selected'}>Escolha o material…</option>`)
    + BASE.materiais.map((m) => `<option value="${esc(m)}" ${m === sel ? 'selected' : ''}>${esc(m)}</option>`).join('');
  const modelosDoMaterial = (m) => Array.from(new Set(BASE.itens.filter((i) => i.material === m).map((i) => i.modelo)));
  const rotuloStatus = (s) => (s === 'ATENDIDO' ? 'Atendido' : s === 'PARCIAL' ? 'Parcial' : 'Pendente');

  /* ============================================================
     TELA INICIAL
     ============================================================ */
  let promptInstalar = null;
  async function telaInicio() {
    const [ultimo, alter, legado] = await Promise.all([DB.meta('cp_ultimoBackup', null), DB.meta('cp_alteracoes', 0), DB.contarLegado()]);
    const t = CALC.resumo.total;
    const dias = ultimo ? Math.floor((Date.now() - new Date(ultimo)) / 864e5) : null;
    const precisa = PROD.length > 0 && ((!ultimo) || (alter > 0 && dias >= 7));
    return `
      <div class="marca">
        <img class="logo" src="icons/icon-192.png" alt="">
        <h1>CONTROLE DE PRODUÇÃO</h1>
        <p>Registre a produção e acompanhe as entregas.</p>
      </div>
      <div class="indicadores tres-col">
        <div class="ind"><small>Total produzido</small><b>${fmt(t.produzido)}</b></div>
        <div class="ind"><small>Total programado</small><b>${fmt(t.programado)}</b></div>
        <div class="ind destaque-ind"><small>Total restante</small><b>${fmt(t.restante)}</b></div>
      </div>
      ${precisa ? `<button class="aviso" style="width:100%;text-align:left;cursor:pointer" data-ir="#/backup"><b>⚠ Faça um backup.</b> ${ultimo ? `Último backup há ${dias} dia(s), com alterações depois dele.` : 'Você ainda não fez nenhum backup dos seus dados.'}</button>` : ''}
      <div class="pilha">
        <button class="btn principal" data-ir="#/lancar">${I.lancar}LANÇAR PRODUÇÃO</button>
        <button class="btn grande" data-ir="#/programacao">${I.prog}VER PROGRAMAÇÃO</button>
        <button class="btn grande" data-ir="#/imprimir">${I.print}GERAR PLANILHA PARA IMPRESSÃO</button>
      </div>
      <div class="links2"><button class="link" data-ir="#/historico">Histórico de produção</button><span>·</span><button class="link" data-ir="#/backup">Backup e dados</button></div>
      ${promptInstalar ? `<button class="link" data-a="instalar">Instalar o aplicativo neste aparelho</button>` : ''}
      ${legado ? `<p class="nota" style="text-align:center">Os dados do aplicativo antigo (${fmt(legado)} produto(s) com fotos) continuam guardados neste aparelho, sem alteração.</p>` : ''}
      <p class="rodape">Seus dados ficam somente neste aparelho · funciona offline · v${VERSAO_APP}</p>`;
  }

  /* ============================================================
     LANÇAR PRODUÇÃO
     ============================================================ */
  function telaLancar() {
    if (!L.data) L.data = hojeISO();
    return `${topo('Lançar produção')}
      <label class="campo"><span>Data da produção</span><input class="entrada" id="f-data" type="date" value="${esc(L.data)}"></label>
      <label class="campo"><span>Modelo / material produzido</span>
        <select class="entrada" id="f-mat">${opcoesMaterial(L.material)}</select>
      </label>
      <div class="nota" id="modelos-mat" style="margin:-6px 0 14px"></div>
      <label class="campo"><span>Quantidade produzida</span><input class="entrada grande" id="f-qtd" data-qtd type="text" inputmode="numeric" placeholder="0" autocomplete="off"></label>
      <div class="cartao" id="previa-cartao" hidden></div>
      <button class="btn azul" data-a="registrar">REGISTRAR PRODUÇÃO</button>
      <button class="link" data-ir="#/historico">Ver histórico de lançamentos</button>`;
  }

  function atualizarPrevia() {
    const q = $('#f-qtd'), sel = $('#f-mat'), cart = $('#previa-cartao'), mm = $('#modelos-mat');
    if (!q || !sel) return;
    const n = lerQtd(q.value);
    q.value = n ? fmt(n) : '';
    const mat = sel.value;
    mm.innerHTML = mat ? 'Modelos deste material:<br>' + modelosDoMaterial(mat).map((m) => esc(m)).join('<br>') : '';
    if (!mat) { cart.hidden = true; return; }
    const atual = CALC.resumo.porMaterial.find((m) => m.material === mat) || { programado: 0, restante: 0, abatido: 0 };
    let depois = atual.restante, linhaDepois = '';
    const data = $('#f-data').value;
    if (n && dataValida(data)) {
      const imp = Motor.impacto(BASE.itens, PROD, PROD.concat([{ id: '_', data, material: mat, quantidade: n, registradoEm: '9' }]), mat);
      depois = imp.restanteDepois;
      linhaDepois = `<div class="tres"><div><small>Será abatido</small><b>${fmt(imp.abatidoDepois - imp.abatidoAntes)}</b></div><div><small>Restante depois</small><b>${fmt(depois)}</b></div></div>`;
    }
    cart.hidden = false;
    cart.innerHTML = `<h3>${esc(mat)}</h3><div class="tres" style="margin-top:0"><div><small>Programado</small><b>${fmt(atual.programado)}</b></div><div><small>Restante agora</small><b>${fmt(atual.restante)}</b></div></div>${linhaDepois}`;
  }

  async function registrar(el) {
    const data = $('#f-data').value, material = $('#f-mat').value, quantidade = lerQtd($('#f-qtd').value);
    if (!dataValida(data)) { toast('Informe a data da produção.'); return; }
    if (!material) { toast('Escolha o material produzido.'); $('#f-mat').focus(); return; }
    if (!quantidade) { toast('Informe a quantidade produzida.'); $('#f-qtd').focus(); return; }
    el.disabled = true;
    try {
      const antes = PROD.slice();
      const novo = await DB.adicionarProducao({ data, material, quantidade });
      pedirPersistencia();
      await recarregarProducao();
      const imp = Motor.impacto(BASE.itens, antes, PROD, material);
      sessaoResultado = { material, data, quantidade, abatido: imp.abatidoDepois - imp.abatidoAntes, restante: imp.restanteDepois, sobra: imp.sobraDepois, id: novo.id };
      L = { material: '', data: L.data };
      ir('#/salvo');
    } catch (e) { el.disabled = false; toast('Erro ao salvar: ' + (e.message || e), 5000); }
  }

  function telaSalvo() {
    const r = sessaoResultado; if (!r) return redirecionar('#/');
    return `<div class="sucesso"><div class="ok">${I.ok}</div><h2>Produção registrada!</h2></div>
      <div class="cartao"><div class="destaque"><small>${esc(r.material)}</small><b>+${fmt(r.quantidade)}</b><small>produzido em ${fmtData(r.data)}</small></div>
        <div class="tres"><div><small>Abatido na programação</small><b>${fmt(r.abatido)}</b></div><div><small>Restante do material</small><b>${fmt(r.restante)}</b></div></div>
        ${r.sobra > 0 ? `<p class="nota" style="margin-top:10px;text-align:center">Produção sem entrega a abater neste material: <b style="color:#fff">${fmt(r.sobra)}</b></p>` : ''}
      </div>
      <div class="pilha">
        <button class="btn azul" data-ir="#/programacao">${I.prog}VER PROGRAMAÇÃO</button>
        <button class="btn" data-ir="#/lancar">${I.lancar}LANÇAR OUTRA PRODUÇÃO</button>
        <button class="btn fantasma" data-ir="#/">VOLTAR AO INÍCIO</button>
      </div>`;
  }

  /* ============================================================
     PROGRAMAÇÃO
     ============================================================ */
  function telaProgramacao() {
    const abas = [['entregas', 'ENTREGAS'], ['planilha', 'PLANILHA'], ['material', 'POR MATERIAL']];
    let corpo = '';
    if (P.aba === 'entregas') corpo = abaEntregas();
    else if (P.aba === 'planilha') corpo = abaPlanilha();
    else corpo = abaMaterial();
    const t = CALC.resumo.total;
    return `${topo('Programação de entregas')}
      <div class="indicadores tres-col" style="margin-bottom:14px">
        <div class="ind"><small>Programado</small><b>${fmt(t.programado)}</b></div>
        <div class="ind"><small>Abatido</small><b>${fmt(t.abatido)}</b></div>
        <div class="ind destaque-ind"><small>Restante</small><b>${fmt(t.restante)}</b></div>
      </div>
      <div class="abas">${abas.map(([k, r]) => `<button class="aba ${P.aba === k ? 'ativa' : ''}" data-a="aba-prog" data-v="${k}">${r}</button>`).join('')}</div>
      ${corpo}`;
  }

  function abaEntregas() {
    let ls = CALC.linhas.slice();
    if (P.mat) ls = ls.filter((l) => l.material === P.mat);
    if (P.cd) ls = ls.filter((l) => l.cd === P.cd);
    if (P.so) ls = ls.filter((l) => l.restante > 0);
    ls.sort((a, b) => a.data.localeCompare(b.data) || a.cd.localeCompare(b.cd) || a.linhaCtrl - b.linhaCtrl);
    const filtros = `<div class="filtros-linha">
        <select class="entrada pequena" data-f="mat">${opcoesMaterial(P.mat, true)}</select>
        <select class="entrada pequena" data-f="cd"><option value="">Todos os CDs</option>${BASE.cds.map((c) => `<option ${c === P.cd ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      </div>
      <label class="check"><input type="checkbox" data-f="so" ${P.so ? 'checked' : ''}> Mostrar só o que ainda falta produzir</label>`;
    if (!ls.length) return filtros + '<div class="vazio">Nada para mostrar com este filtro.</div>';
    let html = filtros, dataAtual = '', cdAtual = '';
    ls.forEach((l) => {
      if (l.data !== dataAtual) { dataAtual = l.data; cdAtual = ''; html += `<h3 class="data-saida">Saída ${fmtData(l.data)}</h3>`; }
      if (l.cd !== cdAtual) { cdAtual = l.cd; html += `<div class="cd-titulo">${esc(l.cd)}</div>`; }
      html += `<button class="entrega" data-a="conferir" data-id="${esc(l.id)}">
        <div class="e-topo"><span class="e-nome">${esc(l.modelo)}</span><span class="chip st-${l.status.toLowerCase()}">${rotuloStatus(l.status)}</span></div>
        <div class="e-mat">${esc(l.material)}</div>
        <div class="e-nums"><div><small>Original</small><b>${fmt(l.qtd)}</b></div><div><small>Abatido</small><b>${fmt(l.abatido)}</b></div><div><small>Restante</small><b class="${l.restante > 0 ? 'falta' : 'zero'}">${fmt(l.restante)}</b></div></div>
      </button>`;
    });
    return html + '<p class="nota" style="text-align:center;margin-top:10px">Toque em uma entrega para conferir o cálculo.</p>';
  }

  function abaPlanilha() {
    const por = new Map(CALC.linhas.map((l) => [l.modelo + '|' + l.cd, l]));
    const datas = {}; BASE.itens.forEach((i) => { datas[i.cd] = i.data; });
    const totCd = {}; BASE.cds.forEach((c) => { totCd[c] = 0; });
    let tot = 0;
    const linhas = BASE.modelos.map((m) => {
      let s = 0;
      const cel = BASE.cds.map((c) => { const l = por.get(m + '|' + c); const v = l ? l.restante : 0; s += v; totCd[c] += v; return `<td class="${v === 0 ? 'zero' : ''}">${fmt(v)}</td>`; }).join('');
      tot += s;
      return `<tr><th>${esc(m)}</th>${cel}<td class="tt">${fmt(s)}</td></tr>`;
    }).join('');
    return `<p class="nota" style="margin-bottom:8px">Saldos restantes, na mesma disposição da planilha oficial.</p>
      <div class="rolagem"><table class="matriz"><thead><tr><th>Modelo</th>${BASE.cds.map((c) => `<th>${esc(c)}</th>`).join('')}<th>Total</th></tr></thead>
      <tbody>${linhas}<tr class="tot"><th>TOTAL POR DESTINO</th>${BASE.cds.map((c) => `<td>${fmt(totCd[c])}</td>`).join('')}<td>${fmt(tot)}</td></tr>
      <tr class="dt"><th>Data de saída</th>${BASE.cds.map((c) => `<td>${fmtDataCurta(datas[c])}</td>`).join('')}<td></td></tr></tbody></table></div>`;
  }

  function abaMaterial() {
    return CALC.resumo.porMaterial.map((m) => `<div class="cartao"><h3>${esc(m.material)}</h3>
        <div class="tres cinco"><div><small>Programado</small><b>${fmt(m.programado)}</b></div><div><small>Produzido</small><b>${fmt(m.produzido)}</b></div>
        <div><small>Abatido</small><b>${fmt(m.abatido)}</b></div><div><small>Falta produzir</small><b class="${m.restante > 0 ? 'falta' : 'zero'}">${fmt(m.restante)}</b></div>
        <div><small>Sobra de produção</small><b>${fmt(m.sobra)}</b></div></div>
        <p class="nota" style="margin-top:10px">${modelosDoMaterial(m.material).map(esc).join('<br>')}</p></div>`).join('')
      + '<p class="nota">“Sobra de produção” é o que foi produzido e ainda não tem entrega programada para abater (produção acima da programação, ou lançada com data posterior às saídas).</p>';
  }

  /* conferência do cálculo de uma entrega */
  function conferir(id) {
    const l = CALC.linhas.find((x) => x.id === id); if (!l) return;
    const d = l.detalhe;
    const lancs = Motor.lancamentosConsiderados(PROD, l.material, l.data);
    const grupo = CALC.linhas.filter((x) => x.material === l.material && x.data === l.data);
    const bruto = d.totalGrupo ? (d.alocado * l.qtd) / d.totalGrupo : 0;
    modal(`<h3>Conferir cálculo</h3>
      <div class="conf">
        <p><b>${esc(l.modelo)}</b><br>${esc(l.cd)} · saída ${fmtData(l.data)}<br>Material: <b>${esc(l.material)}</b></p>
        <ol>
          <li>Produzido deste material até ${fmtData(l.data)}: <b>${fmt(d.producaoAcumulada)}</b>
            ${lancs.length ? `<div class="mini-lista">${lancs.map((p) => `${fmtData(p.data)} → ${fmt(p.quantidade)}`).join('<br>')}</div>` : ''}</li>
          <li>Menos a quantidade original das saídas anteriores do mesmo material: <b>${fmt(d.anteriores)}</b></li>
          <li>Disponível para esta data: <b>${fmt(d.disponivel)}</b></li>
          <li>Total original das saídas deste material em ${fmtData(l.data)} (${grupo.length} item(ns)): <b>${fmt(d.totalGrupo)}</b></li>
          <li>Aplicado nesta data: o menor entre ${fmt(d.totalGrupo)} e ${fmt(d.disponivel)} = <b>${fmt(d.alocado)}</b></li>
          ${grupo.length > 1 ? `<li>Parte deste item: ${fmt(d.alocado)} × ${fmt(l.qtd)} ÷ ${fmt(d.totalGrupo)} = ${bruto.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} → <b>${fmt(l.abatido)}</b> (peças inteiras; a soma dos itens fecha em ${fmt(d.alocado)})</li>` : ''}
        </ol>
        <div class="tres"><div><small>Original</small><b>${fmt(l.qtd)}</b></div><div><small>Abatido</small><b>${fmt(l.abatido)}</b></div></div>
        <div class="tres" style="margin-top:8px"><div><small>Restante</small><b>${fmt(l.restante)}</b></div><div><small>Situação</small><b>${rotuloStatus(l.status)}</b></div></div>
      </div>`, [{ t: 'FECHAR', c: 'azul' }]);
  }

  /* ============================================================
     IMPRESSÃO / EXPORTAÇÃO
     ============================================================ */
  function telaImprimir() {
    const t = CALC.resumo.total;
    return `${topo('Planilha para impressão')}
      <div class="cartao"><h3>Situação atual da programação</h3>
        <div class="tres cinco" style="margin-top:0"><div><small>Programado</small><b>${fmt(t.programado)}</b></div><div><small>Abatido</small><b>${fmt(t.abatido)}</b></div><div><small>Restante</small><b>${fmt(t.restante)}</b></div></div>
        <p class="nota" style="margin-top:12px">A planilha sai no mesmo formato da planilha oficial, com os saldos restantes nas mesmas posições. O arquivo original não é alterado.</p>
      </div>
      <div class="pilha">
        <button class="btn azul grande" data-a="baixar-excel">${I.xls}BAIXAR EXCEL ATUALIZADO</button>
        <button class="btn grande" data-a="gerar-pdf">${I.pdf}GERAR PDF PARA IMPRESSÃO</button>
      </div>
      <label class="check" style="margin-top:14px"><input type="checkbox" data-f="detalhe" ${incluirDetalhe ? 'checked' : ''}> Incluir no PDF a página “Controle automático” (detalhe do abatimento por entrega)</label>
      <p class="nota" style="margin-top:8px">Planilha usada: ${esc(MODELO.nome)}${MODELO.personalizado ? ' (modelo personalizado)' : ' (modelo oficial)'}.</p>`;
  }

  function baixar(blob, nome) {
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  async function baixarExcel() {
    carregando('Gerando o Excel…');
    try {
      const { bytes, agrupado } = await Xlsx.gerarExcel(MODELO.bytes, BASE, CALC.linhas, PROD);
      pronto();
      baixar(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Controle_Producao_Entregas_ATUALIZADO_${hojeISO()}.xlsx`);
      toast(agrupado ? 'Excel gerado (lançamentos agrupados por material e data).' : 'Excel atualizado gerado.', 3500);
    } catch (e) { pronto(); console.error(e); toast('Erro ao gerar o Excel: ' + (e.message || e), 6000); }
  }
  async function gerarPDF() {
    carregando('Gerando o PDF…');
    try {
      const { bytes } = await Xlsx.gerarExcel(MODELO.bytes, BASE, CALC.linhas, PROD);
      const abas = [Xlsx.ABA_PROG].concat(incluirDetalhe ? [Xlsx.ABA_CTRL] : []);
      const pdf = await PDFPlanilha.gerarPDF(bytes, abas);
      pronto();
      baixar(pdf, `Programacao_Entregas_${hojeISO()}.pdf`);
      toast('PDF gerado.', 3000);
    } catch (e) { pronto(); console.error(e); toast('Erro ao gerar o PDF: ' + (e.message || e), 6000); }
  }

  /* ============================================================
     HISTÓRICO
     ============================================================ */
  function filtrarHist() {
    return PROD.filter((p) => (!H.mat || p.material === H.mat) && (!H.de || p.data >= H.de) && (!H.ate || p.data <= H.ate));
  }
  function telaHistorico() {
    const lista = filtrarHist();
    const total = lista.reduce((a, p) => a + p.quantidade, 0);
    const porMat = new Map(); lista.forEach((p) => porMat.set(p.material, (porMat.get(p.material) || 0) + p.quantidade));
    const filtrado = H.mat || H.de || H.ate;
    const desc = lista.slice().sort((a, b) => ordProd(b, a));
    return `${topo('Histórico de produção')}
      <div class="cartao">
        <label class="campo" style="margin-bottom:10px"><span>Material</span><select class="entrada pequena" data-h="mat">${opcoesMaterial(H.mat, true)}</select></label>
        <div class="duas"><label class="campo" style="margin:0"><span>De</span><input class="entrada pequena" type="date" data-h="de" value="${esc(H.de)}"></label>
        <label class="campo" style="margin:0"><span>Até</span><input class="entrada pequena" type="date" data-h="ate" value="${esc(H.ate)}"></label></div>
        ${filtrado ? '<button class="link" data-a="limpar-filtro" style="padding:8px">Limpar filtros</button>' : ''}
      </div>
      ${PROD.length ? `
      <div class="cartao"><h3>Total produzido${filtrado ? ' (no filtro)' : ''}</h3>
        <div class="destaque" style="padding-top:0"><b style="font-size:2.3rem">${fmt(total)}</b><small>${lista.length} lançamento(s)</small></div>
        ${Array.from(porMat.entries()).sort((a, b) => b[1] - a[1]).map(([m, q]) => `<div class="linha" style="cursor:default"><span class="n">${esc(m)}</span><span class="q">${fmt(q)}</span></div>`).join('')}
      </div>
      <div class="cartao"><h3>Lançamentos</h3>
      ${lista.length ? `<table class="tab"><thead><tr><th>Data</th><th>Material</th><th>Qtd.</th><th></th></tr></thead><tbody>
        ${desc.slice(0, H.limite).map((p) => `<tr><td>${fmtData(p.data)}</td><td class="mat">${esc(p.material)}${BASE.materiais.includes(p.material) ? '' : ' <span class="nota">(fora da programação)</span>'}</td><td>${fmt(p.quantidade)}</td><td class="acoes">
          <button class="icone-btn" data-a="edit-lanc" data-id="${esc(p.id)}" aria-label="Corrigir">${I.edit}</button>
          <button class="icone-btn perigo" data-a="del-lanc" data-id="${esc(p.id)}" aria-label="Excluir">${I.lixo}</button></td></tr>`).join('')}
        </tbody></table>${lista.length > H.limite ? '<button class="btn pequeno" data-a="mais" style="margin-top:10px">MOSTRAR MAIS</button>' : ''}`
        : '<div class="vazio">Nenhum lançamento neste filtro.</div>'}
      </div>` : '<div class="vazio">Nada registrado ainda.<br>Toque em LANÇAR PRODUÇÃO na tela inicial.</div>'}`;
  }

  async function editarLanc(id) {
    const p = PROD.find((x) => x.id === id); if (!p) return;
    const mats = BASE.materiais.includes(p.material) ? BASE.materiais : [p.material].concat(BASE.materiais);
    const r = await modal(`<h3>Corrigir lançamento</h3>
      <label class="campo"><span>Data da produção</span><input class="entrada" id="m-data" type="date" value="${esc(p.data)}"></label>
      <label class="campo"><span>Material</span><select class="entrada" id="m-mat">${mats.map((m) => `<option value="${esc(m)}" ${m === p.material ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="campo"><span>Quantidade</span><input class="entrada grande" id="m-qtd" data-qtd inputmode="numeric" value="${fmt(p.quantidade)}"></label>`,
      [{ t: 'SALVAR CORREÇÃO', c: 'azul', validar: (m) => (!dataValida($('#m-data', m).value) ? 'Informe a data.' : !lerQtd($('#m-qtd', m).value) ? 'Informe uma quantidade maior que zero.' : ''),
        coletar: (m) => ({ data: $('#m-data', m).value, material: $('#m-mat', m).value, quantidade: lerQtd($('#m-qtd', m).value) }) }, { t: 'CANCELAR', c: 'fantasma' }]);
    if (r.i === 0) {
      await DB.atualizarProducao(id, r.val); await recarregarProducao();
      toast('Lançamento corrigido. Programação recalculada.'); render();
    }
  }
  async function excluirLanc(id) {
    const p = PROD.find((x) => x.id === id); if (!p) return;
    if (await confirmar('Excluir este lançamento?', `<b style="color:#fff">${fmt(p.quantidade)}</b> de ${esc(p.material)} em ${fmtData(p.data)} será removido e a programação será recalculada. Os outros lançamentos não são alterados.`, 'EXCLUIR LANÇAMENTO', true)) {
      await DB.excluirProducao(id); await recarregarProducao();
      toast('Lançamento excluído. Programação recalculada.'); render();
    }
  }

  /* ============================================================
     BACKUP E DADOS
     ============================================================ */
  async function telaBackup() {
    const [ultimo, alter, legado] = await Promise.all([DB.meta('cp_ultimoBackup', null), DB.meta('cp_alteracoes', 0), DB.contarLegado()]);
    let persist = null; try { persist = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
    const unid = PROD.reduce((a, p) => a + p.quantidade, 0);
    return `${topo('Backup e dados')}
      <div class="aviso"><b>Atenção:</b> seus dados ficam somente neste aparelho, dentro do navegador. <b>Limpar os dados do navegador (ou do app), desinstalar o aplicativo ou perder o aparelho apaga tudo.</b> Faça backups com frequência e guarde o arquivo fora do aparelho (Google Drive, e-mail, computador).</div>
      <div class="cartao"><h3>Situação atual</h3>
        <div class="tres" style="margin-top:0"><div><small>Lançamentos</small><b>${fmt(PROD.length)}</b></div><div><small>Unidades produzidas</small><b>${fmt(unid)}</b></div></div>
        <p class="nota" style="margin-top:12px">${ultimo ? `Último backup: <b style="color:#fff">${fmtDataHora(ultimo)}</b>${alter ? ` · ${alter} alteração(ões) desde então` : ' · sem alterações desde então'}` : 'Nenhum backup feito ainda.'}</p>
        ${persist === true ? '<p class="nota">Armazenamento protegido contra limpeza automática: sim.</p>' : persist === false ? '<p class="nota">Armazenamento protegido contra limpeza automática: não garantido. Instale o app na tela inicial e faça backups.</p>' : ''}
      </div>
      <div class="pilha">
        <button class="btn azul" data-a="exportar">EXPORTAR BACKUP COMPLETO</button>
        ${navigator.canShare ? '<button class="btn" data-a="compartilhar">ENVIAR BACKUP (WhatsApp, Drive…)</button>' : ''}
        <button class="btn" data-a="importar">IMPORTAR / RESTAURAR BACKUP</button>
      </div>
      <input type="file" id="in-backup" accept=".json,application/json" hidden>
      <p class="nota" style="margin-top:14px">O backup é um arquivo .json com todos os lançamentos. Ao restaurar, o arquivo é verificado antes e nada é alterado se ele estiver inválido. Você escolhe entre <b>mesclar</b> (acrescenta o que falta, sem duplicar) e <b>substituir</b>.</p>

      <div class="cartao" style="margin-top:18px"><h3>Planilha modelo (programação original)</h3>
        <p class="nota">Em uso: <b style="color:#fff">${esc(MODELO.nome)}</b>${MODELO.personalizado ? ' (personalizada)' : ' (oficial, incluída no aplicativo)'}<br>${fmt(BASE.itens.length)} entregas · ${BASE.modelos.length} modelos · ${BASE.cds.length} CDs · ${BASE.materiais.length} materiais · ${fmt(BASE.totalOriginal)} peças programadas</p>
        <div class="pilha" style="margin-top:12px">
          <button class="btn pequeno" data-a="baixar-modelo">BAIXAR A PLANILHA MODELO ORIGINAL (sem alterações)</button>
          <button class="btn pequeno" data-a="trocar-modelo">USAR OUTRA PLANILHA MODELO (nova programação)</button>
          ${MODELO.personalizado ? '<button class="btn pequeno fantasma" data-a="voltar-modelo">VOLTAR PARA A PLANILHA OFICIAL DO APLICATIVO</button>' : ''}
        </div>
        <input type="file" id="in-modelo" accept=".xlsx" hidden>
        <p class="nota" style="margin-top:10px">Ao usar outra planilha, ela precisa ter o mesmo layout (abas “Programacao original”, “Lancamentos” e “Controle automatico”). Seus lançamentos de produção são mantidos.</p>
      </div>
      ${legado ? `<p class="nota">Dados do aplicativo antigo (${fmt(legado)} produto(s) com fotos): continuam guardados neste aparelho, sem alteração.</p>` : ''}
      ${promptInstalar ? '<button class="link" data-a="instalar">Instalar o aplicativo neste aparelho</button>' : ''}`;
  }

  async function marcarBackupFeito() { await DB.setMeta('cp_ultimoBackup', new Date().toISOString()); await DB.setMeta('cp_alteracoes', 0); }

  async function exportarBackup(compartilhar) {
    carregando('Gerando o backup…');
    try {
      const { blob, nome, resumo } = await Backup.exportar(VERSAO_APP);
      pronto();
      if (compartilhar) {
        const f = new File([blob], nome, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
          try { await navigator.share({ files: [f], title: 'Backup Controle de Produção' }); await marcarBackupFeito(); toast('Backup enviado.'); render(); return resumo; }
          catch (e) { if (e && e.name === 'AbortError') return; toast('Não foi possível compartilhar. Baixando o arquivo…'); }
        }
      }
      baixar(blob, nome); await marcarBackupFeito();
      toast(`Backup salvo: ${nome}`, 4500); render();
      return resumo;
    } catch (e) { pronto(); console.error(e); toast('Erro ao gerar backup: ' + (e.message || e), 5000); }
  }

  async function importarBackup(file) {
    carregando('Verificando o arquivo…');
    let v;
    try { v = await Backup.validar(await file.text(), BASE.materiais); } catch (e) { v = { ok: false, erros: ['Não foi possível ler o arquivo.'] }; }
    pronto();
    if (!v.ok) {
      await modal(`<h3>Arquivo recusado</h3><p>Nada foi alterado nos seus dados.</p><div class="aviso erro">${v.erros.map(esc).join('<br>')}</div>`, [{ t: 'OK', c: 'azul' }]);
      return;
    }
    const r = v.resumo;
    const atualUn = PROD.reduce((a, p) => a + p.quantidade, 0);
    const escolha = await modal(`<h3>Backup válido</h3>
      <div class="aviso ok">${fmt(r.lancamentos)} lançamento(s) · ${fmt(r.unidades)} unidades${r.exportadoEm ? `<br>Gerado em ${fmtDataHora(r.exportadoEm)}` : ''}${r.temModelo ? '<br>Inclui uma planilha modelo personalizada.' : ''}</div>
      ${v.desconhecidos.length ? `<div class="aviso">Materiais do backup que não existem na planilha modelo atual: ${v.desconhecidos.map(esc).join(', ')}. Eles ficam guardados, mas não abatem a programação.</div>` : ''}
      <p>Neste aparelho agora: ${fmt(PROD.length)} lançamento(s), ${fmt(atualUn)} unidades.</p>
      <p><b style="color:#fff">Mesclar</b> mantém tudo o que existe e só acrescenta o que falta (nada é duplicado). <b style="color:#fff">Substituir</b> troca todos os lançamentos atuais pelos do backup.</p>`,
      [{ t: 'MESCLAR COM OS DADOS ATUAIS', c: 'azul' }, { t: 'SUBSTITUIR TUDO PELO BACKUP', c: 'perigo' }, { t: 'CANCELAR', c: 'fantasma' }]);
    if (escolha.i !== 0 && escolha.i !== 1) return;
    const substituir = escolha.i === 1;
    if (substituir) {
      const c = await modal(`<h3>Substituir todos os dados?</h3><p>Os ${fmt(PROD.length)} lançamento(s) deste aparelho serão <b style="color:#fff">trocados</b> pelo conteúdo do backup. Isso não pode ser desfeito.</p>`,
        [{ t: 'BAIXAR BACKUP ATUAL E SUBSTITUIR', c: 'azul' }, { t: 'SUBSTITUIR SEM BACKUP', c: 'perigo' }, { t: 'CANCELAR', c: 'fantasma' }]);
      if (c.i !== 0 && c.i !== 1) return;
      if (c.i === 0) { const ok = await exportarBackup(false); if (!ok && PROD.length) { toast('Substituição cancelada: o backup atual não foi gerado.'); return; } }
    }
    carregando('Restaurando…');
    try {
      const dados = Backup.preparar(v.bruto);
      if (dados.modelo) await Xlsx.lerBase(dados.modelo.bytes);      // confere antes de gravar
      const out = substituir ? await DB.substituirTudo(dados) : await DB.mesclar(dados);
      await carregarTudo();
      pronto();
      await modal(`<h3>Restauração concluída</h3><div class="aviso ok">${substituir ? `${fmt(out.lancamentos)} lançamento(s) restaurados.` : `${fmt(out.novos)} lançamento(s) novo(s) adicionados.<br>${fmt(out.ignorados)} já existiam e foram ignorados (sem duplicar).`}</div>`, [{ t: 'OK', c: 'azul' }]);
      render();
    } catch (e) {
      pronto(); console.error(e);
      await modal(`<h3>Falha ao restaurar</h3><p>Seus dados anteriores foram mantidos.</p><div class="aviso erro">${esc(e.message || e)}</div>`, [{ t: 'OK', c: 'azul' }]);
    }
  }

  async function trocarModelo(file) {
    carregando('Verificando a planilha…');
    let bytes, base;
    try { bytes = await file.arrayBuffer(); base = await Xlsx.lerBase(bytes); }
    catch (e) { pronto(); await modal(`<h3>Planilha recusada</h3><p>Nada foi alterado.</p><div class="aviso erro">${esc(e.message || e)}</div>`, [{ t: 'OK', c: 'azul' }]); return; }
    pronto();
    const faltam = Array.from(new Set(PROD.map((p) => p.material))).filter((m) => !base.materiais.includes(m));
    const r = await modal(`<h3>Usar esta planilha como modelo?</h3>
      <div class="aviso ok">${esc(file.name)}<br>${fmt(base.itens.length)} entregas · ${base.modelos.length} modelos · ${base.cds.length} CDs · ${base.materiais.length} materiais · ${fmt(base.totalOriginal)} peças</div>
      ${faltam.length ? `<div class="aviso">Atenção: estes materiais já lançados não existem na nova planilha e não abaterão nada: ${faltam.map(esc).join(', ')}.</div>` : ''}
      <p>Seus lançamentos de produção são mantidos e passam a abater a nova programação. O modelo anterior deixa de ser usado (você pode voltar a ele depois).</p>`,
      [{ t: 'USAR ESTA PLANILHA', c: 'azul' }, { t: 'CANCELAR', c: 'fantasma' }]);
    if (r.i !== 0) return;
    await DB.salvarModelo({ nome: file.name, bytes, importadoEm: new Date().toISOString() });
    await carregarTudo(); toast('Nova planilha modelo ativada.'); render();
  }

  /* ============================================================
     AÇÕES (cliques)
     ============================================================ */
  const ACOES = {
    registrar: (el) => registrar(el),
    'aba-prog'(el) { P.aba = el.dataset.v; render(); },
    conferir(el) { conferir(el.dataset.id); },
    'baixar-excel': baixarExcel,
    'gerar-pdf': gerarPDF,
    'edit-lanc'(el) { return editarLanc(el.dataset.id); },
    'del-lanc'(el) { return excluirLanc(el.dataset.id); },
    mais() { H.limite += 100; render(); },
    'limpar-filtro'() { H = { mat: '', de: '', ate: '', limite: 100 }; render(); },
    exportar() { return exportarBackup(false); },
    compartilhar() { return exportarBackup(true); },
    importar() { $('#in-backup').click(); },
    'trocar-modelo'() { $('#in-modelo').click(); },
    'baixar-modelo'() { baixar(new Blob([MODELO.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), MODELO.nome); },
    async 'voltar-modelo'() {
      if (await confirmar('Voltar para a planilha oficial?', 'A planilha personalizada deixa de ser usada. Seus lançamentos são mantidos.', 'VOLTAR PARA A OFICIAL')) {
        await DB.removerModelo(); await carregarTudo(); toast('Planilha oficial do aplicativo ativada.'); render();
      }
    },
    async instalar() {
      if (!promptInstalar) return; promptInstalar.prompt();
      try { await promptInstalar.userChoice; } catch (_) {}
      promptInstalar = null; render();
    }
  };

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]');
    if (a && ACOES[a.dataset.a]) { e.preventDefault(); ACOES[a.dataset.a](a, e); return; }
    const g = e.target.closest('[data-ir]');
    if (g) { e.preventDefault(); ir(g.dataset.ir); }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches && t.matches('[data-qtd]')) {
      const n = lerQtd(t.value); t.value = n ? fmt(n) : '';
      if (t.id === 'f-qtd') atualizarPrevia();
    } else if (t.id === 'f-data') { L.data = t.value; atualizarPrevia(); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target, f = t.files && t.files[0];
    if (t.id === 'f-mat') { L.material = t.value; atualizarPrevia(); }
    else if (t.id === 'in-backup') { if (f) importarBackup(f); t.value = ''; }
    else if (t.id === 'in-modelo') { if (f) trocarModelo(f); t.value = ''; }
    else if (t.dataset && t.dataset.f) {
      if (t.dataset.f === 'so') P.so = t.checked;
      else if (t.dataset.f === 'detalhe') { incluirDetalhe = t.checked; return; }
      else P[t.dataset.f] = t.value;
      render();
    } else if (t.dataset && t.dataset.h) { H[t.dataset.h] = t.value; H.limite = 100; render(); }
  });

  async function pedirPersistencia() { try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {} }

  /* ---------- PWA ---------- */
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; if (!location.hash || location.hash === '#/') render(); });
  window.addEventListener('appinstalled', () => { promptInstalar = null; toast('Aplicativo instalado!'); });

  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('service-worker.js').then((reg) => {
      const avisar = (w) => { const b = $('#banner-atualizacao'); b.hidden = false; $('#btn-atualizar').onclick = () => w.postMessage('PULAR_ESPERA'); };
      if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing; if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) avisar(w); });
      });
      reg.update().catch(() => {});
    }).catch((e) => console.warn('SW', e));
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou || !window.__tinhaControlador) return; recarregou = true; location.reload(); });
    window.__tinhaControlador = !!navigator.serviceWorker.controller;
  }

  window.addEventListener('hashchange', render);

  /* gancho para os testes automáticos */
  window.__CP = { estado: () => ({ BASE, PROD, CALC, MODELO }), recarregar: carregarTudo };

  (async function iniciar() {
    registrarSW();
    try { await DB.abrir(); } catch (e) { app.innerHTML = `<div class="aviso erro"><b>Não foi possível abrir o armazenamento local.</b><br>${esc(e.message || e)}<br>Verifique se o navegador não está em modo privativo.</div>`; return; }
    try { await carregarTudo(); } catch (e) { console.error(e); app.innerHTML = `<div class="aviso erro"><b>Não foi possível carregar a programação.</b><br>${esc(e.message || e)}</div>`; return; }
    await render();
  })();
})();
