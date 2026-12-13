/* ============================================================
   CONTROLE DE PRODUÇÃO — db.js
   Armazenamento local com IndexedDB (somente neste aparelho).
   Aproveita o MESMO banco do aplicativo anterior ("memoria-de-producao"),
   que passa da versão 1 para a 2 APENAS ACRESCENTANDO lojas novas.
   As lojas antigas (produtos, fotos, lancamentos) não são tocadas nem apagadas.

   Lojas novas:
     producao  { id, data 'AAAA-MM-DD', material, quantidade, registradoEm, editadoEm? }
     modelo    { chave:'ativo', nome, bytes(ArrayBuffer), importadoEm }   (só se o usuário trocar a planilha modelo)
     meta      { chave, valor }                                          (já existia)

   Abatimentos e totais NUNCA são guardados: são sempre recalculados
   a partir da programação original + lançamentos de produção.
   ============================================================ */
(function (global) {
  'use strict';

  const NOME_BANCO = 'memoria-de-producao';
  const VERSAO_BANCO = 2;
  let _db = null;

  function abrir() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('IndexedDB não está disponível neste navegador.'));
      const req = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
      req.onupgradeneeded = () => {
        const db = req.result;
        /* lojas antigas: só são criadas se o banco for novo e NUNCA são apagadas */
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'chave' });
        if (!db.objectStoreNames.contains('producao')) {
          const s = db.createObjectStore('producao', { keyPath: 'id' });
          s.createIndex('material', 'material', { unique: false });
          s.createIndex('data', 'data', { unique: false });
        }
        if (!db.objectStoreNames.contains('modelo')) db.createObjectStore('modelo', { keyPath: 'chave' });
      };
      req.onsuccess = () => {
        _db = req.result;
        _db.onversionchange = () => { _db.close(); _db = null; };
        resolve(_db);
      };
      req.onerror = () => reject(req.error || new Error('Falha ao abrir o banco de dados.'));
      req.onblocked = () => reject(new Error('Banco bloqueado por outra aba aberta. Feche as outras abas do aplicativo.'));
    });
  }

  const rq = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

  /* Tudo grava ou nada grava. */
  async function transacao(lojas, modo, fn) {
    const db = await abrir();
    return new Promise((resolve, reject) => {
      const t = db.transaction(lojas, modo);
      const s = {};
      lojas.forEach((n) => { s[n] = t.objectStore(n); });
      let saida;
      t.oncomplete = () => resolve(saida);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Operação cancelada pelo banco de dados.'));
      Promise.resolve(fn(s, t)).then((v) => { saida = v; }).catch((e) => { try { t.abort(); } catch (_) {} reject(e); });
    });
  }

  function novoId() {
    if (global.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  const DB = {
    abrir, novoId,

    /* ---------- leitura ---------- */
    todasProducoes: async () => { const db = await abrir(); return rq(db.transaction('producao').objectStore('producao').getAll()); },
    meta: async (chave, padrao) => { const db = await abrir(); const r = await rq(db.transaction('meta').objectStore('meta').get(chave)); return r ? r.valor : padrao; },
    setMeta: (chave, valor) => transacao(['meta'], 'readwrite', (s) => { s.meta.put({ chave, valor }); }),
    modeloAtivo: async () => { const db = await abrir(); return rq(db.transaction('modelo').objectStore('modelo').get('ativo')); },

    /* dados do aplicativo antigo (fotos): só informativo; continuam guardados */
    async contarLegado() {
      const db = await abrir();
      if (!db.objectStoreNames.contains('produtos')) return 0;
      return rq(db.transaction('produtos').objectStore('produtos').count());
    },

    /* ---------- escrita ---------- */
    async _marcarAlteracao(s) {
      const r = await rq(s.meta.get('cp_alteracoes'));
      s.meta.put({ chave: 'cp_alteracoes', valor: (r ? r.valor : 0) + 1 });
    },

    adicionarProducao({ data, material, quantidade }) {
      return transacao(['producao', 'meta'], 'readwrite', async (s) => {
        const p = { id: novoId(), data, material, quantidade, registradoEm: new Date().toISOString() };
        s.producao.put(p);
        await DB._marcarAlteracao(s);
        return p;
      });
    },

    atualizarProducao(id, { data, material, quantidade }) {
      return transacao(['producao', 'meta'], 'readwrite', async (s) => {
        const p = await rq(s.producao.get(id));
        if (!p) throw new Error('Lançamento não encontrado.');
        p.data = data; p.material = material; p.quantidade = quantidade; p.editadoEm = new Date().toISOString();
        s.producao.put(p);
        await DB._marcarAlteracao(s);
        return p;
      });
    },

    excluirProducao(id) {
      return transacao(['producao', 'meta'], 'readwrite', async (s) => {
        s.producao.delete(id);
        await DB._marcarAlteracao(s);
      });
    },

    salvarModelo(obj) { return transacao(['modelo', 'meta'], 'readwrite', async (s) => { s.modelo.put(Object.assign({ chave: 'ativo' }, obj)); await DB._marcarAlteracao(s); }); },
    removerModelo() { return transacao(['modelo', 'meta'], 'readwrite', async (s) => { s.modelo.delete('ativo'); await DB._marcarAlteracao(s); }); },

    /* ---------- restauração (tudo numa única transação) ---------- */
    substituirTudo({ producao, modelo }) {
      return transacao(['producao', 'modelo', 'meta'], 'readwrite', async (s) => {
        s.producao.clear();
        producao.forEach((p) => s.producao.put(p));
        s.modelo.clear();
        if (modelo) s.modelo.put(Object.assign({ chave: 'ativo' }, modelo));
        s.meta.put({ chave: 'cp_alteracoes', valor: 0 });
        return { lancamentos: producao.length };
      });
    },

    /* Mescla: só ACRESCENTA o que ainda não existe (por id). Nada é apagado nem sobrescrito. */
    mesclar({ producao }) {
      return transacao(['producao', 'meta'], 'readwrite', async (s) => {
        const ids = new Set(await rq(s.producao.getAllKeys()));
        let novos = 0, ignorados = 0;
        for (const p of producao) {
          if (ids.has(p.id)) { ignorados++; continue; }
          s.producao.put(p); ids.add(p.id); novos++;
        }
        await DB._marcarAlteracao(s);
        return { novos, ignorados };
      });
    }
  };

  global.DB = DB;
})(typeof self !== 'undefined' ? self : this);
