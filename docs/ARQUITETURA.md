# Arquitetura

A Pranch é uma aplicação web estática, sem servidor e sem dependências em tempo de execução. A mesma compilação roda de três jeitos:

| Modo | Como é servida | Onde guarda os dados |
| --- | --- | --- |
| Desktop (Electron) | protocolo próprio `app://pranch`, a partir de `dist/` dentro do pacote | IndexedDB na pasta de dados do app |
| Web local | `npm run dev` ou `npm run preview` | IndexedDB do navegador, por endereço |
| Página única | `npm run build:artifact`, um HTML com tudo embutido | IndexedDB do navegador |

## Modelo de dados

Uma **prancha** é:

```js
{
  id, name, updated,
  view:  { x, y, k },          // posição e zoom da tela
  items: [Item],
  links: [Link],
}
```

**Item de imagem:** `{ id, type: 'image', blob, x, y, w, ratio, z }`. A altura é `w / ratio`. O arquivo da imagem fica na loja `blobs`, indexado por `blob`.

**Item de texto:** `{ id, type: 'text', text, x, y, w, z, kind, size, fill, align, fs?, h?, sc? }`

- `kind`: `texto` (escrito) ou `trecho` (colado)
- `fs`: tamanho da fonte em px; `h`: altura fixa da caixa quando redimensionada; `sc: false` desliga o ajuste do texto à caixa

**Ligação:** `{ id, from, to, fp?, tp?, pts?, smooth?, arrow, label, sw }`

- `from`/`to`: ids de itens; quando `null`, a ponta é livre e a posição está em `fp`/`tp`
- `pts`: pontos intermediários; `smooth` desenha uma curva Catmull-Rom passando por eles
- `sw`: espessura da linha

Coordenadas estão no espaço do quadro (independentes do zoom).

## Armazenamento (`storage.js`)

IndexedDB com três lojas: `boards`, `blobs` e `meta` (qual prancha estava aberta). O salvamento é agendado 400 ms depois da última mudança, e também acontece ao trocar de prancha, esconder a janela ou fechar. Ao abrir, imagens que nenhuma prancha usa são apagadas.

## Interface (`main.js`)

O arquivo é dividido em seções marcadas por comentários `/* ---------- Nome ---------- */`:

- **Vista:** transformação do quadro (`translate` + `scale`), zoom ancorado no cursor, animação de zoom e enquadramento, inércia ao arrastar
- **Itens:** criação e atualização dos elementos DOM de cada item
- **Ligações:** geometria (`geom`, `segs`, `pathD`), desenho em SVG e pontos de ajuste numa camada separada (`#hsvg`)
- **Histórico e salvamento:** pilha de desfazer guardando instantâneos em JSON (até 80)
- **Redimensionar:** imagens mantêm a proporção; textos ajustam a fonte à caixa (`fitFont`, busca binária)
- **Ponteiro:** um único `pointerdown` decide o tipo de arrasto (`pan`, `move`, `resize`, `link`, `lend`, `lpt`, `lbody`, `marquee`); o movimento é processado uma vez por quadro de animação
- **Exportar:** a prancha é redesenhada num `<canvas>` a partir dos dados, não capturada da tela; o PDF embute o JPEG desse canvas (`pdf.js`)

Camadas dentro do quadro, de baixo para cima: itens (cada um com seu `z`), setas (`#links`), rótulos, pontos de ajuste (`#hsvg`).

## App de desktop (`electron/main.cjs`)

Uma janela, uma instância. A página não tem acesso ao Node.js nem ao sistema de arquivos: abrir e salvar arquivos usa os diálogos padrão do navegador embutido. Detalhes em [SECURITY.md](../SECURITY.md).

## Exportação para página única

`npm run build:artifact` usa `vite-plugin-singlefile` para embutir JS, CSS e fontes num HTML só. Esse modo não aplica a CSP por meta tag, porque o script fica embutido na página; quem hospeda a página aplica a própria política.
