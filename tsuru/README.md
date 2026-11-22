# Tsuru em 3D

Tutorial interativo do tsuru (grou de origami) em 12 passos. Todos os modelos 3D são gerados por código com [three.js](https://threejs.org/): nenhum arquivo de modelo é desenhado à mão.

Abra `index.html` no navegador. O three.js vem da CDN jsDelivr, então é preciso estar online.

## O que tem aqui

| Arquivo | O que é |
| --- | --- |
| `index.html` | O tutorial completo: geometria, animação e interface num arquivo só |
| `modelos/passo-XX-*.glb` | Modelo final de cada passo, para usar em Blender, Unity, sites etc. |
| `tools/export-glb.mjs` | Gera de novo os `.glb` a partir do código |
| `tools/shots.mjs` | Tira screenshots de cada passo, para conferir visualmente |

## Como a geometria funciona

- O papel é um quadrado 2 × 2 no plano `(u, v)`, ou seja, 2 unidades = 15 cm. No modelo, `x = u`, `y = altura das camadas` e `z = -v`.
- Cada face é um polígono 3D. Cada passo é uma função `build(t)` que, para `t` de 0 a 1, devolve as faces naquele instante.
- **Dobras simples** (vale): `foldPts()` gira a aba em torno da dobradiça (fórmula de Rodrigues). Cada camada fica a uma altura `h × D`, e a aba dobrada inverte a ordem das camadas.
- **Base preliminar**: o vértice central tem grau 8 (4 vincos vale, 4 montanha). Os vincos vale descem com ângulo polar β, e o ângulo α dos vincos montanha sai da restrição de 45° entre vincos vizinhos. Assim os 8 triângulos continuam rígidos durante todo o recolhimento.
- **Dobra pétala**: a pétala gira na dobradiça horizontal, a camada de baixo gira no vinco da pipa, e a aba intermediária acompanha as duas.
- **Dobras invertidas internas** (pescoço, cauda, cabeça): `animReflect()` gira a ponta em torno da linha de dobra. Ela termina refletida no plano, e as camadas se abrem durante o movimento.
- Frente e verso são simétricos: cada passo calcula a metade direita de um lado e espelha (`mirrorX`, `mirrorY`).
- As linhas tracejadas seguem a notação Yoshizawa–Randlett: tracejado para dobra vale, traço-ponto-ponto para dobra montanha.

## Gerar os modelos de novo

```bash
npm i playwright            # ou use um Playwright já instalado
node tools/export-glb.mjs   # grava em modelos/
```

Se a jsDelivr estiver bloqueada na sua rede, instale `three@0.160.0` localmente e rode com `LOCAL_THREE=/caminho/node_modules/three`.
