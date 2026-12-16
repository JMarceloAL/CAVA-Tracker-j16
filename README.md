# CAVA Tracker J16

Aplicativo Android gratuito e de código aberto para monitorar e controlar
rastreadores veiculares **J16** (protocolo GT06), sem mensalidade e sem
plataforma de terceiros.

O app funciona em duas frentes:

- **Por SMS**, direto com o chip do rastreador: não precisa de servidor.
- **Pela internet**, junto com o **[Gps-Server (CavaGPS_Server)](https://github.com/JMarceloAL/CavaGPS_Server)**,
  o servidor deste mesmo projeto. Ele recebe as posições do rastreador e
  libera o mapa em tempo real, o Modo Vigilante, o histórico, os alertas,
  os relatórios e os comandos sem SMS. Também traz um painel web com as
  mesmas telas do app no navegador.

> Os dois projetos foram feitos para funcionar juntos. Este repositório é
> o aplicativo; o servidor fica em
> **https://github.com/JMarceloAL/CavaGPS_Server**.

---

## Sumário

- [Como as peças se conectam](#como-as-peças-se-conectam)
- [Recursos](#recursos)
- [Instalar o app](#instalar-o-app)
- [O servidor (Gps-Server)](#o-servidor-gps-server)
- [Conectar o app ao servidor](#conectar-o-app-ao-servidor)
- [Desenvolvimento](#desenvolvimento)
- [Build e publicação de versões](#build-e-publicação-de-versões)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Permissões do Android](#permissões-do-android)
- [Segurança](#segurança)
- [Problemas comuns](#problemas-comuns)

---

## Como as peças se conectam

```
                         SMS (comandos e respostas)
          ┌──────────────────────────────────────────────────┐
          │                                                  │
 ┌────────┴────────┐   TCP (GT06)   ┌──────────────────┐     │
 │  Rastreador J16 │ ─────────────▶ │    Gps-Server    │     │
 │  (no veículo)   │ ◀───────────── │  (seu servidor)  │     │
 └─────────────────┘  comandos 0x80 │                  │     │
                                    │  API REST  /api  │     │
                                    │  WebSocket /ws   │     │
                                    │  Painel web      │     │
                                    └───┬─────────┬────┘     │
                        x-api-key +     │         │ login    │
                        WebSocket       │         │          │
                                        ▼         ▼          │
                              ┌──────────────┐  ┌─────────┐  │
                              │ App CAVA TJ16│  │Navegador│  │
                              │  (Android)   │◀─┴─────────┘──┘
                              └──────────────┘
```

| Peça | O que faz |
|---|---|
| **Rastreador J16** | Envia posição, status e alarmes por TCP para o Gps-Server e responde a comandos por SMS ou pela própria conexão TCP. |
| **Gps-Server** ([repositório](https://github.com/JMarceloAL/CavaGPS_Server)) | Node.js + Express. Recebe o protocolo GT06 na porta TCP, guarda o histórico (1 ano por padrão), gera alertas, envia comandos ao aparelho e expõe a API REST, o WebSocket e o painel web. |
| **App CAVA TJ16** (este repositório) | Expo / React Native. Usa a API e o WebSocket do servidor e, por SMS, fala direto com o chip do rastreador. |
| **Painel web** | Faz parte do Gps-Server: o app no navegador, sem as funções SMS, mais a administração do servidor. |

Sem o servidor, o app continua útil pelo SMS: status, localização,
parâmetros e configuração do aparelho.

---

## Recursos

### Rastreadores
- Lista de rastreadores com nome, número do chip e IMEI, guardada no
  próprio celular.
- IMEI digitado à mão ou **detectado por SMS** (resposta do `PARAM#`).
- Cartões com situação online/offline, ignição, bateria e sinal (quando
  há servidor).

### Mapa, Tempo Real e Modo Vigilante
- Mapa com MapLibre e estilo do MapTiler, com tema claro e escuro.
- **Tempo Real**: posição ao vivo pelo WebSocket do servidor, com
  consulta HTTP de garantia. Segue o veículo e desenha o trajeto.
- **Modo Vigilante**: avisa por notificação quando o veículo sai do lugar
  ou o servidor gera um alerta. Continua funcionando em segundo plano com
  um serviço nativo do Android (`modules/expo-vigilante-service`).
- Recentralizar, ficha do rastreador e atalho para o Google Maps.

### Comandos
- **SMS**: consultas (status, localização, parâmetros) e a configuração do
  aparelho, enviadas e lidas pelo módulo nativo `modules/expo-sms-native`.
  Os parâmetros ficam protegidos pela senha do app.
- **Internet** (com o servidor): os mesmos comandos pela conexão TCP do
  rastreador, sem gastar SMS. O catálogo vem do servidor. As consultas
  são livres; configuração e controle pedem o usuário e a senha do
  servidor. O andamento (na fila, enviado, respondido) chega ao vivo.

### Histórico
- Calendário com os dias que têm dados.
- Rotas, paradas e alertas do dia, com o trajeto completo no mapa.
- Distância, velocidade máxima, primeira e última posição do dia.

### Alertas e cercas
- Alertas do servidor: excesso de velocidade, ignição fora de horário,
  sem comunicação e corte de alimentação.
- **Cercas virtuais** circulares, criadas e editadas no mapa, com aviso
  de entrada e saída.

### Relatórios
- Períodos de até 366 dias, com comparação ao período anterior.
- Totais, médias, destaques, horários de uso, dias da semana, alertas por
  tipo, paradas e locais frequentes, km por dia e lista de viagens.
- Custo estimado de combustível por rastreador.
- Exportação em **CSV** e **PDF**.

### Configurações e segurança
- Temas: Padrão, Escuro, Pastel, Cyberpunk e Desert.
- Login do app com senha e, opcionalmente, **biometria**.
- **API do servidor**: URL e chave guardadas no armazenamento seguro do
  Android, protegidas pela senha do app. Configure **lendo o QR code do
  painel do servidor** ou digitando à mão.
- Testar conexão com o servidor.
- Restaurar padrões de fábrica.

### Atualização pelo próprio app
- O app verifica as [Releases deste repositório](https://github.com/JMarceloAL/CAVA-Tracker-j16/releases),
  baixa o APK novo, confere o tamanho e o MD5 e abre o instalador do
  Android. Não precisa de loja de aplicativos.

---

## Instalar o app

1. Baixe o APK mais recente em
   **[Releases](https://github.com/JMarceloAL/CAVA-Tracker-j16/releases/latest)**
   (`cava-tj16-<versão>.apk`).
2. No Android, permita instalar apps desta origem quando for pedido.
3. Abra o app e crie a senha de acesso.
4. Cadastre os rastreadores na tela **Início**.
5. Se você tem o Gps-Server, conecte o app a ele
   ([veja abaixo](#conectar-o-app-ao-servidor)).

As próximas versões aparecem como aviso dentro do app. Quem está na 1.0.9
ou anterior precisa instalar uma versão nova à mão uma vez; a partir da
1.0.10 a atualização é feita pelo próprio app.

---

## O servidor (Gps-Server)

Repositório: **https://github.com/JMarceloAL/CavaGPS_Server**

O servidor é o que recebe os dados do rastreador pela internet. Ele roda
em qualquer máquina com Node.js (Windows ou Linux) que fique ligada e
acessível pelo rastreador: um PC em casa, um mini PC ou uma VPS.

### Subir o servidor (resumo)

```bash
git clone https://github.com/JMarceloAL/CavaGPS_Server.git
cd CavaGPS_Server
npm install
cp .env.example .env      # defina uma API_KEY forte (ex.: openssl rand -hex 32)
npm start
```

Portas padrão:

| Porta | Uso |
|---|---|
| `5000` (TCP) | O rastreador J16 envia os dados para cá. |
| `3000` (HTTP) | API REST (`/api`), WebSocket (`/ws`) e painel web. |

Depois:

1. Abra `http://IP-DO-SERVIDOR:3000/` na rede local e crie o usuário
   administrador (não existe usuário de fábrica).
2. Configure o J16, por SMS, para enviar ao IP público ou DNS do servidor
   na porta TCP (veja o comando no manual do aparelho) e libere essa
   porta no roteador ou firewall.
3. Conecte o app ([próxima seção](#conectar-o-app-ao-servidor)).

O passo a passo completo, as variáveis de ambiente, as rotas da API e o
formato das mensagens do WebSocket estão no
[README do servidor](https://github.com/JMarceloAL/CavaGPS_Server#readme).

> **HTTPS:** pela internet, prefira colocar o servidor atrás de um proxy
> com certificado (Caddy, Nginx, Cloudflare). Em `http://` pela internet,
> a chave da API e as posições trafegam sem criptografia; o app avisa
> quando a URL está nessa situação.

---

## Conectar o app ao servidor

### Pelo QR code (recomendado)

1. No painel web do servidor, entre como administrador e abra
   **Servidor › Conectar app**.
2. Confira a **URL da API**: é o endereço que o **celular** usa para chegar
   ao servidor, por exemplo `http://192.168.1.17:3000` na rede de casa ou
   `https://meu.dominio.com` pela internet. Ela fica salva para a próxima
   vez.
3. Marque os rastreadores que devem ir para o app e clique em
   **Gerar QR code** (o painel pede a senha do administrador).
4. No app: **Configurações › API do servidor**, digite a senha do app e
   toque em **Ler QR do servidor**.
5. Confira o resumo e toque em **Configurar**.

O app salva a URL e a chave da API e adiciona os rastreadores marcados:

- Um rastreador com o mesmo IMEI que já está no celular fica como está,
  com o nome e o número do chip.
- Os novos entram sem o número do chip. Preencha depois, se quiser usar
  SMS com eles.
- Nada é apagado do celular.

Como funciona por dentro: o QR leva só a URL e um código temporário,
válido por **10 minutos** e para **um celular**. A chave da API **não**
vai no QR. O app troca esse código pela chave em
`POST <url>/api/app/pareamento`. Uma foto da tela não dá acesso a nada
depois que o QR foi usado ou venceu.

**Se o servidor mudar de endereço ou de chave**, gere um QR novo no
painel e leia de novo. O "Testar conexão" do app lembra disso quando a
conexão falha.

### À mão

Em **Configurações › API do servidor**, informe:

- **URL da API**: o endereço com a porta, sem `/api` no final (ex.:
  `https://meu.dominio.com` ou `http://192.168.1.17:3000`). Sem
  `http(s)://` na frente, o app usa `https://`.
- **Chave da API**: a `API_KEY` do `.env` do servidor. O painel mostra a
  chave em **Servidor › Configuração › Mostrar chave atual**.

Toque em **Salvar e testar**.

---

## Desenvolvimento

### Requisitos

- Node.js (LTS recente) e npm.
- Android Studio / SDK do Android e um celular ou emulador Android.
- Conta no [Expo](https://expo.dev) e o EAS CLI, para gerar o APK.
- Chave do [MapTiler](https://cloud.maptiler.com) para os mapas.

O projeto usa **Expo SDK 57** com React Native 0.86 e TypeScript. Os
módulos nativos locais (`modules/`) exigem um **development build**: o
Expo Go não serve.

### Primeiros passos

```bash
git clone https://github.com/JMarceloAL/CAVA-Tracker-j16.git
cd CAVA-Tracker-j16
npm install
cp .env.example .env     # preencha as variáveis (tabela abaixo)
```

| Variável | Para quê |
|---|---|
| `EXPO_PUBLIC_MAPTILER_KEY` | Estilo dos mapas (MapTiler). |
| `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_API_KEY` | Opcional: servidor já preenchido. O usuário também configura em Configurações. |
| `EXPO_PUBLIC_UPDATE_URL` | `latest.json` das Releases do **seu** repositório. Em branco, o atualizador fica desligado. |

### Rodar

```bash
# Compila e instala o development build no celular conectado (USB)
npm run android

# Depois, só o Metro (com adb reverse para o celular achar o Metro pelo USB)
npm run dev
```

> Se o celular abrir uma tela branca, confira se uma VPN no computador
> não está atrapalhando o Metro. O `npm run dev` usa `adb reverse` para
> o celular falar com o Metro pelo cabo, sem depender da rede.

Para conferir os tipos:

```bash
npx tsc --noEmit
```

---

## Build e publicação de versões

O APK é gerado pelo **EAS Build**, sempre com a mesma chave de assinatura
gerenciada pelo Expo. Um APK assinado com outra chave não instala por
cima do anterior.

1. Suba a versão em `app.json` (`expo.version`, ex.: `1.0.12`). O
   `versionCode` do Android sobe sozinho no EAS (`autoIncrement`).
2. Gere o APK:

   ```bash
   eas build -p android --profile preview
   ```

3. Publique nas Releases do GitHub (precisa do [GitHub CLI](https://cli.github.com), `gh`):

   ```bash
   npm run release -- --notes "O que mudou nesta versão"
   ```

O `scripts/release.mjs` pega o último build `preview` finalizado no EAS,
baixa o APK, gera o `latest.json` (versão, URL, tamanho e MD5) e cria a
Release. Os celulares veem a atualização na próxima abertura do app.
Rode logo depois do build: os arquivos do EAS expiram depois de alguns
dias.

Opções úteis: `--build-id <id>` (um build específico), `--mandatory`
(versão obrigatória), `--draft` (rascunho, o app não vê) e `--dry-run`
(só prepara os arquivos).

**Forks:** cada fork publica as próprias versões, assinadas com a própria
chave. Aponte `EXPO_PUBLIC_UPDATE_URL` para
`https://github.com/<usuario>/<repo>/releases/latest/download/latest.json`
e cadastre as variáveis também no ambiente `preview` do EAS
(`eas env:create`), porque o `.env` não é enviado no build.

---

## Estrutura do projeto

```
CAVA-Tracker-j16/
├── App.js                      entrada do app (providers, navegação)
├── app.json                    configuração do Expo (versão, permissões, plugins)
├── eas.json                    perfis de build do EAS
├── scripts/release.mjs         publica a versão nas Releases do GitHub
├── modules/
│   ├── expo-sms-native/        módulo nativo: enviar e ler SMS do rastreador
│   └── expo-vigilante-service/ módulo nativo: serviço em segundo plano do Modo Vigilante
└── src/
    ├── screens/                telas: Home, Map, SMS, History, Alerts, Reports,
    │                           Settings, Info, Login
    ├── components/             componentes (mapa, modais, leitor de QR, cartões...)
    ├── contexts/               tema, seleção de rastreador, Tempo Real e Vigilante,
    │                           atualização do app
    ├── services/
    │   ├── api/                cliente da API do Gps-Server (rastreadores, histórico,
    │   │                       alertas, relatórios, comandos, WebSocket, QR do servidor)
    │   ├── storage/            dados no celular (rastreadores, configuração da API
    │   │                       no SecureStore, histórico do dia...)
    │   ├── AppUpdate.ts        atualização do APK pelas Releases
    │   └── ImeiDetection.ts    descobre o IMEI pela resposta do PARAM# por SMS
    ├── routes/                 navegação (Drawer + abas de baixo)
    ├── theme/colors.ts         cores e temas (também usados pelo painel web do servidor)
    ├── types/                  tipos compartilhados
    └── utils/                  datas, telefone, eventos do rastreador...
```

---

## Permissões do Android

| Permissão | Por quê |
|---|---|
| `SEND_SMS`, `RECEIVE_SMS`, `READ_SMS` | Enviar comandos ao rastreador e ler as respostas. |
| `CAMERA` | Ler o QR code do painel do servidor. Não grava foto, vídeo nem áudio. |
| `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` | Mostrar a sua posição no mapa. |
| Notificações | Avisos do Modo Vigilante e dos alertas. |
| `USE_BIOMETRIC` | Entrar no app com a biometria, se você ativar. |
| `REQUEST_INSTALL_PACKAGES` | Instalar as atualizações baixadas pelo próprio app. |

---

## Segurança

- A **chave da API** dá acesso a todos os rastreadores do servidor. No
  celular, ela fica no armazenamento seguro do Android (SecureStore) e
  nunca volta para a tela depois de salva.
- A área da API, os parâmetros por SMS e a restauração de fábrica pedem a
  **senha do app**.
- O QR do servidor não contém a chave: só um código de uso único que vale
  10 minutos.
- Use `https://` sempre que o servidor estiver exposto na internet.

---

## Problemas comuns

| Sintoma | O que verificar |
|---|---|
| "O celular não conseguiu chegar ao servidor" ao ler o QR | A URL do QR precisa ser alcançável pelo celular: mesma rede ou VPN para IP local, ou o endereço público com a porta liberada. |
| "Este QR code já foi usado" / "vencido" | Cada QR vale uma vez e por 10 minutos. Gere outro no painel. |
| "Chave da API recusada" | A chave mudou no servidor. Leia um QR novo ou digite a chave atual. |
| O rastreador não aparece online | O J16 precisa estar configurado para o IP ou DNS e a porta TCP do servidor, com a porta liberada no roteador. |
| Mapa sem estilo ou cinza | Falta a `EXPO_PUBLIC_MAPTILER_KEY` no build. |
| O app não oferece atualização | O `EXPO_PUBLIC_UPDATE_URL` precisa estar definido no ambiente do build do EAS. |

---

Projeto open source feito para a comunidade. Sugestões, problemas e
contribuições são bem-vindos nas
[Issues](https://github.com/JMarceloAL/CAVA-Tracker-j16/issues) deste
repositório e do [Gps-Server](https://github.com/JMarceloAL/CavaGPS_Server/issues). 🐝
