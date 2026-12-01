/* ============================================================
   MEMÓRIA DE PRODUÇÃO — db.js
   Armazenamento local com IndexedDB (somente neste aparelho).

   Lojas:
     produtos    { id, num, nome, criadoEm, atualizadoEm, thumb(Blob), refs[], visaoVersao }
     fotos       { id (= id do produto), blob }          foto principal (maior)
     lancamentos { id, produtoId, quantidade, data, registradoEm }
     meta        { chave, valor }

   O total de um produto NUNCA é guardado: é sempre calculado
   somando os lançamentos.
   ============================================================ */
(function (global) {
  'use strict';

  const NOME_BANCO = 'memoria-de-producao';
  const VERSAO_BANCO = 1;
  let _db = null;

  function abrir() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('IndexedDB não está disponível neste navegador.'));
      const req = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('produtos')) db.createObjectStore('produtos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('fotos')) db.createObjectStore('fotos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('lancamentos')) {
          const s = db.createObjectStore('lancamentos', { keyPath: 'id' });
          s.createIndex('produtoId', 'produtoId', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'chave' });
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

  /* Executa fn(stores) dentro de UMA transação. Tudo grava ou nada grava. */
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

  async function proximoNum(s) {
    const r = await rq(s.meta.get('seq'));
    const n = (r ? r.valor : 0) + 1;
    s.meta.put({ chave: 'seq', valor: n });
    return n;
  }

  const DB = {
    abrir, novoId,

    /* ---------- leitura ---------- */
    todosProdutos: async () => { const db = await abrir(); return rq(db.transaction('produtos').objectStore('produtos').getAll()); },
    produto: async (id) => { const db = await abrir(); return rq(db.transaction('produtos').objectStore('produtos').get(id)); },
    foto: async (id) => { const db = await abrir(); const r = await rq(db.transaction('fotos').objectStore('fotos').get(id)); return r ? r.blob : null; },
    todosLancamentos: async () => { const db = await abrir(); return rq(db.transaction('lancamentos').objectStore('lancamentos').getAll()); },
    lancamentosDoProduto: async (id) => {
      const db = await abrir();
      return rq(db.transaction('lancamentos').objectStore('lancamentos').index('produtoId').getAll(id));
    },
    meta: async (chave, padrao) => { const db = await abrir(); const r = await rq(db.transaction('meta').objectStore('meta').get(chave)); return r ? r.valor : padrao; },
    setMeta: (chave, valor) => transacao(['meta'], 'readwrite', (s) => { s.meta.put({ chave, valor }); }),

    /* Totais sempre calculados a partir dos lançamentos. */
    async resumo() {
      const [p, l] = await Promise.all([DB.todosProdutos(), DB.todosLancamentos()]);
      return { produtos: p.length, lancamentos: l.length, unidades: l.reduce((a, x) => a + x.quantidade, 0) };
    },

    /* ---------- escrita ---------- */
    async _marcarAlteracao(s) {
      const r = await rq(s.meta.get('alteracoes'));
      s.meta.put({ chave: 'alteracoes', valor: (r ? r.valor : 0) + 1 });
    },

    /* Produto novo + foto + primeiro lançamento, tudo numa transação. */
    criarProduto({ nome, fotoBlob, thumbBlob, features, quantidade, data }) {
      return transacao(['produtos', 'fotos', 'lancamentos', 'meta'], 'readwrite', async (s) => {
        const agora = new Date().toISOString();
        const num = await proximoNum(s);
        const id = novoId();
        const produto = {
          id, num, nome: (nome || '').trim(), criadoEm: agora, atualizadoEm: agora,
          thumb: thumbBlob, refs: [features], visaoVersao: features.v
        };
        const lanc = { id: novoId(), produtoId: id, quantidade, data, registradoEm: agora };
        s.produtos.put(produto);
        s.fotos.put({ id, blob: fotoBlob });
        s.lancamentos.put(lanc);
        await DB._marcarAlteracao(s);
        return { produto, lancamento: lanc };
      });
    },

    /* Novo lançamento. Nunca altera nem apaga os anteriores. */
    adicionarLancamento({ produtoId, quantidade, data, features }) {
      return transacao(['produtos', 'lancamentos', 'meta'], 'readwrite', async (s) => {
        const p = await rq(s.produtos.get(produtoId));
        if (!p) throw new Error('Produto não encontrado.');
        const agora = new Date().toISOString();
        const lanc = { id: novoId(), produtoId, quantidade, data, registradoEm: agora };
        s.lancamentos.put(lanc);
        if (features) { /* nova foto confirmada pelo usuário: melhora reconhecimentos futuros */
          p.refs = (p.refs || []).concat([features]);
          if (p.refs.length > 6) p.refs = [p.refs[0]].concat(p.refs.slice(-5));
          p.atualizadoEm = agora;
          s.produtos.put(p);
        }
        await DB._marcarAlteracao(s);
        return lanc;
      });
    },

    atualizarLancamento(id, { quantidade, data }) {
      return transacao(['lancamentos', 'meta'], 'readwrite', async (s) => {
        const l = await rq(s.lancamentos.get(id));
        if (!l) throw new Error('Lançamento não encontrado.');
        l.quantidade = quantidade; l.data = data; l.editadoEm = new Date().toISOString();
        s.lancamentos.put(l);
        await DB._marcarAlteracao(s);
      });
    },

    excluirLancamento(id) {
      return transacao(['lancamentos', 'meta'], 'readwrite', async (s) => {
        s.lancamentos.delete(id);
        await DB._marcarAlteracao(s);
      });
    },

    renomearProduto(id, nome) {
      return transacao(['produtos', 'meta'], 'readwrite', async (s) => {
        const p = await rq(s.produtos.get(id));
        if (!p) throw new Error('Produto não encontrado.');
        p.nome = (nome || '').trim(); p.atualizadoEm = new Date().toISOString();
        s.produtos.put(p);
        await DB._marcarAlteracao(s);
      });
    },

    /* Excluir produto = produto + foto + todos os lançamentos (atômico). */
    excluirProduto(id) {
      return transacao(['produtos', 'fotos', 'lancamentos', 'meta'], 'readwrite', async (s) => {
        const ids = await rq(s.lancamentos.index('produtoId').getAllKeys(id));
        ids.forEach((k) => s.lancamentos.delete(k));
        s.fotos.delete(id);
        s.produtos.delete(id);
        await DB._marcarAlteracao(s);
      });
    },

    /* Atualiza só as características visuais (após mudança do algoritmo ou restauração). */
    salvarRefs(id, refs) {
      return transacao(['produtos'], 'readwrite', async (s) => {
        const p = await rq(s.produtos.get(id));
        if (!p) return;
        p.refs = refs; p.visaoVersao = refs[0] ? refs[0].v : 0;
        s.produtos.put(p);
      });
    },

    /* ---------- restauração ----------
       dados = { produtos:[{...,fotoBlob,thumbBlob,refs}], lancamentos:[...], seq }
       Tudo numa única transação: se falhar, nada é alterado. */
    substituirTudo(dados) {
      return transacao(['produtos', 'fotos', 'lancamentos', 'meta'], 'readwrite', async (s) => {
        s.produtos.clear(); s.fotos.clear(); s.lancamentos.clear();
        dados.produtos.forEach((p) => {
          s.produtos.put({ id: p.id, num: p.num, nome: p.nome, criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm, thumb: p.thumbBlob, refs: p.refs, visaoVersao: p.refs[0] ? p.refs[0].v : 0 });
          s.fotos.put({ id: p.id, blob: p.fotoBlob });
        });
        dados.lancamentos.forEach((l) => s.lancamentos.put(l));
        const maxNum = dados.produtos.reduce((a, p) => Math.max(a, p.num || 0), 0);
        s.meta.put({ chave: 'seq', valor: Math.max(dados.seq || 0, maxNum) });
        s.meta.put({ chave: 'alteracoes', valor: 0 });
        return { produtos: dados.produtos.length, lancamentos: dados.lancamentos.length };
      });
    },

    /* Mescla: só ADICIONA o que ainda não existe (por id). Nada é apagado nem sobrescrito. */
    mesclar(dados) {
      return transacao(['produtos', 'fotos', 'lancamentos', 'meta'], 'readwrite', async (s) => {
        const locais = await rq(s.produtos.getAll());
        const idsProd = new Set(locais.map((p) => p.id));
        const nums = new Set(locais.map((p) => p.num));
        const idsLanc = new Set(await rq(s.lancamentos.getAllKeys()));
        const seqR = await rq(s.meta.get('seq'));
        let seq = Math.max(seqR ? seqR.valor : 0, ...locais.map((p) => p.num || 0), dados.seq || 0);
        let novosProd = 0, novosLanc = 0, ignProd = 0, ignLanc = 0;
        const agora = new Date().toISOString();
        for (const p of dados.produtos) {
          if (idsProd.has(p.id)) { ignProd++; continue; }
          let num = p.num;
          if (!num || nums.has(num)) num = ++seq;
          nums.add(num);
          s.produtos.put({ id: p.id, num, nome: p.nome, criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm || agora, thumb: p.thumbBlob, refs: p.refs, visaoVersao: p.refs[0] ? p.refs[0].v : 0 });
          s.fotos.put({ id: p.id, blob: p.fotoBlob });
          idsProd.add(p.id); novosProd++;
        }
        for (const l of dados.lancamentos) {
          if (idsLanc.has(l.id)) { ignLanc++; continue; }
          if (!idsProd.has(l.produtoId)) continue; /* já validado; segurança extra */
          s.lancamentos.put(l); idsLanc.add(l.id); novosLanc++;
        }
        s.meta.put({ chave: 'seq', valor: seq });
        const alt = await rq(s.meta.get('alteracoes'));
        s.meta.put({ chave: 'alteracoes', valor: (alt ? alt.valor : 0) + 1 });
        return { novosProd, novosLanc, ignProd, ignLanc };
      });
    }
  };

  global.DB = DB;
})(typeof self !== 'undefined' ? self : this);
