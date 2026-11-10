# Histórico de versões

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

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

[0.1.0]: https://github.com/valdeirsavi/pranch/releases/tag/v0.1.0
