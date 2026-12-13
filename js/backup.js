/* CONTROLE DE PRODUÇÃO — backup.js : exportar, validar e restaurar (arquivo JSON) */
(function (global) {
  'use strict';
  const FORMATO = 'controle-producao-backup';
  const VERSAO_BACKUP = 1;

  const bytesParaB64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const b64ParaBytes = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

  async function exportar(versaoApp) {
    const [prods, modelo] = await Promise.all([DB.todasProducoes(), DB.modeloAtivo()]);
    prods.sort((a, b) => (a.registradoEm || '').localeCompare(b.registradoEm || ''));
    const unidades = prods.reduce((a, p) => a + p.quantidade, 0);
    const o = {
      formato: FORMATO, versao: VERSAO_BACKUP, app: versaoApp, exportadoEm: new Date().toISOString(),
      totais: { lancamentos: prods.length, unidades },
      producao: prods,
      modelo: modelo ? { nome: modelo.nome, importadoEm: modelo.importadoEm, base64: bytesParaB64(modelo.bytes) } : null
    };
    const blob = new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' });
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const nome = `controle-de-producao-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.json`;
    return { blob, nome, resumo: o.totais };
  }

  const ehData = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00'));
  const ehISO = (s) => typeof s === 'string' && !isNaN(new Date(s));

  /* Valida o arquivo ANTES de tocar em qualquer dado. */
  async function validar(texto, materiaisConhecidos) {
    const erros = [];
    let j;
    try { j = JSON.parse(texto); } catch (e) { return { ok: false, erros: ['O arquivo não é um JSON válido (pode estar incompleto ou corrompido).'] }; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, erros: ['Estrutura do arquivo inválida.'] };
    if (j.formato === 'memoria-de-producao-backup') return { ok: false, erros: ['Este é um backup do aplicativo antigo (fotos). Ele não é usado no Controle de Produção.'] };
    if (j.formato !== FORMATO) return { ok: false, erros: ['Este arquivo não é um backup do Controle de Produção.'] };
    if (typeof j.versao !== 'number' || j.versao > VERSAO_BACKUP) return { ok: false, erros: ['Versão de backup não reconhecida. Atualize o aplicativo e tente de novo.'] };
    if (!Array.isArray(j.producao)) return { ok: false, erros: ['O backup não contém a lista de lançamentos.'] };
    const ids = new Set(); let unidades = 0;
    j.producao.forEach((l, i) => {
      const r = `Lançamento ${i + 1}`;
      if (!l || typeof l.id !== 'string' || !l.id) erros.push(`${r}: identificador ausente.`);
      else if (ids.has(l.id)) erros.push(`${r}: identificador repetido.`); else ids.add(l.id);
      if (!l || typeof l.material !== 'string' || !l.material.trim()) erros.push(`${r}: material ausente.`);
      if (!l || !Number.isInteger(l.quantidade) || l.quantidade < 1 || l.quantidade > 999999999) erros.push(`${r}: quantidade inválida.`);
      else unidades += l.quantidade;
      if (!l || !ehData(l.data)) erros.push(`${r}: data inválida.`);
      if (!l || !ehISO(l.registradoEm)) erros.push(`${r}: horário de registro inválido.`);
    });
    if (j.totais && (j.totais.lancamentos !== j.producao.length || j.totais.unidades !== unidades))
      erros.push('Os totais gravados no arquivo não conferem com o conteúdo (arquivo possivelmente truncado ou alterado).');
    if (j.modelo && (typeof j.modelo.base64 !== 'string' || !j.modelo.base64)) erros.push('A planilha modelo gravada no backup está ilegível.');
    if (erros.length) return { ok: false, erros: erros.slice(0, 8).concat(erros.length > 8 ? [`… e mais ${erros.length - 8} problema(s).`] : []) };
    const desconhecidos = materiaisConhecidos ? Array.from(new Set(j.producao.map((l) => l.material))).filter((m) => !materiaisConhecidos.includes(m)) : [];
    return { ok: true, erros: [], bruto: j, desconhecidos, resumo: { lancamentos: j.producao.length, unidades, exportadoEm: j.exportadoEm || null, temModelo: !!j.modelo } };
  }

  function preparar(j) {
    const producao = j.producao.map((l) => ({ id: l.id, data: l.data, material: l.material, quantidade: l.quantidade, registradoEm: l.registradoEm, editadoEm: l.editadoEm }));
    const modelo = j.modelo ? { nome: j.modelo.nome, importadoEm: j.modelo.importadoEm, bytes: b64ParaBytes(j.modelo.base64) } : null;
    return { producao, modelo };
  }

  global.Backup = { exportar, validar, preparar };
})(typeof self !== 'undefined' ? self : this);
