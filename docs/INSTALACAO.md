# Instalação

Baixe o arquivo do seu sistema na página de **Releases** do repositório (`Releases → Latest → Assets`).

Os instaladores não têm assinatura digital comprada de uma autoridade certificadora. Por isso o sistema avisa que o app é de um "desenvolvedor desconhecido" na primeira vez. É esperado.

Para conferir que o arquivo não foi alterado, compare a soma SHA-256 dele com a do arquivo `SHA256SUMS.txt` publicado na mesma Release:

- Windows (PowerShell): `Get-FileHash .\Pranch-0.1.0-Windows-instalador.exe`
- macOS / Linux: `shasum -a 256 Pranch-0.1.0-*`

## Windows

1. Baixe `Pranch-x.y.z-Windows-instalador.exe` e abra.
2. Se aparecer **"O Windows protegeu o computador"**, clique em **Mais informações** e depois em **Executar assim mesmo**.
3. Siga o instalador. Ele cria um atalho no Menu Iniciar e na Área de Trabalho.

Para desinstalar: **Configurações → Aplicativos → Pranch → Desinstalar**.

## macOS

1. Baixe o `.dmg` certo para o seu Mac:
   - **arm64** para Macs com chip Apple (M1, M2, M3, M4…)
   - **x64** para Macs com processador Intel
   - Para saber: menu Apple → **Sobre Este Mac** → linha **Chip** ou **Processador**.
2. Abra o `.dmg` e arraste a **Pranch** para a pasta **Aplicativos**.
3. Na primeira vez, o macOS bloqueia o app. Abra **Ajustes do Sistema → Privacidade e Segurança**, role até a mensagem sobre a Pranch e clique em **Abrir Mesmo Assim**.
4. Se o macOS disser que o app **"está danificado e não pode ser aberto"**, isso é o bloqueio de apps sem assinatura, não um defeito. Abra o **Terminal** e rode:

   ```bash
   xattr -cr /Applications/Pranch.app
   ```

   Depois abra o app normalmente.

## Linux

1. Baixe `Pranch-x.y.z-Linux-x86_64.AppImage`.
2. Dê permissão de execução e abra:

   ```bash
   chmod +x Pranch-*-Linux-x86_64.AppImage
   ./Pranch-*-Linux-x86_64.AppImage
   ```

   Algumas distribuições precisam do pacote `libfuse2` para abrir AppImages.

## Onde ficam seus dados

O app de desktop guarda as pranchas na pasta de dados do sistema:

| Sistema | Pasta |
| --- | --- |
| Windows | `%APPDATA%\Pranch` |
| macOS | `~/Library/Application Support/Pranch` |
| Linux | `~/.config/Pranch` |

Desinstalar o app não apaga essa pasta. Para backup, use **Baixar → Arquivo editável (.json)** em cada prancha.

## Rodar sem instalar (a partir do código)

Veja [DESENVOLVIMENTO.md](DESENVOLVIMENTO.md).
