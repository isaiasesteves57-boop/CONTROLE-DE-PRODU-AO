/* ============================================================
   MEMÓRIA DE PRODUÇÃO — vision.js
   Comparação visual de imagens, 100% local (sem IA semântica).

   O QUE FAZ: compara a "aparência" de duas fotos usando cinco
   medidas clássicas de visão computacional:
     1. pHash  – hash perceptual (DCT) do brilho: estrutura geral
     2. dHash  – hash de gradientes: contornos e layout
     3. Histograma de cores (HSV) – cores predominantes
     4. Grade de cores 4×4 – onde cada cor aparece na imagem
     5. Orientação de bordas 4×4 – traços, textos e formas
   Cada foto é analisada em 4 recortes centrais (100%, 80%, 64%,
   50%) para tolerar diferenças de distância/enquadramento.

   O QUE NÃO FAZ: não "entende" o que é o objeto, não lê texto
   (OCR) e não distingue produtos que sejam visualmente quase
   idênticos (ex.: mesma capa com só um número diferente).
   Por isso o resultado é sempre uma SUGESTÃO que o usuário
   confirma. Nada é misturado automaticamente.
   ============================================================ */
(function (global) {
  'use strict';

  const VERSAO = 1;            // mude ao alterar o algoritmo: os produtos são reanalisados
  const N = 64;                // resolução de análise
  const RECORTES = [1, 0.8, 0.64, 0.5];
  const MAX_SALTO_RECORTE = 2; // compara recortes com diferença de até 2 níveis

  /* Pesos e limiares calibrados com ~620 fotos de teste (ver README). */
  const PESOS = { ph: 0.22, dh: 0.14, hist: 0.24, grade: 0.20, borda: 0.20 };
  const LIMIAR = { listar: 0.55, alta: 0.82, media: 0.70 };

  /* ---------- utilidades de imagem ---------- */
  function criarCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }

  async function decodificar(blob) {
    if (global.createImageBitmap) {
      try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
      catch (_) { try { return await createImageBitmap(blob); } catch (__) { /* cai para <img> */ } }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível abrir a imagem.')); };
      img.src = url;
    });
  }
  const larg = (b) => b.width || b.naturalWidth;
  const alt = (b) => b.height || b.naturalHeight;

  /* Reduz em etapas (metade a cada vez) para evitar serrilhado. */
  function reduzirPara(src, sx, sy, sw, sh, saida) {
    let w = sw, h = sh, atual = src, ax = sx, ay = sy, aw = sw, ah = sh;
    while (w / 2 > saida) {
      w = Math.max(saida, Math.round(w / 2)); h = Math.max(saida, Math.round(h / 2));
      const c = criarCanvas(w, h); const x = c.getContext('2d');
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(atual, ax, ay, aw, ah, 0, 0, w, h);
      atual = c; ax = 0; ay = 0; aw = w; ah = h;
    }
    const c = criarCanvas(saida, saida); const x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(atual, ax, ay, aw, ah, 0, 0, saida, saida);
    return x.getImageData(0, 0, saida, saida).data;
  }

  async function paraBlob(canvas, tipo, qualidade) {
    if (canvas.convertToBlob) return canvas.convertToBlob({ type: tipo, quality: qualidade });
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar imagem.'))), tipo, qualidade));
  }

  /* Gera uma cópia JPEG com no máximo `lado` pixels no maior lado. */
  async function redimensionar(bitmap, lado, qualidade) {
    const w = larg(bitmap), h = alt(bitmap);
    const esc = Math.min(1, lado / Math.max(w, h));
    const nw = Math.max(1, Math.round(w * esc)), nh = Math.max(1, Math.round(h * esc));
    const c = criarCanvas(nw, nh); const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, nw, nh);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bitmap, 0, 0, nw, nh);
    return paraBlob(c, 'image/jpeg', qualidade);
  }

  /* ---------- características de UM recorte ---------- */
  const COS = (() => { // tabela cos para DCT 32 (apenas 8 frequências)
    const t = []; for (let k = 0; k < 8; k++) { const l = []; for (let n = 0; n < 32; n++) l.push(Math.cos(Math.PI * (2 * n + 1) * k / 64)); t.push(l); } return t;
  })();

  function cinza(d, n) {
    const g = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return g;
  }

  function reduzirCinza(g, n, m) { // média por blocos n×n -> m×m
    const out = new Float32Array(m * m), f = n / m;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      let s = 0, c = 0;
      for (let yy = Math.floor(y * f); yy < Math.floor((y + 1) * f); yy++) for (let xx = Math.floor(x * f); xx < Math.floor((x + 1) * f); xx++) { s += g[yy * n + xx]; c++; }
      out[y * m + x] = s / c;
    }
    return out;
  }

  function phash(g) {
    const p = reduzirCinza(g, N, 32), coef = [];
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      if (u === 0 && v === 0) continue;
      let s = 0;
      for (let y = 0; y < 32; y++) { const cy = COS[v][y]; for (let x = 0; x < 32; x++) s += p[y * 32 + x] * COS[u][x] * cy; }
      coef.push(s);
    }
    const ord = coef.slice().sort((a, b) => a - b), med = (ord[31] + ord[32]) / 2 || 0;
    return Uint8Array.from(coef.map((c) => (c > med ? 1 : 0)));
  }

  function dhash(g) {
    // 9 colunas × 8 linhas por média de área
    const W = 9, H = 8, bits = new Uint8Array(64), v = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * N / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * N / W));
      const y0 = Math.floor(y * N / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * N / H));
      let s = 0, c = 0; for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += g[yy * N + xx]; c++; }
      v[y * W + x] = s / c;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < 8; x++) bits[y * 8 + x] = v[y * W + x] > v[y * W + x + 1] ? 1 : 0;
    return bits;
  }

  const HB = 12; // bins de matiz
  function histCor(d) {
    const n = N * N, vs = new Float32Array(n);
    for (let i = 0; i < n; i++) vs[i] = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) / 255;
    const ord = Float32Array.from(vs).sort(), p2 = ord[Math.floor(n * 0.02)], p98 = ord[Math.floor(n * 0.98)];
    const esticar = p98 - p2 > 0.12;
    const h = new Float32Array(4 + HB * 2); let total = 0;
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), df = mx - mn;
      const s = mx === 0 ? 0 : df / mx;
      const v = esticar ? Math.min(1, Math.max(0, (mx - p2) / (p98 - p2))) : mx;
      if (s < 0.18 || mx < 0.12) { // neutras (preto/cinza/branco): 4 níveis de brilho
        const pos = v * 3.999; const b0 = Math.floor(pos); h[b0] += 1; total += 1; continue;
      }
      let hue; if (df === 0) hue = 0; else if (mx === r) hue = ((gg - b) / df + 6) % 6; else if (mx === gg) hue = (b - r) / df + 2; else hue = (r - gg) / df + 4;
      const pos = hue / 6 * HB - 0.5, b0 = Math.floor(pos), fr = pos - b0;
      const sb = s < 0.5 ? 0 : 1, base = 4 + sb * HB;
      h[base + ((b0 % HB) + HB) % HB] += 1 - fr; h[base + (((b0 + 1) % HB) + HB) % HB] += fr; total += 1;
    }
    for (let i = 0; i < h.length; i++) h[i] /= total;
    return h;
  }

  function gradeCor(d) { // 4×4 células: [chroma r, chroma g, luminância relativa]
    const G = 4, cel = N / G, out = new Float32Array(G * G * 3); let lumTot = 0;
    for (let cy = 0; cy < G; cy++) for (let cx = 0; cx < G; cx++) {
      let r = 0, g = 0, b = 0;
      for (let y = 0; y < cel; y++) for (let x = 0; x < cel; x++) { const i = ((cy * cel + y) * N + cx * cel + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const k = cel * cel; r /= k; g /= k; b /= k;
      const s = r + g + b + 1e-6, o = (cy * G + cx) * 3;
      out[o] = r / s; out[o + 1] = g / s; out[o + 2] = 0.299 * r + 0.587 * g + 0.114 * b; lumTot += out[o + 2];
    }
    const med = lumTot / (G * G) + 1e-6;
    for (let c = 0; c < G * G; c++) out[c * 3 + 2] /= med; // invariante ao brilho geral
    return out;
  }

  function bordas(g) { // Sobel; 4×4 células × 8 orientações; normalizado
    const G = 4, cel = N / G, O = 8, out = new Float32Array(G * G * O);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      const gx = -g[i - N - 1] - 2 * g[i - 1] - g[i + N - 1] + g[i - N + 1] + 2 * g[i + 1] + g[i + N + 1];
      const gy = -g[i - N - 1] - 2 * g[i - N] - g[i - N + 1] + g[i + N - 1] + 2 * g[i + N] + g[i + N + 1];
      const mag = Math.hypot(gx, gy); if (mag < 1e-3) continue;
      let ang = Math.atan2(gy, gx); if (ang < 0) ang += Math.PI; if (ang >= Math.PI) ang -= Math.PI;
      const pos = ang / Math.PI * O - 0.5, b0 = Math.floor(pos), fr = pos - b0;
      const c = Math.min(G - 1, Math.floor(y / cel)) * G + Math.min(G - 1, Math.floor(x / cel));
      out[c * O + ((b0 % O) + O) % O] += mag * (1 - fr); out[c * O + (((b0 + 1) % O) + O) % O] += mag * fr;
    }
    let n2 = 0; for (let i = 0; i < out.length; i++) n2 += out[i] * out[i];
    n2 = Math.sqrt(n2) || 1; for (let i = 0; i < out.length; i++) out[i] /= n2;
    return out;
  }

  function caracteristicasRecorte(bitmap, frac) {
    const w = larg(bitmap), h = alt(bitmap), sw = w * frac, sh = h * frac;
    const d = reduzirPara(bitmap, (w - sw) / 2, (h - sh) / 2, sw, sh, N);
    const g = cinza(d, N);
    return { ph: phash(g), dh: dhash(g), hist: histCor(d), grade: gradeCor(d), borda: bordas(g) };
  }

  /* API: analisa a imagem inteira. */
  async function analisar(blobOuBitmap) {
    const bmp = (blobOuBitmap instanceof Blob) ? await decodificar(blobOuBitmap) : blobOuBitmap;
    const r = { v: VERSAO, rec: RECORTES.map((f) => caracteristicasRecorte(bmp, f)) };
    if (bmp.close && blobOuBitmap instanceof Blob) bmp.close();
    return r;
  }

  /* ---------- comparação ---------- */
  const sat = (x) => Math.max(0, Math.min(1, x));

  function simBits(a, b) { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return 1 - d / a.length; }
  function interseccao(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]); return s; }
  function cosseno(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function simGrade(a, b) {
    let d = 0, n = a.length / 3;
    for (let c = 0; c < n; c++) { const o = c * 3; d += (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1])) * 3 + 0.5 * Math.abs(a[o + 2] - b[o + 2]); }
    return sat(1 - (d / n) / 0.9);
  }

  /* Transformações de escala para as medidas "cruas" ficarem comparáveis (0 = nada a ver, 1 = igual). */
  function pontuarRecorte(a, b) {
    const ph = sat((simBits(a.ph, b.ph) - 0.5) / 0.5);
    const dh = sat((simBits(a.dh, b.dh) - 0.5) / 0.5);
    const hist = sat(interseccao(a.hist, b.hist));
    const grade = simGrade(a.grade, b.grade);
    const borda = sat((cosseno(a.borda, b.borda) - 0.4) / 0.6);
    const score = PESOS.ph * ph + PESOS.dh * dh + PESOS.hist * hist + PESOS.grade * grade + PESOS.borda * borda;
    return { score, partes: { ph, dh, hist, grade, borda } };
  }

  function comparar(fa, fb) {
    let melhor = { score: 0, partes: null };
    for (let i = 0; i < fa.rec.length; i++) for (let j = 0; j < fb.rec.length; j++) {
      if (Math.abs(i - j) > MAX_SALTO_RECORTE) continue;
      const r = pontuarRecorte(fa.rec[i], fb.rec[j]);
      if (r.score > melhor.score) melhor = r;
    }
    return melhor;
  }

  function nivel(score) { return score >= LIMIAR.alta ? 'alta' : score >= LIMIAR.media ? 'media' : 'baixa'; }

  /* Ordena produtos por semelhança (usa a melhor das fotos de referência de cada produto). */
  function ranquear(feat, produtos, maximo) {
    const lista = [];
    for (const p of produtos) {
      const refs = (p.refs || []).filter((r) => r && r.v === VERSAO);
      let best = null;
      for (const r of refs) { const c = comparar(feat, r); if (!best || c.score > best.score) best = c; }
      if (best) lista.push({ produto: p, score: best.score, partes: best.partes, nivel: nivel(best.score) });
    }
    lista.sort((a, b) => b.score - a.score);
    return { todos: lista, candidatos: lista.filter((x) => x.score >= LIMIAR.listar).slice(0, maximo || 3) };
  }

  global.Visao = { _pontuarRecorte: pontuarRecorte, _MAX_SALTO: MAX_SALTO_RECORTE, VERSAO, LIMIAR, PESOS, decodificar, redimensionar, analisar, comparar, ranquear, nivel, larg, alt, paraBlob };
})(typeof self !== 'undefined' ? self : this);
