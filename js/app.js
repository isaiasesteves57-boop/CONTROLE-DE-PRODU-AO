/* ============================================================
   MEMÓRIA DE PRODUÇÃO — app.js  (interface e fluxos)
   ============================================================ */
(function () {
  'use strict';
  const VERSAO_APP = '1.0.0';
  const $ = (s, r) => (r || document).querySelector(s);
  const app = $('#app');

  /* ---------- utilitários ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const p2 = (n) => String(n).padStart(2, '0');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const fmtData = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const fmtDataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const nomeProd = (p) => (p.nome && p.nome.trim()) ? p.nome.trim() : `Produto sem nome #${p.num}`;
  const lerQtd = (s) => { const d = String(s || '').replace(/\D/g, '').slice(0, 9); return d ? parseInt(d, 10) : 0; };
  const ordLanc = (a, b) => (a.data === b.data ? (a.registradoEm || '').localeCompare(b.registradoEm || '') : a.data.localeCompare(b.data));

  /* ícones */
  const I = {
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13.5" r="3.8"/></svg>',
    busca: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
    hist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
    volta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    lixo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>'
  };

  /* ---------- URLs de imagem (liberadas a cada tela) ---------- */
  let urls = [];
  const urlDe = (blob) => { if (!blob) return ''; const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const limparUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };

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

  /* ---------- sessão do fluxo atual ---------- */
  let S = {};            // {modo, fotoBlob, thumbBlob, feat, candidatos, idx}
  let H = { aba: 'produtos', ano: 'todos', busca: '' };
  let abaProd = 'lanc';
  let sessaoResultado = null;

  /* ---------- câmera ---------- */
  let stream = null;
  function pararCamera() { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } }

  /* ---------- roteador ---------- */
  const ir = (h) => { if (location.hash === h) render(); else location.hash = h; };
  let token = 0;
  async function render() {
    const meu = ++token;
    pararCamera(); limparUrls();
    const rota = (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
    window.scrollTo(0, 0);
    try {
      const r = rota[0] || 'inicio';
      let html;
      if (r === 'inicio') html = await telaInicio();
      else if (r === 'foto') html = telaCamera(rota[1] === 'consultar' ? 'consultar' : 'registrar');
      else if (r === 'resultado') html = telaResultado();
      else if (r === 'novo') html = telaNovo();
      else if (r === 'quantidade') html = await telaQuantidade(rota[1]);
      else if (r === 'salvo') html = telaSalvo();
      else if (r === 'produto') html = await telaProduto(rota[1]);
      else if (r === 'lista') html = await telaLista(rota[1]);
      else if (r === 'historico') html = await telaHistorico();
      else if (r === 'backup') html = await telaBackup();
      else html = await telaInicio();
      if (meu !== token) return;
      app.innerHTML = html;
      if (r === 'foto') iniciarCamera();
      if (r === 'quantidade' || r === 'novo') atualizarPrevia();
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="aviso erro"><b>Ocorreu um erro.</b><br>${esc(e.message || e)}</div><button class="btn" data-ir="#/">VOLTAR AO INÍCIO</button>`;
    }
  }

  const topo = (titulo, volta) => `<div class="topo"><button class="voltar" data-ir="${volta || '#/'}" aria-label="Voltar">${I.volta}</button><h2>${esc(titulo)}</h2></div>`;

  /* ---------- cálculos ---------- */
  function totais(lancs) {
    const m = new Map();
    for (const l of lancs) {
      const t = m.get(l.produtoId) || { total: 0, vezes: 0, ultima: '' };
      t.total += l.quantidade; t.vezes++; if (l.data > t.ultima) t.ultima = l.data; m.set(l.produtoId, t);
    }
    return m;
  }

  /* ============================================================
     TELA INICIAL
     ============================================================ */
  let promptInstalar = null;
  async function telaInicio() {
    const [res, ultimo, alter] = await Promise.all([DB.resumo(), DB.meta('ultimoBackup', null), DB.meta('alteracoes', 0)]);
    const dias = ultimo ? Math.floor((Date.now() - new Date(ultimo)) / 864e5) : null;
    const precisa = res.produtos > 0 && ((!ultimo) || (alter > 0 && dias >= 7));
    return `
      <div class="marca">
        <img class="logo" src="icons/icon-192.png" alt="">
        <h1>MEMÓRIA DE PRODUÇÃO</h1>
        <p>Fotografe, informe a quantidade e pronto.</p>
      </div>
      <div class="indicadores">
        <div class="ind"><small>Produtos cadastrados</small><b>${fmt(res.produtos)}</b></div>
        <div class="ind"><small>Total de unidades</small><b>${fmt(res.unidades)}</b></div>
      </div>
      ${precisa ? `<button class="aviso" style="width:100%;text-align:left;cursor:pointer" data-ir="#/backup"><b>⚠ Faça um backup.</b> ${ultimo ? `Último backup há ${dias} dia(s), com alterações depois dele.` : 'Você ainda não fez nenhum backup dos seus dados.'}</button>` : ''}
      <div class="pilha">
        <button class="btn principal" data-ir="#/foto/registrar">${I.cam}FOTOGRAFAR PRODUTO</button>
        <button class="btn" data-ir="#/foto/consultar">${I.busca}CONSULTAR PRODUÇÃO</button>
        <button class="btn" data-ir="#/historico">${I.hist}HISTÓRICO DE PRODUÇÃO</button>
        <button class="btn" data-ir="#/backup">${I.backup}BACKUP DOS DADOS</button>
      </div>
      ${promptInstalar ? `<button class="link" data-a="instalar">Instalar o aplicativo neste aparelho</button>` : ''}
      <p class="rodape">Seus dados ficam somente neste aparelho · funciona offline · v${VERSAO_APP}</p>`;
  }

  /* ============================================================
     CÂMERA
     ============================================================ */
  function telaCamera(modo) {
    S = { modo };
    const tit = modo === 'consultar' ? 'Consultar produção' : 'Fotografar produto';
    return `${topo(tit)}
      <p class="nota" style="margin-bottom:10px">${modo === 'consultar' ? 'Fotografe o material para ver o que já foi produzido. Nada será somado.' : 'Fotografe o produto. Prefira boa luz, o item inteiro e um fundo liso.'}</p>
      <div class="camera"><video id="video" playsinline muted autoplay></video><div class="guia"></div><div class="msg" id="cam-msg">Abrindo a câmera…</div></div>
      <button class="disparo" id="btn-disparo" data-a="capturar" aria-label="Tirar foto" disabled></button>
      <div class="pilha h">
        <button class="btn pequeno" data-a="sistema">${I.cam}Câmera do celular</button>
        <button class="btn pequeno" data-a="galeria">${I.img}Galeria</button>
      </div>
      <button class="link" data-ir="#/lista/${modo}">Escolher um produto da lista (sem foto)</button>
      <input type="file" id="in-sistema" accept="image/*" capture="environment" hidden>
      <input type="file" id="in-galeria" accept="image/*" hidden>`;
  }

  async function iniciarCamera() {
    const video = $('#video'), msg = $('#cam-msg'), btn = $('#btn-disparo');
    if (!video) return;
    const meu = token;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sem API');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      if (meu !== token) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; video.srcObject = s; await video.play().catch(() => {});
      msg.hidden = true; btn.disabled = false;
    } catch (e) {
      if (meu !== token) return;
      msg.innerHTML = 'Não foi possível abrir a câmera aqui.<br>Use o botão <b>Câmera do celular</b> abaixo.';
    }
  }

  async function capturarDoVideo() {
    const v = $('#video'); if (!v || !v.videoWidth) { toast('A câmera ainda não está pronta.'); return; }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    await processarFoto(blob);
  }

  /* ---------- analisa a foto e procura correspondências ---------- */
  async function processarFoto(blob) {
    const modo = S.modo || 'registrar';
    carregando('Analisando a fotografia…');
    try {
      const bmp = await Visao.decodificar(blob);
      const fotoBlob = await Visao.redimensionar(bmp, 1280, 0.85);
      const thumbBlob = await Visao.redimensionar(bmp, 360, 0.8);
      const feat = await Visao.analisar(bmp);
      if (bmp.close) bmp.close();
      const prods = await DB.todosProdutos();
      const r = Visao.ranquear(feat, prods, 3);
      S = { modo, fotoBlob, thumbBlob, feat, candidatos: r.candidatos, idx: 0 };
      pronto();
      if (!r.candidatos.length && modo === 'registrar') { ir('#/novo'); toast(prods.length ? 'Nenhum produto parecido encontrado.' : 'Primeiro produto! Vamos cadastrar.'); return; }
      ir('#/resultado');
    } catch (e) {
      pronto(); console.error(e);
      toast('Não foi possível ler essa imagem. Tente outra foto.', 4000);
    }
  }

  /* ============================================================
     RESULTADO DA COMPARAÇÃO (confirmação manual)
     ============================================================ */
  function telaResultado() {
    if (!S.fotoBlob) return redirecionar('#/');
    const total = S.candidatos.length;
    if (!total) { // só chega aqui em "consultar"
      return `${topo('Consultar produção', '#/foto/consultar')}
        <div class="cartao"><img class="foto" data-zoom src="${urlDe(S.fotoBlob)}" alt="Foto atual"></div>
        <div class="aviso">Nenhum produto cadastrado parece com esta foto. Tente outra foto, procure na lista ou cadastre como produto novo.</div>
        <div class="pilha">
          <button class="btn azul" data-ir="#/foto/consultar">${I.cam}FOTOGRAFAR DE NOVO</button>
          <button class="btn" data-ir="#/lista/consultar">ESCOLHER DA LISTA</button>
          <button class="btn fantasma" data-ir="#/novo">CADASTRAR COMO PRODUTO NOVO</button>
        </div>`;
    }
    const c = S.candidatos[S.idx];
    return `${topo(S.modo === 'consultar' ? 'Consultar produção' : 'Fotografar produto', '#/foto/' + S.modo)}
      <div class="cartao">
        <h3 style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">Possibilidade ${S.idx + 1} de ${total}<span class="chip ${c.nivel}">Semelhança ${Math.round(c.score * 100)}% (${c.nivel === 'alta' ? 'alta' : c.nivel === 'media' ? 'média' : 'baixa'})</span></h3>
        <div class="fotos2">
          <figure><figcaption>Foto atual</figcaption><img class="foto quadrada" data-zoom src="${urlDe(S.fotoBlob)}" alt="Foto atual"></figure>
          <figure><figcaption>Foto cadastrada</figcaption><img class="foto quadrada" data-zoom data-foto-prod="${esc(c.produto.id)}" src="${urlDe(c.produto.thumb)}" alt="Foto cadastrada"></figure>
        </div>
        <div class="destaque" data-resumo="${esc(c.produto.id)}"><small>${esc(nomeProd(c.produto))}</small><b>…</b><small>unidades já produzidas</small></div>
      </div>
      <h2 style="text-align:center;font-size:1.2rem;margin:4px 0 14px">Encontramos este produto.<br>É o mesmo material?</h2>
      <div class="pilha">
        <button class="btn sim" data-a="sim">SIM, É ESTE PRODUTO</button>
        <button class="btn" data-a="nao">NÃO, É OUTRO PRODUTO</button>
      </div>
      <p class="nota" style="margin-top:14px;text-align:center">A semelhança é visual (cores e formas). O aplicativo não sabe o que o objeto é e pode errar entre itens parecidos, por isso <b>você sempre confirma</b>.</p>
      <button class="link" data-ir="#/lista/${S.modo}">Escolher outro produto da lista</button>
      <button class="link" data-ir="#/novo">Cadastrar como produto novo</button>`;
  }
  const redirecionar = (h) => { setTimeout(() => ir(h), 0); return ''; };

  async function preencherResumoCandidato() {
    const el = $('[data-resumo]'); if (!el) return;
    const id = el.dataset.resumo;
    const l = await DB.lancamentosDoProduto(id);
    const tot = l.reduce((a, x) => a + x.quantidade, 0);
    const p = await DB.produto(id);
    if (!$('[data-resumo]') || $('[data-resumo]').dataset.resumo !== id) return;
    el.innerHTML = `<small>${esc(nomeProd(p))}</small><b>${fmt(tot)}</b><small>unidades já produzidas · ${l.length} produção(ões)</small>`;
    const img = $('[data-foto-prod]');
    if (img && img.dataset.fotoProd === id) { const fb = await DB.foto(id); if (fb && $('[data-foto-prod]')) img.src = urlDe(fb); }
  }

  /* ============================================================
     PRODUTO NOVO
     ============================================================ */
  function telaNovo() {
    if (!S.fotoBlob) return redirecionar('#/');
    return `${topo('Novo produto', S.candidatos && S.candidatos.length ? '#/resultado' : '#/foto/registrar')}
      <div class="cartao"><img class="foto" data-zoom src="${urlDe(S.fotoBlob)}" alt="Foto do produto"></div>
      <label class="campo"><span>Nome do produto (opcional)</span><input class="entrada" id="f-nome" type="text" maxlength="80" placeholder="Ex.: Capa Caderno Azul" autocomplete="off"></label>
      <label class="campo"><span>Quantidade produzida</span><input class="entrada grande" id="f-qtd" data-qtd type="text" inputmode="numeric" placeholder="0" autocomplete="off"></label>
      <div class="previa" id="previa"></div>
      <label class="campo"><span>Data da produção</span><input class="entrada" id="f-data" type="date" value="${hojeISO()}"></label>
      <button class="btn azul" data-a="salvar-novo">SALVAR PRODUTO</button>`;
  }

  /* ============================================================
     NOVA QUANTIDADE (produto existente)
     ============================================================ */
  let totalAtualEdicao = 0;
  async function telaQuantidade(id) {
    const p = await DB.produto(id); if (!p) return redirecionar('#/');
    const l = await DB.lancamentosDoProduto(id);
    totalAtualEdicao = l.reduce((a, x) => a + x.quantidade, 0);
    S.produtoId = id;
    const veioDaFoto = S.fotoBlob && S.confirmado === id;
    return `${topo('Registrar produção', '#/produto/' + id)}
      <div class="cartao" style="display:flex;gap:14px;align-items:center">
        <img class="thumb" style="width:84px;height:84px" src="${urlDe(p.thumb)}" alt="">
        <div style="min-width:0"><b style="display:block;font-size:1.1rem">${esc(nomeProd(p))}</b><span class="nota">Já produzido: <b style="color:#fff">${fmt(totalAtualEdicao)}</b> unidades em ${l.length} produção(ões)</span></div>
      </div>
      <label class="campo"><span>Nova quantidade produzida</span><input class="entrada grande" id="f-qtd" data-qtd type="text" inputmode="numeric" placeholder="0" autocomplete="off"></label>
      <div class="previa" id="previa"></div>
      <label class="campo"><span>Data da produção</span><input class="entrada" id="f-data" type="date" value="${hojeISO()}"></label>
      <button class="btn azul" data-a="salvar-qtd" data-id="${esc(id)}" data-foto="${veioDaFoto ? 1 : 0}">REGISTRAR PRODUÇÃO</button>`;
  }

  function atualizarPrevia() {
    const q = $('#f-qtd'), pv = $('#previa'); if (!q || !pv) return;
    const n = lerQtd(q.value);
    q.value = n ? fmt(n) : '';
    pv.textContent = n ? (S.produtoId && location.hash.startsWith('#/quantidade') ? `Novo total: ${fmt(totalAtualEdicao + n)} unidades` : `${fmt(n)} unidades`) : '';
  }

  /* ============================================================
     SALVO
     ============================================================ */
  function telaSalvo() {
    const r = sessaoResultado; if (!r) return redirecionar('#/');
    return `<div class="sucesso"><div class="ok">${I.ok}</div><h2>${r.novo ? 'Produto cadastrado!' : 'Produção registrada!'}</h2></div>
      <div class="cartao"><div class="destaque"><small>${esc(r.nome)}</small><b>${fmt(r.total)}</b><small>unidades no total</small></div>
        <div class="tres"><div><small>Registrado agora</small><b>+${fmt(r.quantidade)}</b></div><div><small>Produções</small><b>${r.vezes}</b></div></div></div>
      <div class="pilha">
        <button class="btn azul" data-ir="#/">VOLTAR AO INÍCIO</button>
        <button class="btn" data-ir="#/produto/${esc(r.id)}">VER HISTÓRICO DO PRODUTO</button>
        <button class="btn fantasma" data-ir="#/foto/registrar">${I.cam}FOTOGRAFAR OUTRO PRODUTO</button>
      </div>`;
  }

  /* ============================================================
     PRODUTO (consulta + histórico)
     ============================================================ */
  async function telaProduto(id) {
    const p = await DB.produto(id); if (!p) return redirecionar('#/');
    const [fotoBlob, lancs] = await Promise.all([DB.foto(id), DB.lancamentosDoProduto(id)]);
    lancs.sort(ordLanc);
    const total = lancs.reduce((a, l) => a + l.quantidade, 0);
    const ultima = lancs.length ? lancs[lancs.length - 1].data : '';
    let corpo = '';
    if (abaProd === 'lanc') {
      let acc = 0;
      corpo = lancs.length ? `<table class="tab"><thead><tr><th>Data</th><th>Qtd.</th><th>Acumulado</th><th></th></tr></thead><tbody>
        ${lancs.map((l) => { acc += l.quantidade; return `<tr><td>${fmtData(l.data)}</td><td>${fmt(l.quantidade)}</td><td>${fmt(acc)}</td><td class="acoes">
          <button class="icone-btn" data-a="edit-lanc" data-id="${esc(l.id)}" aria-label="Corrigir">${I.edit}</button>
          <button class="icone-btn perigo" data-a="del-lanc" data-id="${esc(l.id)}" aria-label="Excluir">${I.lixo}</button></td></tr>`; }).join('')}
        <tr class="total"><td>Total</td><td></td><td>${fmt(total)}</td><td></td></tr></tbody></table>`
        : '<div class="vazio">Nenhum lançamento. O produto continua cadastrado.</div>';
    } else if (abaProd === 'mes') {
      const g = {}; lancs.forEach((l) => { const k = l.data.slice(0, 7); (g[k] = g[k] || { t: 0, n: 0 }); g[k].t += l.quantidade; g[k].n++; });
      corpo = Object.keys(g).sort().reverse().map((k) => `<div class="linha" style="cursor:default"><span class="n">${MESES[+k.slice(5) - 1]}/${k.slice(0, 4)} <span class="nota">· ${g[k].n}×</span></span><span class="q">${fmt(g[k].t)}</span></div>`).join('') || '<div class="vazio">Sem dados.</div>';
    } else {
      const g = {}; lancs.forEach((l) => { const k = l.data.slice(0, 4); (g[k] = g[k] || { t: 0, n: 0 }); g[k].t += l.quantidade; g[k].n++; });
      corpo = Object.keys(g).sort().reverse().map((k) => `<div class="linha" style="cursor:default"><span class="n">${k} <span class="nota">· ${g[k].n}×</span></span><span class="q">${fmt(g[k].t)}</span></div>`).join('') || '<div class="vazio">Sem dados.</div>';
    }
    return `${topo('Produto', '#/historico')}
      <div class="cartao"><img class="foto" data-zoom src="${urlDe(fotoBlob || p.thumb)}" alt="Foto do produto">
        <div style="display:flex;align-items:center;gap:10px;margin-top:12px"><h2 style="flex:1;font-size:1.3rem;word-break:break-word">${esc(nomeProd(p))}</h2><button class="icone-btn" data-a="renomear" data-id="${esc(id)}" aria-label="Corrigir nome">${I.edit}</button></div>
        <div class="destaque" style="margin-top:8px"><small>Total acumulado</small><b>${fmt(total)}</b><small>unidades</small></div>
        <div class="tres"><div><small>Produzido</small><b>${lancs.length}× </b></div><div><small>Última produção</small><b>${ultima ? fmtData(ultima) : '—'}</b></div></div>
      </div>
      <button class="btn azul" data-ir="#/quantidade/${esc(id)}" style="margin-bottom:14px">REGISTRAR NOVA PRODUÇÃO</button>
      <div class="abas"><button class="aba ${abaProd === 'lanc' ? 'ativa' : ''}" data-a="aba-prod" data-v="lanc">PRODUÇÕES</button><button class="aba ${abaProd === 'mes' ? 'ativa' : ''}" data-a="aba-prod" data-v="mes">POR MÊS</button><button class="aba ${abaProd === 'ano' ? 'ativa' : ''}" data-a="aba-prod" data-v="ano">POR ANO</button></div>
      <div class="cartao">${corpo}</div>
      <p class="nota" style="text-align:center;margin-bottom:10px">Cadastrado em ${fmtDataHora(p.criadoEm)}</p>
      <button class="btn perigo pequeno" data-a="del-prod" data-id="${esc(id)}">${I.lixo}EXCLUIR PRODUTO E HISTÓRICO</button>`;
  }

  /* ============================================================
     LISTA (escolher produto sem foto)
     ============================================================ */
  async function telaLista(modo) {
    modo = modo === 'consultar' ? 'consultar' : 'registrar';
    const prods = await DB.todosProdutos();
    const t = totais(await DB.todosLancamentos());
    prods.sort((a, b) => nomeProd(a).localeCompare(nomeProd(b), 'pt-BR'));
    return `${topo('Escolher produto', '#/foto/' + modo)}
      <input class="entrada" id="busca-lista" type="search" placeholder="Buscar por nome…" style="margin-bottom:12px" autocomplete="off">
      <div id="lista-itens" data-modo="${modo}">${prods.length ? prods.map((p) => itemProduto(p, t.get(p.id), modo === 'consultar' ? '#/produto/' : '#/quantidade/')).join('') : '<div class="vazio">Nenhum produto cadastrado ainda.</div>'}</div>`;
  }
  function itemProduto(p, t, destino) {
    t = t || { total: 0, vezes: 0, ultima: '' };
    return `<button class="item" data-ir="${destino}${esc(p.id)}" data-nome="${esc(nomeProd(p).toLowerCase())}"><img class="thumb" src="${urlDe(p.thumb)}" alt=""><div class="meio"><div class="nome">${esc(nomeProd(p))}</div><div class="sub">${t.vezes} produção(ões)${t.ultima ? ' · última ' + fmtData(t.ultima) : ''}</div></div><div class="dir">${fmt(t.total)}<small>unidades</small></div></button>`;
  }

  /* ============================================================
     HISTÓRICO
     ============================================================ */
  async function telaHistorico() {
    const [prods, lancs] = await Promise.all([DB.todosProdutos(), DB.todosLancamentos()]);
    const mapa = new Map(prods.map((p) => [p.id, p]));
    const thumbs = new Map(); const th = (p) => { if (!thumbs.has(p.id)) thumbs.set(p.id, urlDe(p.thumb)); return thumbs.get(p.id); };
    const t = totais(lancs);
    const abas = [['produtos', 'PRODUTOS'], ['lanc', 'PRODUÇÕES'], ['mes', 'MÊS'], ['ano', 'ANO']];
    let corpo = '';
    const anos = [...new Set(lancs.map((l) => l.data.slice(0, 4)))].sort().reverse();
    if (H.ano !== 'todos' && !anos.includes(H.ano)) H.ano = 'todos';
    const filtrados = H.ano === 'todos' ? lancs : lancs.filter((l) => l.data.startsWith(H.ano));
    const chips = anos.length > 1 || H.ano !== 'todos' ? `<div class="filtros"><button class="${H.ano === 'todos' ? 'ativa' : ''}" data-a="ano" data-v="todos">Todos</button>${anos.map((a) => `<button class="${H.ano === a ? 'ativa' : ''}" data-a="ano" data-v="${a}">${a}</button>`).join('')}</div>` : '';

    if (!prods.length) corpo = '<div class="vazio">Nada registrado ainda.<br>Toque em FOTOGRAFAR PRODUTO na tela inicial.</div>';
    else if (H.aba === 'produtos') {
      const ord = prods.slice().sort((a, b) => ((t.get(b.id) || {}).ultima || '').localeCompare((t.get(a.id) || {}).ultima || ''));
      corpo = `<input class="entrada" id="busca-lista" type="search" placeholder="Buscar produto…" style="margin-bottom:12px" autocomplete="off"><div id="lista-itens">${ord.map((p) => itemProduto(p, t.get(p.id), '#/produto/')).join('')}</div>`;
    } else if (H.aba === 'lanc') {
      const asc = lancs.slice().sort(ordLanc), acc = new Map(), mostrar = [];
      asc.forEach((l) => { acc.set(l.produtoId, (acc.get(l.produtoId) || 0) + l.quantidade); mostrar.push({ l, ac: acc.get(l.produtoId) }); });
      const lista = mostrar.filter((x) => H.ano === 'todos' || x.l.data.startsWith(H.ano)).reverse();
      corpo = chips + lista.slice(0, H.limite || 100).map(({ l, ac }) => { const p = mapa.get(l.produtoId); if (!p) return ''; return `<button class="item" data-ir="#/produto/${esc(p.id)}"><img class="thumb" src="${th(p)}" alt=""><div class="meio"><div class="nome">${esc(nomeProd(p))}</div><div class="sub">${fmtData(l.data)} · acumulado ${fmt(ac)}</div></div><div class="dir">+${fmt(l.quantidade)}<small>unidades</small></div></button>`; }).join('')
        + (lista.length > (H.limite || 100) ? '<button class="btn pequeno" data-a="mais">MOSTRAR MAIS</button>' : '') + (lista.length ? '' : '<div class="vazio">Sem produções neste período.</div>');
    } else {
      const chave = H.aba === 'mes' ? (l) => l.data.slice(0, 7) : (l) => l.data.slice(0, 4);
      const g = {}; filtrados.forEach((l) => { const k = chave(l); const o = (g[k] = g[k] || { t: 0, p: {} }); o.t += l.quantidade; o.p[l.produtoId] = (o.p[l.produtoId] || 0) + l.quantidade; });
      const rot = (k) => (H.aba === 'mes' ? `${MESES[+k.slice(5) - 1]} de ${k.slice(0, 4)}` : k);
      corpo = chips + (Object.keys(g).sort().reverse().map((k) => `<div class="grupo"><header><b>${rot(k)}</b><span>${fmt(g[k].t)}</span></header>
        ${Object.entries(g[k].p).sort((a, b) => b[1] - a[1]).map(([pid, q]) => { const p = mapa.get(pid); return p ? `<div class="linha" data-ir="#/produto/${esc(pid)}"><img class="thumb" src="${th(p)}" alt=""><span class="n">${esc(nomeProd(p))}</span><span class="q">${fmt(q)}</span></div>` : ''; }).join('')}</div>`).join('') || '<div class="vazio">Sem produções neste período.</div>');
    }
    return `${topo('Histórico de produção')}
      <div class="abas">${abas.map(([k, r]) => `<button class="aba ${H.aba === k ? 'ativa' : ''}" data-a="aba-hist" data-v="${k}">${r}</button>`).join('')}</div>${corpo}`;
  }

  /* ============================================================
     BACKUP
     ============================================================ */
  async function telaBackup() {
    const [res, ultimo, alter] = await Promise.all([DB.resumo(), DB.meta('ultimoBackup', null), DB.meta('alteracoes', 0)]);
    let persist = null; try { persist = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (_) {}
    return `${topo('Backup dos dados')}
      <div class="aviso"><b>Atenção:</b> seus dados ficam somente neste aparelho, dentro do navegador. <b>Limpar os dados do navegador (ou do app), desinstalar o aplicativo ou perder o celular apaga tudo.</b> Faça backups com frequência e guarde o arquivo fora do celular (Google Drive, e-mail, computador).</div>
      <div class="cartao"><h3>Situação atual</h3>
        <div class="tres" style="margin-top:0"><div><small>Produtos</small><b>${fmt(res.produtos)}</b></div><div><small>Lançamentos</small><b>${fmt(res.lancamentos)}</b></div></div>
        <p class="nota" style="margin-top:12px">${ultimo ? `Último backup: <b style="color:#fff">${fmtDataHora(ultimo)}</b>${alter ? ` · ${alter} alteração(ões) desde então` : ' · sem alterações desde então'}` : 'Nenhum backup feito ainda.'}</p>
        ${persist === true ? '<p class="nota">Armazenamento protegido contra limpeza automática: sim.</p>' : persist === false ? '<p class="nota">Armazenamento protegido contra limpeza automática: não garantido. Instale o app na tela inicial e faça backups.</p>' : ''}
      </div>
      <div class="pilha">
        <button class="btn azul" data-a="exportar">EXPORTAR BACKUP COMPLETO</button>
        ${navigator.canShare ? '<button class="btn" data-a="compartilhar">ENVIAR BACKUP (WhatsApp, Drive…)</button>' : ''}
        <button class="btn" data-a="importar">IMPORTAR / RESTAURAR BACKUP</button>
      </div>
      <input type="file" id="in-backup" accept=".json,application/json" hidden>
      <p class="nota" style="margin-top:14px">O backup é um arquivo .json com todas as fotografias e lançamentos. Ao restaurar, o arquivo é verificado antes e nada é alterado se ele estiver inválido. Você escolhe entre <b>mesclar</b> (acrescenta o que falta, sem duplicar) e <b>substituir</b>.</p>
      ${promptInstalar ? '<button class="link" data-a="instalar">Instalar o aplicativo neste aparelho</button>' : ''}`;
  }

  function baixar(blob, nome) {
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  async function marcarBackupFeito() { await DB.setMeta('ultimoBackup', new Date().toISOString()); await DB.setMeta('alteracoes', 0); }

  async function exportarBackup(compartilhar) {
    carregando('Gerando o backup…');
    try {
      const { blob, nome, resumo } = await Backup.exportar(VERSAO_APP);
      pronto();
      if (compartilhar) {
        const f = new File([blob], nome, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
          try { await navigator.share({ files: [f], title: 'Backup Memória de Produção' }); await marcarBackupFeito(); toast('Backup enviado.'); render(); return; }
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
    try { v = await Backup.validar(await file.text()); } catch (e) { v = { ok: false, erros: ['Não foi possível ler o arquivo.'] }; }
    pronto();
    if (!v.ok) {
      await modal(`<h3>Arquivo recusado</h3><p>Nada foi alterado nos seus dados.</p><div class="aviso erro">${v.erros.map(esc).join('<br>')}</div>`, [{ t: 'OK', c: 'azul' }]);
      return;
    }
    const atual = await DB.resumo();
    const r = v.resumo;
    const escolha = await modal(`<h3>Backup válido</h3>
      <div class="aviso ok">${fmt(r.produtos)} produto(s) · ${fmt(r.lancamentos)} lançamento(s) · ${fmt(r.unidades)} unidades${r.exportadoEm ? `<br>Gerado em ${fmtDataHora(r.exportadoEm)}` : ''}</div>
      <p>Neste aparelho agora: ${fmt(atual.produtos)} produto(s), ${fmt(atual.lancamentos)} lançamento(s), ${fmt(atual.unidades)} unidades.</p>
      <p><b style="color:#fff">Mesclar</b> mantém tudo o que existe e só acrescenta o que falta (itens já existentes não são duplicados). <b style="color:#fff">Substituir</b> troca todos os dados atuais pelos do backup.</p>`,
      [{ t: 'MESCLAR COM OS DADOS ATUAIS', c: 'azul' }, { t: 'SUBSTITUIR TUDO PELO BACKUP', c: 'perigo' }, { t: 'CANCELAR', c: 'fantasma' }]);
    if (escolha.i !== 0 && escolha.i !== 1) return;
    const substituir = escolha.i === 1;
    if (substituir) {
      const c = await modal(`<h3>Substituir todos os dados?</h3><p>Os ${fmt(atual.produtos)} produto(s) e ${fmt(atual.lancamentos)} lançamento(s) deste aparelho serão <b style="color:#fff">trocados</b> pelo conteúdo do backup. Isso não pode ser desfeito.</p>`,
        [{ t: 'BAIXAR BACKUP ATUAL E SUBSTITUIR', c: 'azul' }, { t: 'SUBSTITUIR SEM BACKUP', c: 'perigo' }, { t: 'CANCELAR', c: 'fantasma' }]);
      if (c.i !== 0 && c.i !== 1) return;
      if (c.i === 0) { const ok = await exportarBackup(false); if (!ok && atual.produtos) { toast('Substituição cancelada: o backup atual não foi gerado.'); return; } }
    }
    carregando('Restaurando… 0%');
    try {
      const dados = await Backup.preparar(v.bruto, (i, n) => { $('#carregando-txt').textContent = `Restaurando… ${Math.round(i / n * 100)}%`; });
      const out = substituir ? await DB.substituirTudo(dados) : await DB.mesclar(dados);
      pronto();
      await modal(`<h3>Restauração concluída</h3><div class="aviso ok">${substituir ? `${fmt(out.produtos)} produto(s) e ${fmt(out.lancamentos)} lançamento(s) restaurados.` : `${fmt(out.novosProd)} produto(s) novo(s) e ${fmt(out.novosLanc)} lançamento(s) novo(s) adicionados.<br>${fmt(out.ignProd)} produto(s) e ${fmt(out.ignLanc)} lançamento(s) já existiam e foram ignorados (sem duplicar).`}</div>`, [{ t: 'OK', c: 'azul' }]);
      render();
    } catch (e) {
      pronto(); console.error(e);
      await modal(`<h3>Falha ao restaurar</h3><p>Seus dados anteriores foram mantidos.</p><div class="aviso erro">${esc(e.message || e)}</div>`, [{ t: 'OK', c: 'azul' }]);
    }
  }

  /* ============================================================
     AÇÕES (cliques)
     ============================================================ */
  const ACOES = {
    async capturar() { await capturarDoVideo(); },
    sistema() { $('#in-sistema').click(); },
    galeria() { $('#in-galeria').click(); },
    sim() {
      const c = S.candidatos[S.idx]; S.confirmado = c.produto.id;
      ir(S.modo === 'consultar' ? '#/produto/' + c.produto.id : '#/quantidade/' + c.produto.id);
    },
    nao() {
      if (S.idx + 1 < S.candidatos.length) { S.idx++; render(); }
      else if (S.modo === 'consultar') { S.candidatos = []; render(); }
      else ir('#/novo');
    },
    async 'salvar-novo'(el) {
      const qtd = lerQtd($('#f-qtd').value), data = $('#f-data').value;
      if (!qtd) { toast('Informe a quantidade produzida.'); $('#f-qtd').focus(); return; }
      if (!data) { toast('Informe a data.'); return; }
      el.disabled = true;
      try {
        const { produto } = await DB.criarProduto({ nome: $('#f-nome').value, fotoBlob: S.fotoBlob, thumbBlob: S.thumbBlob, features: S.feat, quantidade: qtd, data });
        pedirPersistencia();
        sessaoResultado = { id: produto.id, nome: nomeProd(produto), total: qtd, quantidade: qtd, vezes: 1, novo: true };
        S = {}; ir('#/salvo');
      } catch (e) { el.disabled = false; toast('Erro ao salvar: ' + (e.message || e), 5000); }
    },
    async 'salvar-qtd'(el) {
      const qtd = lerQtd($('#f-qtd').value), data = $('#f-data').value, id = el.dataset.id;
      if (!qtd) { toast('Informe a quantidade produzida.'); $('#f-qtd').focus(); return; }
      if (!data) { toast('Informe a data.'); return; }
      el.disabled = true;
      try {
        await DB.adicionarLancamento({ produtoId: id, quantidade: qtd, data, features: el.dataset.foto === '1' ? S.feat : null });
        const [p, l] = await Promise.all([DB.produto(id), DB.lancamentosDoProduto(id)]);
        sessaoResultado = { id, nome: nomeProd(p), total: l.reduce((a, x) => a + x.quantidade, 0), quantidade: qtd, vezes: l.length, novo: false };
        S = {}; ir('#/salvo');
      } catch (e) { el.disabled = false; toast('Erro ao salvar: ' + (e.message || e), 5000); }
    },
    'aba-prod'(el) { abaProd = el.dataset.v; render(); },
    'aba-hist'(el) { H.aba = el.dataset.v; H.limite = 100; render(); },
    ano(el) { H.ano = el.dataset.v; H.limite = 100; render(); },
    mais() { H.limite = (H.limite || 100) + 100; render(); },
    async renomear(el) {
      const p = await DB.produto(el.dataset.id);
      const r = await modal(`<h3>Corrigir nome</h3><label class="campo"><span>Nome do produto</span><input class="entrada" id="m-nome" maxlength="80" value="${esc(p.nome)}" placeholder="Sem nome"></label>`,
        [{ t: 'SALVAR', c: 'azul', coletar: (m) => $('#m-nome', m).value }, { t: 'CANCELAR', c: 'fantasma' }]);
      if (r.i === 0) { await DB.renomearProduto(p.id, r.val); toast('Nome atualizado.'); render(); }
    },
    async 'edit-lanc'(el) {
      const l = (await DB.lancamentosDoProduto(S.pid || location.hash.split('/')[2])).find((x) => x.id === el.dataset.id); if (!l) return;
      const r = await modal(`<h3>Corrigir lançamento</h3>
        <label class="campo"><span>Quantidade</span><input class="entrada grande" id="m-qtd" data-qtd inputmode="numeric" value="${fmt(l.quantidade)}"></label>
        <label class="campo"><span>Data da produção</span><input class="entrada" id="m-data" type="date" value="${esc(l.data)}"></label>`,
        [{ t: 'SALVAR CORREÇÃO', c: 'azul', validar: (m) => (!lerQtd($('#m-qtd', m).value) ? 'Informe uma quantidade maior que zero.' : !$('#m-data', m).value ? 'Informe a data.' : ''), coletar: (m) => ({ q: lerQtd($('#m-qtd', m).value), d: $('#m-data', m).value }) }, { t: 'CANCELAR', c: 'fantasma' }]);
      if (r.i === 0) { await DB.atualizarLancamento(l.id, { quantidade: r.val.q, data: r.val.d }); toast('Lançamento corrigido. Totais atualizados.'); render(); }
    },
    async 'del-lanc'(el) {
      if (await confirmar('Excluir este lançamento?', 'A quantidade será removida do total do produto. Os outros lançamentos não são alterados.', 'EXCLUIR LANÇAMENTO', true)) {
        await DB.excluirLancamento(el.dataset.id); toast('Lançamento excluído.'); render();
      }
    },
    async 'del-prod'(el) {
      const l = await DB.lancamentosDoProduto(el.dataset.id), p = await DB.produto(el.dataset.id);
      if (await confirmar('Excluir produto e histórico?', `<b style="color:#fff">${esc(nomeProd(p))}</b> e seus ${l.length} lançamento(s) (${fmt(l.reduce((a, x) => a + x.quantidade, 0))} unidades) serão apagados definitivamente. Isso não pode ser desfeito.`, 'SIM, EXCLUIR TUDO', true)) {
        await DB.excluirProduto(el.dataset.id); toast('Produto excluído.'); ir('#/historico');
      }
    },
    exportar() { return exportarBackup(false); },
    compartilhar() { return exportarBackup(true); },
    importar() { $('#in-backup').click(); },
    async instalar() {
      if (!promptInstalar) return; promptInstalar.prompt();
      try { await promptInstalar.userChoice; } catch (_) {}
      promptInstalar = null; render();
    }
  };

  document.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) { const d = document.createElement('div'); d.id = 'zoom'; d.innerHTML = `<img src="${z.src}" alt="">`; d.onclick = () => d.remove(); document.body.appendChild(d); return; }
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
    } else if (t.id === 'busca-lista') {
      const q = t.value.trim().toLowerCase();
      document.querySelectorAll('#lista-itens .item').forEach((i) => { i.hidden = q && !i.dataset.nome.includes(q); });
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target, f = t.files && t.files[0];
    if (t.id === 'in-sistema' || t.id === 'in-galeria') { if (f) processarFoto(f); t.value = ''; }
    else if (t.id === 'in-backup') { if (f) importarBackup(f); t.value = ''; }
  });

  /* ---------- armazenamento persistente / migração ---------- */
  async function pedirPersistencia() { try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {} }

  /* Se o algoritmo de reconhecimento mudar de versão, reanalisa as fotos já salvas. */
  async function migrarVisao() {
    try {
      const ps = await DB.todosProdutos();
      for (const p of ps) {
        if (p.visaoVersao === Visao.VERSAO) continue;
        const fb = await DB.foto(p.id); if (!fb) continue;
        await DB.salvarRefs(p.id, [await Visao.analisar(fb)]);
      }
    } catch (e) { console.warn('migração visual', e); }
  }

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

  /* observa mudanças de tela para completar dados assíncronos */
  const obs = new MutationObserver(() => { if ($('[data-resumo]') && !$('[data-resumo]').dataset.ok) { $('[data-resumo]').dataset.ok = 1; preencherResumoCandidato(); } });
  obs.observe(app, { childList: true });

  window.addEventListener('hashchange', render);
  window.addEventListener('pagehide', pararCamera);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pararCamera(); else if (location.hash.startsWith('#/foto')) render(); });

  (async function iniciar() {
    registrarSW();
    try { await DB.abrir(); } catch (e) { app.innerHTML = `<div class="aviso erro"><b>Não foi possível abrir o armazenamento local.</b><br>${esc(e.message || e)}<br>Verifique se o navegador não está em modo privativo.</div>`; return; }
    await render();
    migrarVisao();
  })();
})();
