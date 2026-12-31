# Iris-Pass Android: plano

Escrito em 28/12/2026. Nada daqui foi implementado.

## Objetivo

App Android que abre os mesmos cofres `.kdbx` do PC, sincroniza com o repositório privado no GitHub, desbloqueia com a digital e preenche senhas em outros apps e no navegador.

## Base técnica

- **Capacitor:** o app é a interface web empacotada, com um plugin em Kotlin para o que é nativo.
- **Mesmo repositório**, em uma pasta `mobile/`. O APK é instalado direto no celular, sem Play Store.
- **Android mínimo:** 9.

### O que é reaproveitado

| Parte                                                           | Situação                                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `src/shared/` (tipos, temas, força da senha, comparação de URL) | usado como está                                                            |
| `kdbx.ts`, `csv.ts`, `sequence.ts`                              | usado como está                                                            |
| `generator.ts`, `totp.ts`                                       | trocar `node:crypto` por Web Crypto                                        |
| `vault.ts`, `sync.ts`, `features.ts`, `store.ts`, `github.ts`   | a lógica serve; o acesso a arquivos, segredos e login precisa ser separado |
| Telas em React                                                  | componentes e temas servem; o layout de três colunas vira telas de celular |
| Digitação automática, extensão, bandeja, atualizador            | não vão para o celular                                                     |

A interface já conversa com o resto do app por uma única `Api` (`src/shared/types.ts`). No celular, essa `Api` é implementada dentro do próprio app.

## Fases

As fases 1 a 4 formam a primeira versão.

### 1. Separar o núcleo

Mover a lógica de cofres e sincronização para `src/core/`, atrás de uma interface de plataforma: arquivos, segredos e relógio/rede. No PC, implementada com o que existe hoje; no celular, com o armazenamento do Android.

É a fase de maior risco, porque mexe no que já funciona. O código atual lê e grava arquivos de forma síncrona (15 chamadas só em `vault.ts`) e passa a ser assíncrono.

**Pronta quando:** o app do PC compila e você confirma que abrir, editar e sincronizar continuam iguais.

### 2. App que abre e consulta

Conectar ao repositório, baixar os cofres, desbloquear com a senha mestra (e arquivo-chave), buscar, ver, copiar usuário, senha e TOTP. Funciona sem internet com a cópia local.

**Pronta quando:** você abre no celular um cofre criado no PC.

### 3. Editar e sincronizar

Criar, editar e excluir entradas, gerador de senhas, envio ao GitHub e mesclagem quando os dois lados mudaram.

**Pronta quando:** uma alteração feita em cada lado aparece nos dois, sem perder nenhuma.

### 4. Digital e preenchimento automático

- Senha mestra cifrada com uma chave do Android Keystore, liberada só pela digital. Cadastrar uma digital nova invalida a chave.
- Serviço de preenchimento (`AutofillService`) em Kotlin. Ele não lê o cofre: abre uma tela do próprio app, que desbloqueia, mostra as entradas compatíveis e devolve a escolhida.
- Sites: só preenche no domínio salvo, com a mesma regra do PC, e só confia no domínio informado por navegadores conhecidos.
- Apps: a ligação fica salva na entrada como URL adicional `androidapp://nome.do.pacote`, o formato usado por outros apps de KeePass.
- Oferecer salvar senha nova.

**Pronta quando:** preenche no Chrome, no Firefox e em um app de sua escolha.

### 5. Acabamento e entrega

Temas, ícone, APK assinado e publicado no release.

## Segurança

- Token do GitHub do tipo _fine-grained_, só com acesso ao repositório dos cofres (conteúdo: leitura e escrita), guardado cifrado pelo Keystore. No celular o app não cria repositório.
- Capturas de tela bloqueadas, backup automático do Android desligado, senha copiada marcada como sensível e apagada depois de um tempo, bloqueio por inatividade.
- A chave de assinatura do APK é gerada e guardada por você, fora do repositório. Perdê-la obriga a desinstalar para atualizar.

## O que preparar

| Item                                              | Situação nesta máquina                 |
| ------------------------------------------------- | -------------------------------------- |
| Android SDK (plataformas 34 e 37)                 | instalado                              |
| `adb`                                             | instalado                              |
| JDK 21, exigido pelo Capacitor atual              | falta (há o 17)                        |
| Android Studio                                    | não está instalado e não é obrigatório |
| Celular com depuração USB, para instalar e testar | a fazer                                |

## Fora da primeira versão

- Aviso de atualização dentro do app (o APK é instalado à mão).
- Sugestões de preenchimento na barra do teclado.
- Passkeys, anexos e mesclagem com arquivo externo no celular.
- iPhone.
