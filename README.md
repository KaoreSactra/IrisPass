# Iris-Pass

Cofre de senhas próprio para Windows. Usa arquivos `.kdbx` (KDBX 4, Argon2id), compatíveis com KeePassXC e KeePassDX,
sincronizados por um repositório **privado** no GitHub, com extensão de preenchimento para Firefox, Chrome e Edge.

## Rodar

```powershell
npm install
```

```powershell
npm run dev
```

Gerar o instalador (sai em `dist/`):

```powershell
npm run dist
```

Compilar app e extensão, e checar tipos:

```powershell
npm run build
```

```powershell
npm run typecheck
```

## GitHub

Configurações > GitHub. O app usa o login do `gh` (`gh auth login`) ou um token clássico com escopo `repo`.
Ele cria o repositório (padrão `irispass-cofres`) como privado e interrompe a sincronização se ele deixar de ser privado.

- Confere o repositório ao abrir, antes de desbloquear e a cada minuto.
- Envia a cada alteração. Sem internet, o envio fica pendente.
- Se mudou nos dois lados, junta por entrada (a versão substituída fica no histórico da entrada).

## Extensão

1. No app: Configurações > **Instalar integração** (repita se mover a pasta do app ou trocar de `npm run dev` para o instalado).
2. `npm run build:ext`.
3. Chrome/Edge: `chrome://extensions` > Modo do desenvolvedor > Carregar sem compactação > `extension/dist/chrome`.
   Firefox: `about:debugging#/runtime/this-firefox` > Carregar extensão temporária > `extension/dist/firefox/manifest.json`.
4. Clique no ícone da extensão > **Parear com o app** e confirme o código no Iris-Pass.

Uso: botão **IP** no campo de login, botão direito no campo > **Iris-Pass**, `Ctrl+Shift+L` ou o ícone da extensão.

No Firefox, confira se a extensão tem permissão de acessar os dados de todos os sites. A instalação temporária some ao fechar o
navegador; para ficar permanente, assine o pacote como "não listado" em addons.mozilla.org.

## Segurança

- O GitHub guarda o histórico: versões antigas do cofre continuam abrindo com a senha antiga. Use senha mestra longa.
- Nunca coloque o arquivo-chave (`.keyx`) no repositório. Guarde uma cópia em outro lugar: sem ele o cofre não abre.
- A limpeza da área de transferência não apaga o histórico do Windows (Win+V). Desative-o se isso importar.
- A extensão não guarda senhas; um login recém-digitado fica em memória por até 2 minutos para a oferta de salvar.
- Cópias locais ficam em `%APPDATA%\irispass\vaults` (com um `.bak` da versão anterior).

## Ainda não faz

Agente SSH e chaves de acesso (passkeys).

## Menu da entrada

Botão direito numa entrada: copiar (usuário, senha, URL, atributos, TOTP), etiquetas, digitação automática, editar, caducar,
clonar, eliminar, abrir URL e baixar favicon. Os atalhos do menu valem com a entrada selecionada e fora de um campo de texto.

A digitação automática minimiza o Iris-Pass e digita na janela que estava atrás; confira qual é antes de usar.
Não funciona em programas abertos como administrador.

## Vários cofres

- Cada cofre fica separado, e vários podem ficar abertos ao mesmo tempo. A lista fica no topo da barra lateral.
- `Ctrl+1`…`Ctrl+9` abre o cofre pela posição, `Ctrl+Tab` alterna entre os abertos, `Ctrl+L` bloqueia o atual e
  `Ctrl+Shift+L` bloqueia todos. A inatividade bloqueia todos.
- Em Configurações você marca quais vão para o GitHub. A escolha vale para este PC.
- Remover um cofre: botão direito (ou `⋯`) no nome, ou Configurações > Cofres. O arquivo vai para a Lixeira do Windows e
  você escolhe se apaga também do GitHub. Se a cópia do GitHub ficar, dá para "Baixar de volta" na mesma tela.
- A extensão procura em todos os cofres abertos; uma conta nova é salva no cofre que está na tela.

## Temas

Configurações > Geral > Tema: Padrão, Retrô tátil, Cósmico em tinta, Céu pintado, Luar violeta e Cyberpunk HUD. A extensão
acompanha as cores do tema na próxima vez que falar com o app (abrir o ícone dela já basta).

## Mais funções

- **URLs adicionais** por entrada (atributos `KP2A_URL`, como no KeePassXC); a extensão preenche em qualquer um deles.
- **Favicon** pelo botão ao lado do site, ou botão direito num grupo para baixar os que faltam.
- Atributos personalizados, histórico com restauração, restaurar e esvaziar a lixeira.
- **Relatório** de senhas fracas, repetidas, vazias e expiradas.
- Importar e exportar CSV (Configurações, com o cofre aberto).
- **Frases-senha** no gerador (lista de palavras "large" da EFF, licença CC BY 3.0, em inglês).
- **Mesclar** com outro `.kdbx` (Configurações, com o cofre aberto).
- Botão direito num grupo: mover, ordenar subgrupos e clonar.
- **QR code** do TOTP, para cadastrar no celular.

## Transmissão de tela

A janela fica fora de capturas, gravações e compartilhamento (vale também para o Print Screen; desligue em Configurações se
precisar de um print). Menus do botão direito e caixas de diálogo do Windows são janelas à parte e **continuam aparecendo**.

## Digitação automática global

`Ctrl+Alt+A` em qualquer programa abre a lista de contas que combinam com o título da janela; `Enter` digita.
Em Configurações dá para trocar o atalho, o intervalo entre teclas e desligar a confirmação quando só uma conta combina
(o título da janela pode ser imitado por um site, então a confirmação vem ligada). Cada entrada aceita uma sequência própria
no formato do KeePassXC (`{USERNAME}{TAB}{PASSWORD}{ENTER}`, `{DELAY 500}`, `{DELAY=50}`, `{TAB 3}`) e janelas associadas com `*`.
Se o foco sair da janela escolhida, a digitação para. Programas abertos como administrador não recebem as teclas.

## Lista

`Ctrl+F` busca, setas navegam, `Esc` limpa. Filtros: `tag:`, `url:`, `user:`, `titulo:`, `is:expirada`, `is:vencendo`.
`Ctrl`/`Shift`+clique seleciona várias; arraste para um grupo. Duplo clique copia a senha.

## Bandeja, senha e anexos

- Fechar a janela deixa o app na bandeja (o menu do ícone tem **Sair**). "Iniciar com o Windows" só vale no app instalado.
- Trocar a senha mestra (Configurações, com o cofre aberto) exige a sincronização em dia. Nos outros PCs, sincronize antes
  da troca: alterações ainda não enviadas com a senha antiga não podem ser juntadas.
- Anexos: até 20 MB cada, por causa do limite de tamanho do GitHub.

## Android (primeira versão)

App em `mobile/`, com o mesmo núcleo do PC (`src/main`): conectar, desbloquear, buscar, copiar, criar, editar e sincronizar.
Preenchimento automático: em Opções, **Ativar preenchimento automático**; no login, toque em **Iris-Pass**, desbloqueie e escolha a conta (no Chrome, ative também "Preencher automaticamente com outro serviço"). Ainda não tem digital. Precisa do JDK 21 e do Android SDK.

```powershell
cd mobile; npm install; npm run apk
```

O APK sai em `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. É um APK de teste (assinatura de depuração):
copie para o celular e instale. No app, use um token fine-grained só do repositório dos cofres.

### Atualização pelo GitHub (Android)

O app procura um `Iris-Pass-Android-X.Y.Z.apk` mais novo nos releases e oferece instalar. Se o repositório for privado, o
token do celular precisa incluir `KaoreSactra/Iris-Pass` com "Contents: Read". Isso exige APK assinado sempre com a mesma
chave. Uma vez só, crie a chave (ela pede uma senha; guarde a chave e a senha em cópia segura):

```powershell
mkdir "$env:USERPROFILE\.irispass"; & "C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot\bin\keytool.exe" -genkeypair -keystore "$env:USERPROFILE\.irispass\release.jks" -alias irispass -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Iris-Pass"
```

Depois crie `.irispass\android-signing.properties` na sua pasta de usuário (use `/` no caminho):

```properties
storeFile=C:/Users/SEU_USUARIO/.irispass/release.jks
storePassword=SUA_SENHA
keyAlias=irispass
keyPassword=SUA_SENHA
```

Com isso, `npm run release` publica o APK junto com o instalador do PC.

## Publicar uma atualização

O app instalado procura versões nos releases de `KaoreSactra/Iris-Pass`, público ou privado (privado usa o login do `gh` ou o
token salvo no app). Nada é instalado sem confirmação. Uma vez só, crie o repositório (ele precisa ter ao menos um commit):

```powershell
gh repo create KaoreSactra/Iris-Pass --private --add-readme
```

A cada versão nova, suba o número, faça o commit e o push, e publique (usa o login do `gh`):

```powershell
npm version patch --no-git-tag-version
```

```powershell
npm run release
```

## Limites de segurança

- O instalador não é assinado: a confiança na atualização é a sua conta do GitHub. Mantenha a verificação em duas etapas.
- Um programa malicioso rodando com o seu usuário do Windows consegue alcançar o que você alcança (teclas, memória, arquivos).
- A extensão pareada pode pedir a senha de qualquer site salvo; remova o pareamento apagando `paired` em `irispass.json`.
- O login do `gh` tem acesso a todos os seus repositórios. Um token restrito ao repositório dos cofres expõe menos.
