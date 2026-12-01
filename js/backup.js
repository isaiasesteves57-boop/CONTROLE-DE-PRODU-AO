/* MEMÓRIA DE PRODUÇÃO — backup.js : exportar, validar e restaurar (JSON com fotos) */
(function (global) {
  'use strict';
  const FORMATO = 'memoria-de-producao-backup';
  const VERSAO_BACKUP = 1;

  const blobParaDataURL = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const dataURLParaBlob = async (u) => { const r = await fetch(u); return r.blob(); };

  /* Monta o JSON em partes (evita criar uma string gigante). */
  async function exportar(versaoApp) {
    const [prods, lancs, seq] = await Promise.all([DB.todosProdutos(), DB.todosLancamentos(), DB.meta('seq', 0)]);
    prods.sort((a, b) => (a.num || 0) - (b.num || 0));
    const partes = [];
    const unidades = lancs.reduce((a, l) => a + l.quantidade, 0);
    partes.push('{\n"formato":' + JSON.stringify(FORMATO) + ',\n"versao":' + VERSAO_BACKUP + ',\n"app":' + JSON.stringify(versaoApp) +
      ',\n"exportadoEm":' + JSON.stringify(new Date().toISOString()) + ',\n"contadorNum":' + seq +
      ',\n"totais":' + JSON.stringify({ produtos: prods.length, lancamentos: lancs.length, unidades }) + ',\n"produtos":[\n');
    for (let i = 0; i < prods.length; i++) {
      const p = prods[i];
      const foto = await DB.foto(p.id);
      const o = { id: p.id, num: p.num, nome: p.nome, criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm, foto: foto ? await blobParaDataURL(foto) : null };
      partes.push((i ? ',\n' : '') + JSON.stringify(o));
    }
    partes.push('\n],\n"lancamentos":[\n');
    lancs.sort((a, b) => (a.registradoEm || '').localeCompare(b.registradoEm || ''));
    partes.push(lancs.map((l) => JSON.stringify(l)).join(',\n'));
    partes.push('\n]\n}\n');
    const blob = new Blob(partes, { type: 'application/json' });
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const nome = `memoria-de-producao-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.json`;
    return { blob, nome, resumo: { produtos: prods.length, lancamentos: lancs.length, unidades } };
  }

  const ehData = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00'));
  const ehISO = (s) => typeof s === 'string' && !isNaN(new Date(s));

  /* Valida o arquivo ANTES de tocar em qualquer dado. Retorna {ok, erros[], dados?} */
  async function validar(texto) {
    const erros = [];
    let j;
    try { j = JSON.parse(texto); } catch (e) { return { ok: false, erros: ['O arquivo não é um JSON válido (pode estar incompleto ou corrompido).'] }; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, erros: ['Estrutura do arquivo inválida.'] };
    if (j.formato !== FORMATO) return { ok: false, erros: ['Este arquivo não é um backup da Memória de Produção.'] };
    if (typeof j.versao !== 'number' || j.versao > VERSAO_BACKUP) return { ok: false, erros: ['Versão de backup não reconhecida. Atualize o aplicativo e tente de novo.'] };
    if (!Array.isArray(j.produtos) || !Array.isArray(j.lancamentos)) return { ok: false, erros: ['O backup não contém as listas de produtos e lançamentos.'] };
    const ids = new Set(), idsL = new Set();
    j.produtos.forEach((p, i) => {
      const r = `Produto ${i + 1}`;
      if (!p || typeof p.id !== 'string' || !p.id) erros.push(`${r}: identificador ausente.`);
      else if (ids.has(p.id)) erros.push(`${r}: identificador repetido.`); else ids.add(p.id);
      if (typeof p.nome !== 'string') erros.push(`${r}: nome inválido.`);
      if (!p || typeof p.foto !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(p.foto)) erros.push(`${r}: fotografia ausente ou inválida.`);
      if (p && !ehISO(p.criadoEm)) erros.push(`${r}: data de criação inválida.`);
    });
    let unidades = 0;
    j.lancamentos.forEach((l, i) => {
      const r = `Lançamento ${i + 1}`;
      if (!l || typeof l.id !== 'string' || !l.id) erros.push(`${r}: identificador ausente.`);
      else if (idsL.has(l.id)) erros.push(`${r}: identificador repetido.`); else idsL.add(l.id);
      if (!l || !ids.has(l.produtoId)) erros.push(`${r}: refere-se a um produto que não existe no backup.`);
      if (!l || !Number.isInteger(l.quantidade) || l.quantidade < 1 || l.quantidade > 999999999) erros.push(`${r}: quantidade inválida.`);
      else unidades += l.quantidade;
      if (!l || !ehData(l.data)) erros.push(`${r}: data inválida.`);
      if (!l || !ehISO(l.registradoEm)) erros.push(`${r}: horário de registro inválido.`);
    });
    if (j.totais) {
      if (j.totais.produtos !== j.produtos.length || j.totais.lancamentos !== j.lancamentos.length || j.totais.unidades !== unidades)
        erros.push('Os totais gravados no arquivo não conferem com o conteúdo (arquivo possivelmente truncado ou alterado).');
    }
    if (erros.length) return { ok: false, erros: erros.slice(0, 8).concat(erros.length > 8 ? [`… e mais ${erros.length - 8} problema(s).`] : []) };
    return { ok: true, erros: [], bruto: j, resumo: { produtos: j.produtos.length, lancamentos: j.lancamentos.length, unidades, exportadoEm: j.exportadoEm || null } };
  }

  /* Converte o JSON validado em objetos prontos para o banco (decodifica fotos e recalcula as características visuais). */
  async function preparar(j, aoProgredir) {
    const produtos = [];
    for (let i = 0; i < j.produtos.length; i++) {
      const p = j.produtos[i];
      const fotoBlob = await dataURLParaBlob(p.foto);
      const bmp = await Visao.decodificar(fotoBlob);
      const thumbBlob = await Visao.redimensionar(bmp, 360, 0.8);
      const feat = await Visao.analisar(bmp);
      if (bmp.close) bmp.close();
      produtos.push({ id: p.id, num: Number.isInteger(p.num) ? p.num : 0, nome: p.nome, criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm || p.criadoEm, fotoBlob, thumbBlob, refs: [feat] });
      if (aoProgredir) aoProgredir(i + 1, j.produtos.length);
    }
    const lancamentos = j.lancamentos.map((l) => ({ id: l.id, produtoId: l.produtoId, quantidade: l.quantidade, data: l.data, registradoEm: l.registradoEm }));
    return { produtos, lancamentos, seq: j.contadorNum || 0 };
  }

  global.Backup = { exportar, validar, preparar };
})(typeof self !== 'undefined' ? self : this);
