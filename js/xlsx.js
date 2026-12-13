/* ============================================================
   CONTROLE DE PRODUÇÃO — xlsx.js
   Lê a planilha oficial (modelo) e gera a cópia atualizada.

   O arquivo .xlsx é aberto como ZIP e SÓ os valores das células
   necessárias são trocados no XML. Estilos, fontes, cores, bordas,
   larguras, alturas, mesclagens, congelamento de painéis,
   formatação condicional e configuração de impressão NÃO são tocados:
   a cópia sai com exatamente o mesmo visual do modelo.
   O arquivo original nunca é modificado (tudo é feito em memória).
   ============================================================ */
(function (global) {
  'use strict';

  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const ABA_PROG = 'Programacao original';
  const ABA_LANC = 'Lancamentos';
  const ABA_CTRL = 'Controle automatico';

  /* ---------- utilidades ---------- */
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const serializar = (doc) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(doc.documentElement);
  const colNum = (L) => L.split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);
  const colLetra = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const splitRef = (ref) => { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { col: colNum(m[1]), row: +m[2], letra: m[1] }; };
  const p2 = (n) => String(n).padStart(2, '0');

  /* datas: número de série do Excel ⇄ 'AAAA-MM-DD' */
  function serialParaISO(n) {
    const d = new Date(Math.round((n - 25569) * 86400000));
    return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  }
  function isoParaSerial(s) {
    const [a, m, d] = s.split('-').map(Number);
    return Math.round(Date.UTC(a, m - 1, d) / 86400000) + 25569;
  }

  /* ---------- leitura genérica ---------- */
  async function abrir(bytes) {
    const zip = await JSZip.loadAsync(bytes, { createFolders: false });
    const leia = async (nome) => { const f = zip.file(nome); return f ? f.async('string') : null; };

    const wb = xml(await leia('xl/workbook.xml'));
    const rels = xml(await leia('xl/_rels/workbook.xml.rels'));
    const alvo = {};
    Array.from(rels.getElementsByTagName('Relationship')).forEach((r) => {
      let t = r.getAttribute('Target');
      t = t.replace(/^\//, ''); if (!t.startsWith('xl/')) t = 'xl/' + t;
      alvo[r.getAttribute('Id')] = t;
    });
    const abas = {};
    Array.from(wb.getElementsByTagNameNS(NS, 'sheet')).forEach((s) => {
      abas[s.getAttribute('name')] = alvo[s.getAttributeNS(NS_R, 'id') || s.getAttribute('r:id')];
    });

    let ss = [];
    const sst = await leia('xl/sharedStrings.xml');
    if (sst) {
      ss = Array.from(xml(sst).getElementsByTagNameNS(NS, 'si')).map((si) =>
        Array.from(si.getElementsByTagNameNS(NS, 't')).map((t) => t.textContent).join(''));
    }
    return { zip, leia, abas, ss };
  }

  /* Lê uma aba: { celulas: Map ref → {v, t, f, s}, doc } */
  async function lerAba(arq, nome) {
    const caminho = arq.abas[nome];
    if (!caminho) throw new Error(`A planilha não tem a aba "${nome}".`);
    const doc = xml(await arq.leia(caminho));
    const celulas = new Map();
    Array.from(doc.getElementsByTagNameNS(NS, 'c')).forEach((c) => {
      const t = c.getAttribute('t') || 'n';
      let v = null;
      const ve = c.getElementsByTagNameNS(NS, 'v')[0];
      if (t === 's') v = ve && ve.textContent !== '' ? arq.ss[+ve.textContent] : null;
      else if (t === 'inlineStr') v = Array.from(c.getElementsByTagNameNS(NS, 't')).map((x) => x.textContent).join('');
      else if (t === 'str') v = ve ? ve.textContent : null;
      else if (t === 'b') v = ve ? ve.textContent === '1' : null;
      else v = ve && ve.textContent !== '' ? Number(ve.textContent) : null;
      celulas.set(c.getAttribute('r'), { v, t, s: +(c.getAttribute('s') || 0), f: c.getElementsByTagNameNS(NS, 'f').length > 0 });
    });
    return { celulas, doc, caminho };
  }
  const val = (aba, ref) => { const c = aba.celulas.get(ref); return c ? c.v : null; };

  /* ---------- BASE: programação original ---------- */
  /* Lê o modelo e devolve a programação (nunca modifica nada). */
  async function lerBase(bytes) {
    const arq = await abrir(bytes);
    const prog = await lerAba(arq, ABA_PROG);
    const ctrl = await lerAba(arq, ABA_CTRL);
    await lerAba(arq, ABA_LANC);

    /* aba Controle automatico: lista completa (data, destino, modelo, material, qtd) */
    const itens = [];
    for (let r = 5; r < 2000; r++) {
      const a = val(ctrl, 'A' + r), c = val(ctrl, 'C' + r);
      if (typeof a !== 'number' || typeof c !== 'string') break;
      const e = val(ctrl, 'E' + r);
      if (!Number.isInteger(e) || e < 0) throw new Error(`Controle automatico, linha ${r}: quantidade original inválida.`);
      itens.push({ id: 'L' + r, linhaCtrl: r, data: serialParaISO(a), cd: String(val(ctrl, 'B' + r)), modelo: c, material: String(val(ctrl, 'D' + r)), qtd: e });
    }
    if (!itens.length) throw new Error('Não encontrei a lista de entregas na aba "Controle automatico" (a partir da linha 5).');
    const ultimaCtrl = 4 + itens.length;

    /* aba Programacao original: grade modelos × CDs */
    const cds = [];
    for (let c = 2; c < 60; c++) {
      const h = val(prog, colLetra(c) + '3');
      if (typeof h !== 'string' || h.trim().toLowerCase() === 'total') break;
      cds.push({ nome: h, col: colLetra(c) });
    }
    const modelos = [];
    let linhaTotal = null;
    for (let r = 4; r < 200; r++) {
      const a = val(prog, 'A' + r);
      if (typeof a !== 'string') break;
      if (/^total/i.test(a)) { linhaTotal = r; break; }
      modelos.push({ nome: a, linha: r });
    }
    if (!cds.length || !modelos.length || !linhaTotal) throw new Error('Não reconheci a grade de programação na aba "Programacao original".');
    let linhaData = null;
    for (let r = linhaTotal + 1; r < linhaTotal + 20; r++) if (/data de sa/i.test(String(val(prog, 'A' + r) || ''))) { linhaData = r; break; }
    const dataCD = {};
    cds.forEach((c) => { const v = linhaData ? val(prog, c.col + linhaData) : null; dataCD[c.nome] = typeof v === 'number' ? serialParaISO(v) : null; });

    /* conferência cruzada: a grade e a lista precisam dizer a mesma coisa */
    const mapa = new Map(itens.map((i) => [i.modelo + '|' + i.cd, i]));
    let confere = 0;
    modelos.forEach((m) => cds.forEach((c) => {
      const it = mapa.get(m.nome + '|' + c.nome);
      const q = val(prog, c.col + m.linha);
      if (!it) throw new Error(`O modelo "${m.nome}" / ${c.nome} está na grade mas não está na aba "Controle automatico".`);
      if (it.qtd !== q) throw new Error(`Divergência: "${m.nome}" / ${c.nome} tem ${q} na grade e ${it.qtd} no Controle automatico.`);
      if (dataCD[c.nome] && it.data !== dataCD[c.nome]) throw new Error(`Divergência de data de saída em ${c.nome}.`);
      it.celula = c.col + m.linha; confere++;
    }));
    if (confere !== itens.length) throw new Error('A grade e a aba "Controle automatico" têm quantidades de itens diferentes.');

    /* lista de materiais (ordem da validação de lista da aba Lancamentos, se houver) */
    const lanc = await lerAba(arq, ABA_LANC);
    let materiais = [];
    const f1 = lanc.doc.getElementsByTagNameNS(NS, 'formula1')[0];
    if (f1) materiais = f1.textContent.replace(/^"|"$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
    itens.forEach((i) => { if (!materiais.includes(i.material)) materiais.push(i.material); });
    materiais = materiais.filter((m) => itens.some((i) => i.material === m));

    const linhasLanc = { primeira: 4, ultima: 4 };
    for (let r = 4; r < 5000; r++) { if (!lanc.celulas.has('B' + r)) break; linhasLanc.ultima = r; }

    return {
      itens, materiais, cds: cds.map((c) => c.nome), modelos: modelos.map((m) => m.nome),
      linhaTotalProg: linhaTotal, ultimaCtrl, linhasLanc,
      totalOriginal: itens.reduce((a, i) => a + i.qtd, 0)
    };
  }

  /* ---------- escrita de células (só o valor; o estilo "s" nunca muda) ---------- */
  function achar(aba, ref) {
    const cel = Array.from(aba.doc.getElementsByTagNameNS(NS, 'c')).find((c) => c.getAttribute('r') === ref);
    if (!cel) throw new Error(`A célula ${ref} não existe na planilha modelo.`);
    return cel;
  }
  function indice(aba) {
    const m = new Map();
    Array.from(aba.doc.getElementsByTagNameNS(NS, 'c')).forEach((c) => m.set(c.getAttribute('r'), c));
    return m;
  }
  function limparValor(cel) {
    Array.from(cel.childNodes).forEach((n) => { if (n.localName === 'v' || n.localName === 'is') cel.removeChild(n); });
  }
  function criarFilho(doc, nome) { return doc.createElementNS(NS, nome); }

  function porNumero(aba, idx, ref, n, manterFormula) {
    const cel = idx.get(ref); if (!cel) throw new Error(`A célula ${ref} não existe na planilha modelo.`);
    limparValor(cel);
    if (!manterFormula) Array.from(cel.childNodes).forEach((x) => { if (x.localName === 'f') cel.removeChild(x); });
    cel.removeAttribute('t');
    const v = criarFilho(aba.doc, 'v'); v.textContent = String(n); cel.appendChild(v);
  }
  function porTexto(aba, idx, ref, txt, comoFormula) {
    const cel = idx.get(ref); if (!cel) throw new Error(`A célula ${ref} não existe na planilha modelo.`);
    limparValor(cel);
    if (comoFormula) {
      cel.setAttribute('t', 'str');
      const v = criarFilho(aba.doc, 'v'); v.textContent = txt; cel.appendChild(v);
    } else {
      cel.setAttribute('t', 'inlineStr');
      const is = criarFilho(aba.doc, 'is'), t = criarFilho(aba.doc, 't'); t.textContent = txt;
      if (/^\s|\s$/.test(txt)) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      is.appendChild(t); cel.appendChild(is);
    }
  }

  /* ---------- GERAR EXCEL ATUALIZADO ----------
     calculo = Motor.calcular(...).linhas ; producao = lançamentos ordenados */
  async function gerarExcel(bytes, base, linhas, producao) {
    const arq = await abrir(bytes);
    const prog = await lerAba(arq, ABA_PROG);
    const ctrl = await lerAba(arq, ABA_CTRL);
    const lanc = await lerAba(arq, ABA_LANC);
    const iP = indice(prog), iC = indice(ctrl), iL = indice(lanc);

    const porId = new Map(linhas.map((l) => [l.id, l]));

    /* 1) Aba "Programacao original": saldos restantes nas MESMAS células da grade */
    const cols = base.cds.map((nome, k) => colLetra(2 + k));
    const primeira = 4, ultima = base.linhaTotalProg - 1;
    const somaCol = {}, somaLin = {}; let somaTot = 0;
    base.itens.forEach((it) => {
      const l = porId.get(it.id);
      porNumero(prog, iP, it.celula, l.restante);
      const { letra, row } = splitRef(it.celula);
      somaCol[letra] = (somaCol[letra] || 0) + l.restante;
      somaLin[row] = (somaLin[row] || 0) + l.restante;
      somaTot += l.restante;
    });
    for (let r = primeira; r <= ultima; r++) {
      const jcol = colLetra(2 + cols.length);
      if (iP.has(jcol + r)) porNumero(prog, iP, jcol + r, somaLin[r] || 0, true);
    }
    cols.forEach((c) => { if (iP.has(c + base.linhaTotalProg)) porNumero(prog, iP, c + base.linhaTotalProg, somaCol[c] || 0, true); });
    const jc = colLetra(2 + cols.length);
    if (iP.has(jc + base.linhaTotalProg)) porNumero(prog, iP, jc + base.linhaTotalProg, somaTot, true);

    /* 2) Aba "Controle automatico": produzido abatido / falta / status (E = original, intacto) */
    let tE = 0, tF = 0, tG = 0;
    base.itens.forEach((it) => {
      const l = porId.get(it.id), r = it.linhaCtrl;
      porNumero(ctrl, iC, 'F' + r, l.abatido);                 // valor calculado pelo aplicativo
      porNumero(ctrl, iC, 'G' + r, l.restante, true);          // fórmula mantida (=MAX(0,E-F))
      porTexto(ctrl, iC, 'H' + r, l.status, true);             // fórmula mantida (status)
      tE += l.qtd; tF += l.abatido; tG += l.restante;
    });
    const rt = base.ultimaCtrl + 1;
    if (iC.has('E' + rt)) { porNumero(ctrl, iC, 'E' + rt, tE, true); porNumero(ctrl, iC, 'F' + rt, tF, true); porNumero(ctrl, iC, 'G' + rt, tG, true); }

    /* 3) Aba "Lancamentos": histórico de produção (uma linha por lançamento; se passar
          de 200, agrupa por material e data para caber no intervalo das fórmulas) */
    const maxLin = base.linhasLanc.ultima - base.linhasLanc.primeira + 1;
    const ord = producao.slice().sort((a, b) => (a.data === b.data ? (a.registradoEm || '').localeCompare(b.registradoEm || '') : a.data.localeCompare(b.data)));
    let lista = ord.map((p) => ({ material: p.material, quantidade: p.quantidade, data: p.data, obs: '' }));
    let agrupado = false;
    if (lista.length > maxLin) {
      const m = new Map();
      ord.forEach((p) => {
        const k = p.material + '|' + p.data;
        const o = m.get(k) || { material: p.material, quantidade: 0, data: p.data, n: 0 };
        o.quantidade += p.quantidade; o.n++; m.set(k, o);
      });
      lista = Array.from(m.values()).map((o) => ({ material: o.material, quantidade: o.quantidade, data: o.data, obs: `Soma de ${o.n} lançamento(s)` }));
      agrupado = true;
    }
    if (lista.length > maxLin) throw new Error('Há mais combinações de material e data do que linhas na aba Lancamentos (200).');
    lista.forEach((p, i) => {
      const r = base.linhasLanc.primeira + i;
      porTexto(lanc, iL, 'B' + r, p.material);
      porNumero(lanc, iL, 'C' + r, p.quantidade);
      porNumero(lanc, iL, 'D' + r, isoParaSerial(p.data));
      if (p.obs) porTexto(lanc, iL, 'E' + r, p.obs);
      if (iL.has('A' + r)) porNumero(lanc, iL, 'A' + r, i + 1, true);
    });

    /* regrava só as 3 abas alteradas; todo o resto do ZIP segue idêntico */
    arq.zip.file(prog.caminho, serializar(prog.doc), { createFolders: false });
    arq.zip.file(ctrl.caminho, serializar(ctrl.doc), { createFolders: false });
    arq.zip.file(lanc.caminho, serializar(lanc.doc), { createFolders: false });
    const saida = await arq.zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    return { bytes: saida, agrupado };
  }

  /* ---------- leitura de estilos/layout (usada pelo gerador de PDF) ---------- */
  async function lerLayout(bytes, nomesAbas) {
    const arq = await abrir(bytes);
    const st = xml(await arq.leia('xl/styles.xml'));
    const fmts = {};
    Array.from(st.getElementsByTagNameNS(NS, 'numFmt')).forEach((n) => { fmts[n.getAttribute('numFmtId')] = n.getAttribute('formatCode'); });
    const cor = (el) => {
      if (!el) return null;
      const rgb = el.getAttribute('rgb');
      if (rgb) return '#' + rgb.slice(-6);
      return null;
    };
    const fontes = Array.from(st.getElementsByTagNameNS(NS, 'font')).map((f) => ({
      b: !!f.getElementsByTagNameNS(NS, 'b')[0], i: !!f.getElementsByTagNameNS(NS, 'i')[0],
      sz: f.getElementsByTagNameNS(NS, 'sz')[0] ? +f.getElementsByTagNameNS(NS, 'sz')[0].getAttribute('val') : 11,
      cor: cor(f.getElementsByTagNameNS(NS, 'color')[0]) || '#000000'
    }));
    const fundos = Array.from(st.getElementsByTagNameNS(NS, 'fill')).map((f) => {
      const p = f.getElementsByTagNameNS(NS, 'patternFill')[0];
      if (!p || p.getAttribute('patternType') !== 'solid') return null;
      return cor(p.getElementsByTagNameNS(NS, 'fgColor')[0]);
    });
    const lado = (b, n) => {
      const e = b.getElementsByTagNameNS(NS, n)[0];
      if (!e || !e.getAttribute('style')) return null;
      return { estilo: e.getAttribute('style'), cor: cor(e.getElementsByTagNameNS(NS, 'color')[0]) || '#000000' };
    };
    const bordas = Array.from(st.getElementsByTagNameNS(NS, 'border')).map((b) => ({ l: lado(b, 'left'), r: lado(b, 'right'), t: lado(b, 'top'), b: lado(b, 'bottom') }));
    const cellXfs = Array.from(st.getElementsByTagNameNS(NS, 'cellXfs')[0].getElementsByTagNameNS(NS, 'xf')).map((x) => {
      const al = x.getElementsByTagNameNS(NS, 'alignment')[0];
      return {
        fmt: x.getAttribute('numFmtId'), fonte: fontes[+x.getAttribute('fontId')] || fontes[0],
        fundo: fundos[+x.getAttribute('fillId')] || null, borda: bordas[+x.getAttribute('borderId')] || {},
        h: al ? al.getAttribute('horizontal') : null, v: al ? al.getAttribute('vertical') : null, quebra: al ? al.getAttribute('wrapText') === '1' : false
      };
    });
    const dxfs = Array.from(st.getElementsByTagNameNS(NS, 'dxf')).map((d) => {
      const f = d.getElementsByTagNameNS(NS, 'fill')[0];
      const bg = f ? (cor(f.getElementsByTagNameNS(NS, 'bgColor')[0]) || cor(f.getElementsByTagNameNS(NS, 'fgColor')[0])) : null;
      return { fundo: bg };
    });

    const abas = [];
    for (const nome of nomesAbas) {
      const a = await lerAba(arq, nome);
      const doc = a.doc;
      const g = (tag) => doc.getElementsByTagNameNS(NS, tag)[0];
      const dim = g('dimension') ? g('dimension').getAttribute('ref') : 'A1';
      const [ini, fim] = dim.split(':'); const fimRef = splitRef(fim || ini);
      /* colunas */
      const larg = {};
      Array.from(doc.getElementsByTagNameNS(NS, 'col')).forEach((c) => {
        for (let k = +c.getAttribute('min'); k <= +c.getAttribute('max'); k++) larg[k] = +c.getAttribute('width');
      });
      const defLarg = g('sheetFormatPr') && g('sheetFormatPr').getAttribute('defaultColWidth') ? +g('sheetFormatPr').getAttribute('defaultColWidth') : 8.43;
      const defAlt = g('sheetFormatPr') && g('sheetFormatPr').getAttribute('defaultRowHeight') ? +g('sheetFormatPr').getAttribute('defaultRowHeight') : 15;
      const colunas = []; for (let c = 1; c <= fimRef.col; c++) colunas.push(larg[c] || defLarg);
      const altura = {};
      Array.from(doc.getElementsByTagNameNS(NS, 'row')).forEach((r) => { if (r.getAttribute('ht')) altura[+r.getAttribute('r')] = +r.getAttribute('ht'); });
      const mesclas = Array.from(doc.getElementsByTagNameNS(NS, 'mergeCell')).map((m) => {
        const [a1, a2] = m.getAttribute('ref').split(':'); const A = splitRef(a1), B = splitRef(a2);
        return { c1: A.col, r1: A.row, c2: B.col, r2: B.row };
      });
      const cf = [];
      Array.from(doc.getElementsByTagNameNS(NS, 'conditionalFormatting')).forEach((c) => {
        const [a1, a2] = c.getAttribute('sqref').split(':'); const A = splitRef(a1), B = splitRef(a2 || a1);
        Array.from(c.getElementsByTagNameNS(NS, 'cfRule')).forEach((r) => {
          if (r.getAttribute('type') !== 'cellIs') return;
          const f = r.getElementsByTagNameNS(NS, 'formula')[0].textContent;
          cf.push({ c1: A.col, r1: A.row, c2: B.col, r2: B.row, op: r.getAttribute('operator'), ref: /^".*"$/.test(f) ? f.slice(1, -1) : Number(f), dxf: dxfs[+r.getAttribute('dxfId')] });
        });
      });
      const ps = g('pageSetup'), pm = g('pageMargins'), pr = g('pageSetUpPr');
      const cels = {};
      a.celulas.forEach((c, ref) => { cels[ref] = c; });
      abas.push({
        nome, colunas, altura, defAlt, mesclas, cf, cels, ultimaLinha: fimRef.row,
        grade: g('sheetView') ? g('sheetView').getAttribute('showGridLines') !== '0' : true,
        paisagem: ps ? ps.getAttribute('orientation') === 'landscape' : false,
        ajustarLargura: pr ? pr.getAttribute('fitToPage') === '1' && (ps ? ps.getAttribute('fitToWidth') !== '0' : true) : false,
        margens: pm ? { l: +pm.getAttribute('left'), r: +pm.getAttribute('right'), t: +pm.getAttribute('top'), b: +pm.getAttribute('bottom') } : { l: .7, r: .7, t: .75, b: .75 },
        papel: ps && ps.getAttribute('paperSize') ? +ps.getAttribute('paperSize') : null
      });
    }
    return { fmts, estilos: cellXfs, abas };
  }

  const Xlsx = { ABA_PROG, ABA_LANC, ABA_CTRL, lerBase, gerarExcel, lerLayout, serialParaISO, isoParaSerial, colLetra, splitRef };
  if (typeof module !== 'undefined' && module.exports) module.exports = Xlsx;
  global.Xlsx = Xlsx;
})(typeof self !== 'undefined' ? self : this);
