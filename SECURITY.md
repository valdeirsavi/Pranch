# Segurança

## Modelo

A Pranch é um app de uso pessoal que roda inteiramente no seu computador. Não há contas, servidor, telemetria nem sincronização. Os riscos que importam são:

1. **Arquivos abertos** (`.json`) feitos por outra pessoa, que poderiam tentar executar código, quebrar a interface ou esgotar memória.
2. **Imagens** com conteúdo que não é imagem.
3. **O app de desktop** ganhar acesso indevido ao sistema ou à rede.
4. **Dependências** com vulnerabilidades ou **pacotes maliciosos** publicados no npm.
5. **Instaladores** adulterados entre a geração e o download.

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
- Arquivos servidos pelo protocolo próprio `app://pranch`, só por GET, com bloqueio de caminhos fora da pasta do app e de caminhos malformados
- Toda resposta desse protocolo leva a CSP como cabeçalho, além de `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy`
- Downloads só são aceitos quando gerados pelo próprio app (`blob:app://pranch/…`); o sistema pergunta onde salvar
- Ferramentas de desenvolvedor desativadas no app instalado
- Todas as requisições `http`, `https`, `ws` e `wss` são canceladas
- Todas as permissões (câmera, microfone, localização, notificações…) são negadas
- Navegação para fora do app e novas janelas são bloqueadas; o app nunca abre links externos
- `<webview>` proibido
- [Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) no pacote: sem modo Node (`ELECTRON_RUN_AS_NODE`), sem `NODE_OPTIONS`, sem depurador por linha de comando, validação de integridade do `app.asar`, carregamento só a partir dele e sem privilégios extras para `file://`

O teste `tests/desktop/electron.spec.js` confere que a página não enxerga o Node.js, que a rede está bloqueada (inclusive para o próprio app), os cabeçalhos de segurança, o bloqueio de caminhos fora do app e o download.

### Cadeia de dependências e software malicioso

O caminho mais comum para malware entrar num projeto JavaScript é um pacote do npm adulterado ou recém-publicado por alguém mal-intencionado, que executa código durante a instalação. Defesas:

- **Nenhuma dependência no app em si.** Tudo no `package.json` é ferramenta de compilação e teste. O que o usuário instala contém só o código da Pranch, as fontes e o Electron.
- **Scripts de instalação bloqueados** (`.npmrc`: `ignore-scripts=true`). `npm install` não executa código de nenhum pacote. O Electron baixa o próprio binário na primeira execução e confere a soma SHA-256 dele com a lista que vem dentro do pacote.
- **Lockfile conferido:** todos os pacotes vêm de `registry.npmjs.org` e têm hash de integridade (`package-lock.json` versionado; a CI instala com `npm ci`, que recusa qualquer divergência).
- **Assinaturas do registro:** a CI e a geração de instaladores rodam `npm audit signatures`, que confere as assinaturas do npm e a procedência dos pacotes que a publicam.
- **Vulnerabilidades conhecidas:** `npm audit` falha em gravidade alta ou crítica. Dependências transitivas vulneráveis são forçadas para a versão corrigida em `overrides`.
- **Atualizações com espera:** o Dependabot só propõe uma versão depois de 7 dias de publicada (30 para versões principais). A maioria dos pacotes maliciosos é detectada e removida do npm nesse intervalo.
- **Versões exatas** (`save-exact`), nunca intervalos.
- **Análise estática:** ESLint, inclusive as regras que proíbem `eval` e equivalentes.

### Workflows e instaladores

- Ações do GitHub fixadas pelo commit, não pela tag; Dependabot as atualiza.
- Permissão mínima (`contents: read`); só a etapa que publica a Release tem `contents: write`. Nenhum valor externo é interpolado direto em comandos.
- A geração de instaladores só roda a partir da `main` ou de uma tag de versão, e só depois de passar por todas as verificações da CI (assinaturas, auditoria, lint, testes web e desktop).
- Os instaladores são gerados nas máquinas do GitHub a partir do código do repositório, nunca num computador pessoal, e publicados com `SHA256SUMS.txt`. O GitHub também mostra a soma de cada arquivo na página da Release; as duas devem bater.
- Ações do GitHub fixadas pelo commit, não pela tag. Workflows com permissão mínima (`contents: read`); só a etapa que publica a Release tem `contents: write`.

## Limitações conhecidas

- **Instaladores sem assinatura digital.** Windows e macOS mostram aviso na primeira abertura. Para conferir a integridade, compare a soma SHA-256 com o `SHA256SUMS.txt` da Release.
- **`style-src 'unsafe-inline'`.** A interface posiciona itens com estilos inline. Scripts inline continuam proibidos.
- **Dados não criptografados.** As pranchas ficam no disco sem criptografia própria, protegidas apenas pelas permissões da sua conta no sistema.
- **SVG.** Imagens SVG são aceitas, mas exibidas apenas como `<img>`, o que impede que scripts dentro delas rodem.
- **Análise de código (CodeQL), alertas do Dependabot e proteção do ramo `main`.** Não estão ativos: em repositórios privados exigem planos pagos do GitHub. As verificações da CI cobrem parte disso.
- **Atestados de procedência (artifact attestations).** Também exigem plano pago em repositórios privados.

## Relatar um problema

Abra uma issue privada ou fale diretamente com a autora. Não publique detalhes de uma falha antes de ela ser corrigida.
