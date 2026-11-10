# Segurança

## Modelo

A Pranch é um app de uso pessoal que roda inteiramente no seu computador. Não há contas, servidor, telemetria nem sincronização. Os riscos que importam são:

1. **Arquivos abertos** (`.json`) feitos por outra pessoa, que poderiam tentar executar código, quebrar a interface ou esgotar memória.
2. **Imagens** com conteúdo que não é imagem.
3. **O app de desktop** ganhar acesso indevido ao sistema ou à rede.
4. **Dependências** com vulnerabilidades.

## Proteções

### Dados abertos de fora

- Todo arquivo `.json` passa por `src/js/sanitize.js`. Cada campo é reconstruído a partir de uma lista fechada de tipos, valores e limites; campos desconhecidos são descartados.
- Valores usados em classes CSS (alinhamento, cor, tamanho) só podem ser um dos valores conhecidos.
- Imagens embutidas só são aceitas como `data:` de tipos de imagem conhecidos, em base64, até 64 MB cada. Qualquer outra coisa é ignorada e o usuário é avisado.
- Imagens com mais de 100 megapixels ou 30.000 px de lado são recusadas (evita imagens-bomba).
- Limites: arquivo até 512 MB, 5.000 itens, 10.000 ligações, 200 pontos por seta, 100.000 caracteres por texto.
- Textos, nomes e rótulos são sempre inseridos com `textContent`, nunca como HTML.
- As pranchas do armazenamento local passam pela mesma validação ao abrir o app.

### Página

- **Content Security Policy** na versão compilada: só scripts do próprio app, nenhuma conexão de rede (`connect-src 'none'`), sem objetos, sem formulários, sem `<base>`.
- Fontes embutidas no pacote: o app não busca nada na internet.
- `referrer` desativado.

### App de desktop (Electron)

Segue o [checklist de segurança do Electron](https://www.electronjs.org/docs/latest/tutorial/security):

- `contextIsolation`, `sandbox` e `nodeIntegration: false` na janela; `app.enableSandbox()` em todos os processos
- Sem script de preload: a página não tem nenhuma ponte com o Node.js
- Arquivos servidos pelo protocolo próprio `app://pranch`, com bloqueio de caminhos fora da pasta do app
- Todas as requisições `http`, `https`, `ws` e `wss` são canceladas
- Todas as permissões (câmera, microfone, localização, notificações…) são negadas
- Navegação para fora do app e novas janelas são bloqueadas; o app nunca abre links externos
- `<webview>` proibido
- [Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) no pacote: sem modo Node (`ELECTRON_RUN_AS_NODE`), sem `NODE_OPTIONS`, sem depurador por linha de comando, validação de integridade do `app.asar` e carregamento só a partir dele

O teste `tests/desktop/electron.spec.js` confere que a página não enxerga o Node.js e que a rede está bloqueada.

### Cadeia de dependências

- O app não tem dependências em tempo de execução; tudo no `package.json` é ferramenta de compilação e teste, com versão exata.
- `package-lock.json` versionado; a CI instala com `npm ci`.
- A CI roda `npm audit` e falha em vulnerabilidades altas ou críticas.
- Dependabot atualiza dependências e ações do GitHub.
- Ações do GitHub fixadas pelo commit, não pela tag. Workflows com permissão mínima (`contents: read`); só a etapa que publica a Release tem `contents: write`.

## Limitações conhecidas

- **Instaladores sem assinatura digital.** Windows e macOS mostram aviso na primeira abertura. Para conferir a integridade, compare a soma SHA-256 com o `SHA256SUMS.txt` da Release.
- **`style-src 'unsafe-inline'`.** A interface posiciona itens com estilos inline. Scripts inline continuam proibidos.
- **Dados não criptografados.** As pranchas ficam no disco sem criptografia própria, protegidas apenas pelas permissões da sua conta no sistema.
- **SVG.** Imagens SVG são aceitas, mas exibidas apenas como `<img>`, o que impede que scripts dentro delas rodem.
- **Análise de código (CodeQL).** Não está ativa: em repositórios privados ela exige o GitHub Advanced Security, que é pago.

## Relatar um problema

Abra uma issue privada ou fale diretamente com a autora. Não publique detalhes de uma falha antes de ela ser corrigida.
