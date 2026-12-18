/* ============================================================
   CONTROLE DE PRODUÇÃO — motor.js
   Motor de abatimento (puro, sem tela e sem banco de dados).

   Regra (a mesma da planilha oficial, aba "Controle automatico"):
   1. Cada material tem o seu próprio controle. Materiais nunca se misturam.
   2. Para uma data de saída D, a produção disponível é
        (tudo que foi produzido do material) − (quantidade ORIGINAL de todas as
        saídas anteriores a D do mesmo material).
      Ou seja, a produção atende sempre a entrega mais antiga que ainda tem
      saldo e o excedente passa para a próxima. A data do lançamento serve
      só para o histórico: produção lançada hoje abate entregas de datas passadas
      que ainda estejam pendentes.
   3. Se vários modelos do mesmo material saem na mesma data, a produção
      disponível é dividida proporcionalmente à quantidade original de cada um.
      (A planilha deixa frações; aqui o resultado é arredondado para peças
      inteiras pelo método do maior resto, de modo que a soma fecha exatamente.)
   4. Nunca há saldo negativo: abatido ≤ original, restante ≥ 0.

   Nada é gravado: o abatimento é SEMPRE recalculado a partir da
   programação original + lançamentos. Por isso editar ou excluir uma
   produção recalcula tudo e nunca há desconto duplicado.
   ============================================================ */
(function (global) {
  'use strict';

  /* itens:    [{ id, data:'AAAA-MM-DD', cd, modelo, material, qtd }]
     producao: [{ id, data:'AAAA-MM-DD', material, quantidade }] */
  function calcular(itens, producao) {
    const linhas = itens.map((it) => Object.assign({}, it, { abatido: 0, restante: it.qtd, status: '', detalhe: null }));

    const prodPorMat = new Map();
    (producao || []).forEach((p) => {
      if (!prodPorMat.has(p.material)) prodPorMat.set(p.material, []);
      prodPorMat.get(p.material).push(p);
    });

    const porMat = new Map();
    linhas.forEach((l) => {
      if (!porMat.has(l.material)) porMat.set(l.material, []);
      porMat.get(l.material).push(l);
    });

    porMat.forEach((ls, material) => {
      const prods = prodPorMat.get(material) || [];
      const datas = Array.from(new Set(ls.map((l) => l.data))).sort();
      let anteriores = 0; // soma das quantidades ORIGINAIS das saídas anteriores
      datas.forEach((d) => {
        const grupo = ls.filter((l) => l.data === d);
        const totalGrupo = grupo.reduce((a, l) => a + l.qtd, 0);
        const acumulada = prods.reduce((a, p) => a + p.quantidade, 0); // toda a produção do material, de qualquer data
        const disponivel = Math.max(0, acumulada - anteriores);
        const alocado = Math.min(totalGrupo, disponivel);

        /* divisão proporcional em peças inteiras (maior resto) */
        const parte = grupo.map((l, i) => {
          const bruto = alocado * l.qtd;
          return { l, i, base: totalGrupo ? Math.floor(bruto / totalGrupo) : 0, resto: totalGrupo ? bruto % totalGrupo : 0 };
        });
        let sobra = alocado - parte.reduce((a, x) => a + x.base, 0);
        parte.slice().sort((a, b) => (b.resto - a.resto) || (b.l.qtd - a.l.qtd) || (a.i - b.i)).forEach((x) => {
          if (sobra > 0 && x.resto > 0) { x.base += 1; sobra -= 1; }
        });

        parte.forEach((x) => {
          const l = x.l;
          l.abatido = Math.min(l.qtd, x.base);
          l.restante = Math.max(0, l.qtd - l.abatido);
          l.status = l.restante === 0 ? 'ATENDIDO' : l.abatido > 0 ? 'PARCIAL' : 'PENDENTE';
          l.detalhe = {
            material, data: d, producaoAcumulada: acumulada, anteriores, disponivel,
            totalGrupo, alocado, modelosNoGrupo: grupo.length,
            proporcional: grupo.length > 1 && alocado < totalGrupo
          };
        });
        anteriores += totalGrupo;
      });
    });

    return { linhas, resumo: resumir(linhas, producao || []) };
  }

  function resumir(linhas, producao) {
    const porMaterial = new Map();
    const get = (m) => { if (!porMaterial.has(m)) porMaterial.set(m, { material: m, programado: 0, produzido: 0, abatido: 0, restante: 0, sobra: 0 }); return porMaterial.get(m); };
    linhas.forEach((l) => { const o = get(l.material); o.programado += l.qtd; o.abatido += l.abatido; o.restante += l.restante; });
    producao.forEach((p) => { get(p.material).produzido += p.quantidade; });
    porMaterial.forEach((o) => { o.sobra = o.produzido - o.abatido; });
    const t = { programado: 0, produzido: 0, abatido: 0, restante: 0 };
    porMaterial.forEach((o) => { t.programado += o.programado; t.produzido += o.produzido; t.abatido += o.abatido; t.restante += o.restante; });
    return { porMaterial: Array.from(porMaterial.values()), total: t };
  }

  /* Produção que entra na conta de uma saída (para conferência na tela). */
  function lancamentosConsiderados(producao, material, data) {
    return (producao || []).filter((p) => p.material === material)
      .sort((a, b) => (a.data === b.data ? (a.registradoEm || '').localeCompare(b.registradoEm || '') : a.data.localeCompare(b.data)));
  }

  /* Efeito de um conjunto de lançamentos: quanto abateu a mais. */
  function impacto(itens, producaoAntes, producaoDepois, material) {
    const a = calcular(itens, producaoAntes).resumo.porMaterial.find((m) => m.material === material);
    const b = calcular(itens, producaoDepois).resumo.porMaterial.find((m) => m.material === material);
    return {
      abatidoAntes: a ? a.abatido : 0, abatidoDepois: b ? b.abatido : 0,
      restanteAntes: a ? a.restante : 0, restanteDepois: b ? b.restante : 0,
      sobraDepois: b ? b.sobra : 0
    };
  }

  const Motor = { calcular, resumir, lancamentosConsiderados, impacto };
  if (typeof module !== 'undefined' && module.exports) module.exports = Motor;
  global.Motor = Motor;
})(typeof self !== 'undefined' ? self : this);
