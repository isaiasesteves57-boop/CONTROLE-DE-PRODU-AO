# Controle de Produção (v2.0.0)

Lançar produção → ver programação atualizada → baixar Excel / gerar PDF no formato da planilha oficial.

## Como publicar no GitHub Pages (substituir os arquivos)
1. Extraia o ZIP. Abra a pasta CONTROLE-DE-PRODUCAO.
2. No repositório do app no GitHub, abra **js/** e **apague `vision.js`** (não é mais usado). Todo o resto será substituído.
3. Clique em **Add file → Upload files** e arraste TUDO que está dentro da pasta (index.html, manifest.json, service-worker.js, LEIAME.md e as pastas css, js, icons, modelo). Confirme com **Commit changes**.
4. Aguarde 1 a 2 minutos. Abra o app e, se aparecer "Nova versão disponível", toque em **ATUALIZAR**.

Seus dados já salvos no aparelho NÃO são apagados na atualização.

## Arquivos importantes
- `modelo/Controle_Producao_Entregas.xlsx`: sua planilha original, sem nenhuma alteração. É o modelo de impressão e a base da programação (quantidades originais).
- Para publicar uma nova versão do app, mude `VERSAO` em `service-worker.js`.
- Nova programação: em **Backup e dados → Usar outra planilha modelo** (mesmo layout da planilha atual). Os lançamentos são mantidos.

## Regra de abatimento (a mesma da planilha)
- Cada material tem controle próprio.
- Para cada data de saída: disponível = produzido até a data − quantidade original das saídas anteriores do mesmo material.
- Na mesma data e material, a divisão entre modelos é proporcional, em peças inteiras (a soma fecha exata).
- Nunca há saldo negativo. Tudo é recalculado a cada lançamento, edição ou exclusão.
