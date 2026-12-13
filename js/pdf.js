/* ============================================================
   CONTROLE DE PRODUÇÃO — pdf.js
   Gera o PDF a partir da planilha atualizada, usando o MESMO layout
   do modelo: larguras de coluna, alturas de linha, mesclagens, cores,
   bordas, fontes em negrito, formatação condicional e a configuração
   de impressão da própria planilha (orientação, margens e
   "ajustar todas as colunas em uma página").
   ============================================================ */
(function (global) {
  'use strict';

  const PT_POR_CHAR = 7 * 0.75;               // largura de coluna do Excel → pontos
  const PAPEIS = { 1: [612, 792], 9: [595.28, 841.89], 8: [841.89, 1190.55], 5: [612, 1008] }; // carta, A4, A3, ofício

  const hex = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const milhar = (n, dec) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const p2 = (n) => String(n).padStart(2, '0');

  function formatar(v, fmtId, fmts) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
    const code = fmts[fmtId] || '';
    const ehData = /[dmy]/i.test(code.replace(/"[^"]*"/g, '')) && !/^0|#/.test(code) || ['14', '15', '16', '17'].includes(String(fmtId));
    if (ehData) {
      const d = new Date(Math.round((v - 25569) * 86400000));
      const a = d.getUTCFullYear(), m = p2(d.getUTCMonth() + 1), dd = p2(d.getUTCDate());
      return /^yyyy-mm-dd/i.test(code) ? `${a}-${m}-${dd}` : `${dd}/${m}/${a}`;
    }
    if (String(fmtId) === '3' || code === '#,##0') return milhar(v, 0);
    if (String(fmtId) === '4' || code === '#,##0.00') return milhar(v, 2);
    if (String(fmtId) === '2' || code === '0.00') return Number(v).toFixed(2).replace('.', ',');
    if (String(fmtId) === '1' || code === '0') return String(Math.round(v));
    return Number.isInteger(v) ? String(v) : String(+v.toFixed(10)).replace('.', ',');
  }

  function condicional(aba, col, lin, valor) {
    for (const r of aba.cf) {
      if (col < r.c1 || col > r.c2 || lin < r.r1 || lin > r.r2) continue;
      let ok = false;
      if (r.op === 'greaterThan') ok = typeof valor === 'number' && valor > r.ref;
      else if (r.op === 'lessThan') ok = typeof valor === 'number' && valor < r.ref;
      else if (r.op === 'equal') ok = valor === r.ref;
      else if (r.op === 'notEqual') ok = valor !== r.ref;
      if (ok && r.dxf && r.dxf.fundo) return r.dxf.fundo;
    }
    return null;
  }

  /* bytes = .xlsx já atualizado; nomesAbas = abas que vão para o PDF */
  async function gerarPDF(bytes, nomesAbas) {
    const L = await Xlsx.lerLayout(bytes, nomesAbas);
    const { jsPDF } = global.jspdf;
    let doc = null;

    L.abas.forEach((aba, idxAba) => {
      const papel = PAPEIS[aba.papel] || PAPEIS[9];
      const [pw, ph] = aba.paisagem ? [Math.max(...papel), Math.min(...papel)] : [Math.min(...papel), Math.max(...papel)];
      const orient = aba.paisagem ? 'l' : 'p';
      if (!doc) doc = new jsPDF({ orientation: orient, unit: 'pt', format: [papel[0], papel[1]], compress: true });
      else doc.addPage([papel[0], papel[1]], orient);

      const mL = aba.margens.l * 72, mR = aba.margens.r * 72, mT = aba.margens.t * 72, mB = aba.margens.b * 72;
      const areaL = pw - mL - mR, areaA = ph - mT - mB;
      const largCol = aba.colunas.map((w) => w * PT_POR_CHAR);
      const larguraTotal = largCol.reduce((a, b) => a + b, 0);
      const esc = aba.ajustarLargura ? Math.min(1, areaL / larguraTotal) : 1;
      const altLin = (r) => (aba.altura[r] || aba.defAlt);

      /* paginação por linhas (altura automática, como "ajustar largura = 1, altura = automática") */
      const paginas = []; let ini = 1, acc = 0;
      for (let r = 1; r <= aba.ultimaLinha; r++) {
        const h = altLin(r) * esc;
        if (acc + h > areaA && r > ini) { paginas.push([ini, r - 1]); ini = r; acc = 0; }
        acc += h;
      }
      paginas.push([ini, aba.ultimaLinha]);

      /* mesclagens indexadas pela célula inicial */
      const mescla = new Map(); const coberta = new Set();
      aba.mesclas.forEach((m) => {
        mescla.set(m.c1 + ',' + m.r1, m);
        for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (!(r === m.r1 && c === m.c1)) coberta.add(c + ',' + r);
      });
      const xCol = []; let x0 = 0; largCol.forEach((w) => { xCol.push(x0); x0 += w; });

      paginas.forEach(([r1, r2], pi) => {
        if (pi > 0) doc.addPage([papel[0], papel[1]], orient);
        const yLin = {}; let y = mT;
        for (let r = r1; r <= r2; r++) { yLin[r] = y; y += altLin(r) * esc; }
        const yFim = y;

        /* 1) fundos */
        for (let r = r1; r <= r2; r++) {
          for (let c = 1; c <= aba.colunas.length; c++) {
            const ref = Xlsx.colLetra(c) + r;
            if (coberta.has(c + ',' + r)) continue;
            const cel = aba.cels[ref]; const est = cel ? L.estilos[cel.s] : null;
            const m = mescla.get(c + ',' + r);
            const w = (m ? xCol[m.c2 - 1] + largCol[m.c2 - 1] - xCol[c - 1] : largCol[c - 1]) * esc;
            const h = m ? (yLin[Math.min(m.r2, r2)] + altLin(Math.min(m.r2, r2)) * esc) - yLin[r] : altLin(r) * esc;
            const fundoCF = cel ? condicional(aba, c, r, cel.v) : null;
            const fundo = fundoCF || (est && est.fundo);
            if (fundo) { doc.setFillColor(...hex(fundo)); doc.rect(mL + xCol[c - 1] * esc, yLin[r], w, h, 'F'); }
          }
        }
        /* 2) bordas */
        for (let r = r1; r <= r2; r++) {
          for (let c = 1; c <= aba.colunas.length; c++) {
            if (coberta.has(c + ',' + r)) continue;
            const cel = aba.cels[Xlsx.colLetra(c) + r]; const est = cel ? L.estilos[cel.s] : null;
            if (!est) continue;
            const x = mL + xCol[c - 1] * esc, w = largCol[c - 1] * esc, h = altLin(r) * esc, yy = yLin[r];
            const traco = (lado, x1, y1, x2, y2) => {
              if (!lado) return;
              doc.setDrawColor(...hex(lado.cor)); doc.setLineWidth(lado.estilo === 'medium' ? 1.2 * esc : lado.estilo === 'thick' ? 2 * esc : 0.5 * esc);
              doc.line(x1, y1, x2, y2);
            };
            traco(est.borda.b, x, yy + h, x + w, yy + h); traco(est.borda.t, x, yy, x + w, yy);
            traco(est.borda.l, x, yy, x, yy + h); traco(est.borda.r, x + w, yy, x + w, yy + h);
          }
        }
        /* 3) textos */
        for (let r = r1; r <= r2; r++) {
          for (let c = 1; c <= aba.colunas.length; c++) {
            if (coberta.has(c + ',' + r)) continue;
            const cel = aba.cels[Xlsx.colLetra(c) + r]; if (!cel) continue;
            const est = L.estilos[cel.s] || L.estilos[0];
            const texto = formatar(cel.v, est.fmt, L.fmts); if (texto === '') continue;
            const m = mescla.get(c + ',' + r);
            const x = mL + xCol[c - 1] * esc;
            const w = (m ? xCol[m.c2 - 1] + largCol[m.c2 - 1] - xCol[c - 1] : largCol[c - 1]) * esc;
            const h = m ? (yLin[Math.min(m.r2, r2)] + altLin(Math.min(m.r2, r2)) * esc) - yLin[r] : altLin(r) * esc;
            const yy = yLin[r];
            const f = est.fonte;
            let tam = f.sz * esc;
            doc.setFont('helvetica', f.b ? (f.i ? 'bolditalic' : 'bold') : (f.i ? 'italic' : 'normal'));
            doc.setTextColor(...hex(f.cor));
            const pad = 2.5 * esc;
            const horiz = est.h || (typeof cel.v === 'number' ? 'right' : 'left');
            const larg = w - 2 * pad;
            let linhas;
            if (est.quebra) {
              /* texto com quebra: reduz a fonte (no máximo 30%) até caber na altura da linha */
              const tam0 = tam;
              doc.setFontSize(tam); linhas = doc.splitTextToSize(texto, larg);
              while (linhas.length * tam * 1.15 > h - 1 && tam > tam0 * 0.7) { tam *= 0.96; doc.setFontSize(tam); linhas = doc.splitTextToSize(texto, larg); }
            }
            else {
              doc.setFontSize(tam);
              const tw = doc.getTextWidth(texto);
              if (tw > larg) { tam = Math.max(tam * 0.62, tam * (larg / tw)); doc.setFontSize(tam); }
              linhas = [texto];
            }
            const alt = tam * 1.15;
            const bloco = alt * linhas.length;
            const topo = est.v === 'top' ? yy + pad : est.v === 'center' ? yy + (h - bloco) / 2 : yy + h - bloco - 1.5 * esc;
            linhas.forEach((ln, k) => {
              const ty = topo + alt * k + tam * 0.9;
              const tx = horiz === 'center' || horiz === 'centerContinuous' ? x + w / 2 : horiz === 'right' ? x + w - pad : x + pad;
              doc.text(ln, tx, ty, { align: horiz === 'center' || horiz === 'centerContinuous' ? 'center' : horiz === 'right' ? 'right' : 'left', baseline: 'alphabetic' });
            });
          }
        }
      });
    });
    return doc.output('blob');
  }

  global.PDFPlanilha = { gerarPDF };
})(typeof self !== 'undefined' ? self : this);
