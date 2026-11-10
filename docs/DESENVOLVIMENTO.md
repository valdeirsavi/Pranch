# Desenvolvimento

## Requisitos

- [Node.js](https://nodejs.org) 22 (a versão está em `.nvmrc`; 20.19 ou mais nova também funciona)
- [Git](https://git-scm.com)

## Primeira vez

```bash
git clone https://github.com/valdeirsavi/pranch.git
cd pranch
npm install
npm run test:install   # baixa o navegador usado pelos testes (só uma vez)
```

## Dia a dia

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Versão web em `http://localhost:5173`, recarregando a cada mudança |
| `npm run desktop` | Compila e abre o app de desktop |
| `npm run build` | Compila a versão web em `dist/` |
| `npm run build:artifact` | Gera um único HTML com tudo embutido em `dist-artifact/` (usado para publicar como página) |
| `npm test` | Testes da versão web (compila e serve `dist/` sozinho) |
| `npm run test:desktop` | Teste do app de desktop (rode `npm run build` antes; no Linux sem tela, use `xvfb-run -a`) |
| `npm run dist` | Gera o instalador do sistema atual em `release/` |
| `npm run check` | Compila, testa e audita dependências |

## Estrutura

```
pranch/
├── src/                     código do app (a pasta raiz do Vite)
│   ├── index.html           marcação da interface
│   ├── styles/app.css       estilos e temas claro/escuro
│   ├── js/
│   │   ├── main.js          interface: estado, quadro, ponteiro, teclado, pranchas, exportação
│   │   ├── storage.js       armazenamento local (IndexedDB)
│   │   ├── sanitize.js      validação de arquivos abertos e limites
│   │   └── pdf.js           gerador de PDF sem dependências
│   └── public/favicon.svg
├── electron/main.cjs        processo principal do app de desktop
├── build/icon.png           ícone usado nos instaladores
├── tests/
│   ├── e2e/                 testes da versão web (Playwright)
│   └── desktop/             teste do app de desktop (Playwright + Electron)
├── docs/                    documentação
├── .github/                 CI, release e Dependabot
├── vite.config.js           compilação e política de segurança (CSP)
├── playwright.config.js
└── package.json             dependências, scripts e configuração dos instaladores
```

Veja [ARQUITETURA.md](ARQUITETURA.md) para como as peças se encaixam.

## Lançar uma versão

1. Atualize `version` no `package.json` e registre as mudanças no `CHANGELOG.md`. Faça o commit e envie para a `main`.
2. Dispare a geração dos instaladores, de um destes jeitos:
   - **Pelo site:** no GitHub, abra **Actions → Release → Run workflow → Run workflow**. A versão é lida do `package.json`.
   - **Por tag:** `git tag v0.2.0 && git push origin v0.2.0`
3. O workflow **Release** gera os instaladores para Windows, macOS e Linux e publica tudo numa Release do GitHub, com as somas SHA-256. Leva cerca de 10 minutos.

Cada versão só pode ser publicada uma vez: para lançar de novo, aumente o número no `package.json`.

## Integração contínua

Cada push na `main` e cada pull request rodam o workflow **CI**: instalação limpa, auditoria de dependências (falha em vulnerabilidade alta ou crítica), testes web e teste do app de desktop.

O Dependabot abre pull requests semanais para atualizar dependências e mensais para as ações do GitHub.

## Convenções

- Interface e documentação em português do Brasil.
- Dependências com versão exata no `package.json`; ações do GitHub fixadas pelo commit.
- Todo dado vindo de fora (arquivo aberto) passa por `sanitize.js` antes de entrar no app.
- Nada de `innerHTML` com texto do usuário: use `textContent`.
- O `.npmrc` bloqueia scripts de instalação de pacotes. Se uma dependência nova precisar de um, discuta antes de liberar.
- Toda correção de bug vem com um teste que falhava antes dela.
