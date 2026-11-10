# Histórico de versões

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.1.1] - 2026-11-10

### Corrigido

- O botão **Rótulo** não funcionava em setas que ainda não tinham rótulo (encontrado pelo novo teste de estresse)
- Ordem de inicialização do app de desktop: a trava de janela única era criada antes de definir a pasta de dados

### Segurança

- Bloqueio de scripts de instalação de pacotes do npm (`.npmrc`)
- Verificação das assinaturas do registro do npm na CI e antes de gerar instaladores
- Dependabot espera 7 dias (30 para versões principais) antes de propor atualizações
- Instaladores só são gerados a partir da `main` ou de tags, e só depois de passar por todos os testes
- App de desktop: CSP e cabeçalhos de segurança em toda resposta do protocolo interno, apenas GET, downloads só do próprio app, ferramentas de desenvolvedor desativadas no app instalado, fuse contra privilégios extras de `file://`
- CSP sem `data:` para imagens e fontes; `frame-src 'none'`
- ESLint 10 com regras contra `eval` e equivalentes

### Testes

- Teste de estresse com ações aleatórias
- Desktop: cabeçalhos de segurança, bloqueio de caminhos, download de PNG

## [0.1.0] - 2026-11-09

Primeira versão.

### Adicionado

- Quadro infinito com zoom suave ancorado no cursor, enquadrar tudo e inércia ao arrastar
- Arrastar o quadro com botão direito, botão do meio, Espaço ou ferramenta de mão
- Imagens por arrastar e soltar, colar ou escolher arquivos
- Textos escritos e trechos colados; 8 pontos de redimensionamento com ajuste do texto à caixa; tamanho de 0 a 100%; alinhamento; quatro fundos
- Setas e ligações entre itens ou soltas, com pontos editáveis, curva suave, três espessuras, rótulo e inversão; sempre por cima dos itens
- Várias pranchas, desfazer e refazer, salvamento automático local
- Baixar como PNG, JPEG ou PDF (prancha inteira ou seleção) e como arquivo editável `.json`
- Interface com barra lateral flutuante, tema claro e escuro
- App de desktop (Electron) com instaladores para Windows, macOS e Linux

### Segurança

- Validação completa de arquivos abertos e de imagens
- Content Security Policy sem acesso à rede; fontes embutidas
- App de desktop isolado do sistema e sem acesso à rede
- CI com testes e auditoria de dependências; Dependabot
- Auditoria: marcação HTML colada durante a edição de texto é descartada ao terminar
- Auditoria: soltar um arquivo fora do quadro não substitui mais o app pelo arquivo
- Auditoria: imagens acima de 100 megapixels são recusadas (proteção contra imagens-bomba)
- Auditoria: identificadores reservados (`__proto__` e similares) são rejeitados em arquivos abertos
- Auditoria: app de desktop sem abertura de links externos; caminhos malformados no protocolo interno são recusados
- Auditoria: dependência vulnerável (minimatch, GHSA-g3hv-75wg-m249) substituída pela versão corrigida
- ESLint na CI

### Corrigido

- Duplo clique no rótulo de uma seta selecionada não abria a edição

[0.1.1]: https://github.com/valdeirsavi/pranch/releases/tag/v0.1.1
[0.1.0]: https://github.com/valdeirsavi/pranch/releases/tag/v0.1.0
