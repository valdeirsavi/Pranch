# Pranch

Moodboard em canvas livre. Você solta imagens, cola trechos de texto, escreve, liga uma coisa à outra com setas e organiza tudo à mão, sem grade nem layout imposto.

Feito para uso próprio: não tem conta, não tem servidor e não manda nada para a internet. As pranchas ficam salvas no seu computador.

![Pranch](docs/img/pranch.png)

## Instalar (sem programar)

Baixe o instalador do seu sistema na página de **[Releases](../../releases/latest)**:

| Sistema | Arquivo |
| --- | --- |
| Windows | `Pranch-x.y.z-Windows-instalador.exe` |
| macOS (Apple Silicon: M1, M2, M3…) | `Pranch-x.y.z-macOS-arm64.dmg` |
| macOS (Intel) | `Pranch-x.y.z-macOS-x64.dmg` |
| Linux | `Pranch-x.y.z-Linux-x86_64.AppImage` |

Os instaladores não têm assinatura digital paga, então o sistema mostra um aviso na primeira vez. O passo a passo para cada sistema está em **[docs/INSTALACAO.md](docs/INSTALACAO.md)**.

## Rodar a partir do código

Precisa do [Node.js](https://nodejs.org) 22 (ou 20.19+) e do [Git](https://git-scm.com).

```bash
git clone https://github.com/valdeirsavi/pranch.git
cd pranch
npm install
npm run desktop     # abre o app de desktop
```

Outros comandos:

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre a versão web em `http://localhost:5173`, recarregando a cada mudança no código |
| `npm run desktop` | Compila e abre o app de desktop |
| `npm run dist` | Gera o instalador do sistema em que você está, na pasta `release/` |
| `npm test` | Roda os testes automatizados da versão web |
| `npm run test:desktop` | Roda o teste do app de desktop |
| `npm run check` | Compila, testa e audita as dependências |

Detalhes em **[docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md)**.

## O que já faz

- Quadro infinito com zoom suave, arrastar com botão direito, Espaço ou ferramenta de mão
- Imagens: soltar, colar ou subir; redimensionar mantendo a proporção
- Textos: escrever direto no quadro, colar trechos, 8 pontos de redimensionamento com o texto se ajustando à caixa, tamanho de 0 a 100%, alinhamento, cores
- Setas e ligações: entre itens ou soltas, com pontos editáveis, curva, espessura e rótulo
- Várias pranchas, desfazer e refazer, salvamento automático
- Baixar como PNG, JPEG ou PDF (a prancha inteira ou só a seleção) e como arquivo editável `.json`

O manual completo está em **[docs/MANUAL.md](docs/MANUAL.md)**. O que vem a seguir está em **[docs/ROADMAP.md](docs/ROADMAP.md)**.

## Documentação

- [Manual de uso](docs/MANUAL.md)
- [Instalação](docs/INSTALACAO.md)
- [Desenvolvimento](docs/DESENVOLVIMENTO.md)
- [Arquitetura](docs/ARQUITETURA.md)
- [Segurança](SECURITY.md)
- [Roadmap](docs/ROADMAP.md)
- [Histórico de versões](CHANGELOG.md)

## Licença

Todos os direitos reservados. Este repositório não tem licença de código aberto: ninguém além da autora pode copiar, modificar ou distribuir o código sem permissão.
