# Развёртывание GAMEHUB

## Действующая установка GAMEHUB с 10 декабря 2026 года

Платформа доступна по HTTPS на `mygame-quiz.ru`. Вход по SSH идёт на основной адрес машины
`177.177.219.163`. У GAMEHUB свой IPv4 `195.133.194.167` на той же машине. Записи домена,
`www` и `turn` ведут на него. CHZ использует основной адрес, свой Caddy и свои тома.

Рабочий каталог GAMEHUB — `/opt/gamehub`. Файлы конфигурации для этой машины лежат в
`deploy/gamehub/shared-host`. Команды для старого сервера ниже относятся к предыдущей установке.

- `cd /opt/gamehub && docker compose ps -a` показывает состояние платформы и игровых контейнеров.
- `curl -fsS https://mygame-quiz.ru/orchestrator/games` показывает состояние «Своей игры», «Островов» (Колонист) и «Сумеречной борьбы».
  Оркестратор запускает их при входе и останавливает пустые игры через десять минут.
- `systemctl status gamehub-network.service gamehub-turn-cert.timer` показывает состояние адреса,
  правил маршрутизации и обновления сертификата TURN. HAProxy различает HTTPS и TURN/TLS по имени
  в TLS на выделенном TCP 443. Для прямого соединения открыты UDP 7882 и TCP 7883, для TURN/UDP — 3478.
  Caddy получает сертификаты автоматически. HAProxy перечитывает обновлённый сертификат, сохраняя
  установленные соединения.
- `systemctl show gamehub.slice -p MemoryCurrent -p MemorySwapCurrent` показывает потребление всей
  группы. Предел оперативной памяти группы — 350 МиБ, квота процессора — 65% одного ядра.
- Базы `gamehub` и `cards` находятся в томе `gamehub_database`. SQLite квиза лежит в `quiz-data`,
  медиа — в `uploads` и `quiz-uploads`. Файл `.env` на сервере хранит ключи только этой установки.
- Выпущенные исходники хаба лежат на сервере в `/opt/gamehub/release-source.tgz`. После
  `pnpm install --frozen-lockfile` команда `node deploy/gamehub/shared-host/build-release.mjs <абсолютный-каталог>`
  собирает SDK, статику и серверы платформы и встроенных игр. Клиент Свояка читает SDK из
  подключённого каталога `/opt/gamehub/quiz-web/vendor/`. Туда устанавливается
  `quiz-web/vendor/mygame-sdk.global.js` из выпуска хаба. Отдельно запущенный образ
  Свояка может содержать предыдущую версию SDK.
  Тег `gamehub-quiz:<sha>` в `compose.yml` содержит полный Git-коммит репозитория Свояка.
  Для воспроизведения образа из корня репозитория хаба выполните
  `docker build --build-arg SVOYAK_REVISION=<sha> --build-arg VITE_HUB_URL=https://mygame-quiz.ru -t gamehub-quiz:<sha> deploy/svoyak`.
  Когда меняется клиент Свояка, сначала скопируйте в `quiz-web/` каталог `/app/dist/`
  из этого образа, затем установите SDK текущего выпуска хаба.
  `release-source.tgz` собирается командой `git archive --format=tar.gz -o release-source.tgz <коммит-хаба>`.
- Статика Колониста доступна под `/islands/`. Состояние столов хранится в томе `gamehub_islands-data`.
  При первом выпуске выполните в `/opt/gamehub` команду `docker compose --profile games up --no-start --no-deps islands`.
  После замены файлов Compose и Caddy пересоздайте `control`, `web` и `orchestrator`, чтобы они
  подхватили новые маршруты. Вход в игру запускает её сервер через оркестратор.
  Ресурсы Spellforge в `public/cards` и `cards-runtime` хранятся для будущего выпуска.
- Клиент «Сумеречной борьбы» и иллюстрации лежат в `public/twilight`. Игровой процесс получает
  `services/twilight.mjs`, исполняемый файл `services/gamehub-twilight` с правами `0755`
  и отдельный том `gamehub_twilight-data` для сохранений. Скрипту выпуска нужен Rust с целью
  `x86_64-unknown-linux-musl` или путь к готовому бинарнику для этой цели в
  `TWILIGHT_ENGINE_BINARY`. Инструкции, карты и начальные позиции включены в выпуск.
  После установки файлов выполните `docker compose --profile games up --no-start --no-deps twilight`
  в `/opt/gamehub`. Открытие `/twilight/`, в том числе со ссылкой на урок или комнату,
  запускает процесс. Число активных игроков возвращает `/twilight/metrics`.

## Архивная установка рядом с Leaders

The server (186.246.11.239, Ubuntu 24.04) already runs **Leaders**: a `docker compose` stack
(Caddy on 80/443, LiveKit, Postgres, Redis) plus the NestJS `leaders.service` on :3000, and a
separate `projectflow` stack. Caddy serves `mygame-quiz.ru`. **We add GAMEHUB additively and never
touch the running Leaders or projectflow.**

GAMEHUB ships as two compose stacks sharing a `gamehub-net` network:
- **Platform** (`deploy/gamehub`, always-on): `postgres` + `auth` + `social` + `chat` + `community` +
  `orchestrator` + the gateway Caddy (`web`, host port **8088**). The gateway fronts the SPA, auth,
  social/chat (Socket.io), community, the orchestrator, and the on-demand lobby.
- **Game** (`deploy/civa-game`, on-demand): `lobby`. The orchestrator starts it on player entry and
  stops it after 10 min idle. The host (Leaders) Caddy already forwards the **root domain**
  `mygame-quiz.ru` (everything except `/livekit/*`) straight to :8088 — no subdomain, no separate DNS
  entry. The game running there is still called CIVA; GAMEHUB is the name of the platform around it
  (the source repo is `mygame-hub`).

## 1. Get the code on the server

```sh
git clone https://github.com/egr4045/mygame-hub.git /root/gamehub
cd /root/gamehub && git checkout refactor/hub-split   # or whatever branch is current
# updating later: git -C /root/gamehub pull
```

> If `/root/civa` already exists from an older deploy (a different, unrelated repo history —
> `leaders-2.git`), stop its stack and remove it first: `cd /root/civa/deploy/civa && docker compose
> down; cd / && rm -rf /root/civa`. It shares no git history with `mygame-hub`, so `git pull` there
> was never going to work — this is a fresh clone under a new path, not an update in place.

## 2. Build & start the platform

```sh
docker network create gamehub-net 2>/dev/null || true
cd /root/gamehub/deploy/gamehub
SECRET=$(openssl rand -hex 32)
cp .env.example .env;           sed -i "s/change-me-to-a-long-random-string/$SECRET/" .env
cp ../civa-game/.env.example ../civa-game/.env
sed -i "s/change-me-to-a-long-random-string/$SECRET/" ../civa-game/.env   # SAME secret
bash build-images.sh            # builds service/web/orchestrator with --network=host (IPv4 registry)
docker compose up -d            # postgres + auth + social + chat + community + orchestrator + web
docker compose ps
```

> Why the build script? On this host the npm registry resolves to IPv6 (no IPv6 route) inside the
> default Docker build network, so the build must use `--network=host` (the host reaches the
> registry over IPv4).

`auth`/`social`/`chat`/`community` are Postgres-backed from the start (a dedicated `postgres`
container in this stack, isolated from Leaders' own Postgres) — data survives a restart. Set
`AUTH_BOOTSTRAP_ADMIN_IDS` in `.env` once you know your own accountId (log in once, read it from the
`/auth/login` response, or the hub's "Скопировать мой ID"), then `docker compose up -d auth` to pick
it up — this grants `apps/admin` access (including changelog publishing); every admin after this one
is promoted from within `apps/admin` itself, not by editing `.env` again.

`examplegame` (the SDK starter template, `apps/example-game`) is path-routed under the hub's own
origin (`mygame-quiz.ru/example-game/`), not its own port — same model as `admin` below. No host port
is published; Caddy's `handle_path /example-game/*` strips the prefix and proxies to `examplegame:5190`
internally. Vite can't read env vars at container runtime, so the `/example-game/` prefix is baked
into the bundle **at build time** via the `VITE_BASE_PATH` build arg (`build-images.sh` passes it,
must match the Caddyfile's path exactly). If that prefix ever changes, rebuild+recreate just that
image: `bash build-images.sh && docker compose up -d --build examplegame`.

`admin` (`apps/admin`, the ops panel) is path-routed under the same origin (`mygame-quiz.ru/admin/`,
no published port) — same model as `/example-game/`'s Caddy `handle_path`. It reuses the normal
register/login flow every player uses; access is gated server-side by `is_admin` (see
`AUTH_BOOTSTRAP_ADMIN_IDS` above), not by anything client-side.

The orchestrator brings the lobby up on the first `enter`. To check on-demand + idle:

```sh
curl -s -XPOST localhost:8088/orchestrator/games/civa/enter   # -> {"ready":true}; lobby starts
docker ps --format '{{.Names}}' | grep civa-game              # lobby now running
# ...with nobody connected for 10 min, the reaper stops it (watch: docker logs gamehub-orchestrator-1)
```

Verify on the server (bypasses Leaders' Caddy/TLS, checks GAMEHUB's own gateway directly):

```sh
curl -s localhost:8088/ | head -c 80                       # SPA html
curl -s -XPOST localhost:8088/auth/login \
  -H 'content-type: application/json' -d '{"displayName":"smoke"}' | head -c 120   # JWT json
curl -s localhost:8088/community/changelog/civa             # {"entries":[]}
```

Verify end-to-end through the real domain (from anywhere):

```sh
curl -s https://mygame-quiz.ru/ | head -c 80
curl -s -XPOST https://mygame-quiz.ru/auth/login \
  -H 'content-type: application/json' -d '{"displayName":"smoke"}' | head -c 120
```

## 3. The public entry point — already live, nothing to do

There is **no GAMEHUB subdomain** — none is needed, and none should be created. The Leaders Caddyfile
(`/root/leaders/deploy/Caddyfile`) already has a block forwarding the **root domain**
(`mygame-quiz.ru`, `www.mygame-quiz.ru`) straight to `host.docker.internal:8088` (i.e. this stack's
`web` gateway) for everything except `/livekit/*` (LiveKit stays with Leaders). TLS is already
provisioned for that domain. **GAMEHUB is reached at https://mygame-quiz.ru** — the same domain
Leaders itself used to answer on directly.

A verbatim copy of that live block is kept at `deploy/gamehub/leaders-caddy-reference.snippet` purely
as a disaster-recovery reference (e.g. if `/root/leaders/deploy/Caddyfile` is ever rebuilt from
scratch and needs re-populating) — do not re-apply it if the block is already there.

> Games get a path under this same domain rather than their own subdomain — done for `example-game`,
> Spellforge (`/cards/`) and Svoyak (`/svoyak/`, see its own section above); CIVA is still on the
> legacy per-port model (`status: 'maintenance'` in the hub's registry so it doesn't ship a broken Play
> button — see `docs/ARCHITECTURE.md`'s Hub section for the `path`-vs-`externalPort` mechanics).

## Updating

```sh
git -C /root/gamehub pull && cd /root/gamehub/deploy/gamehub && docker compose up -d --build
```

## Rollback (GAMEHUB only — Leaders/projectflow untouched)

```sh
cd /root/gamehub/deploy/gamehub && docker compose down
```

Nothing to undo on the Leaders side — its Caddyfile forwarding `mygame-quiz.ru` to `:8088` predates
this stack and isn't touched by deploying/rolling back GAMEHUB. `docker compose down` alone just
means that domain 502s until GAMEHUB is brought back up.

## Notes
- Resource use: auth/social/chat/community are tiny Node processes; the web is static; `postgres` is
  the heaviest addition. Watch free RAM on this box (shared with Leaders + projectflow).
- `social`/`chat` run their Socket.io servers on custom paths (`/social.io/`, `/chat.io/`), not the
  default `/socket.io/` — that path is reserved for the game lobby's own socket, on the same shared
  origin (see `docs/ARCHITECTURE.md`).
- **JWT issuer is now `gamehub`** (was `civa` — changed 2026-07-16, `JWT_ISSUER: gamehub` in this
  compose's five service blocks + `deploy/civa-game/docker-compose.yml`). The SDK's `localStorage`
  session key is now `gamehub.session` (was `civa.session`). Both were left unchanged during the
  original GAMEHUB rename specifically to avoid invalidating live sessions — that tradeoff was
  revisited and the user explicitly accepted the one-time logout. **Deploy consequence:** every
  service reading `JWT_ISSUER` verifies tokens by issuer match (`jose`'s `jwtVerify(..., {issuer})`
  hard-rejects a mismatch) — auth/social/chat/community/orchestrator must all redeploy **together**,
  not one at a time, or requests between an old-issuer service and a new-issuer service fail. Every
  token issued before this deploy (`iss: 'civa'`) stops verifying the instant the new build is live —
  every logged-in user is signed out and must log in again (their account/data is untouched, only the
  session). Postgres user/db/password stay `civa/civa/civa` — a separate, unrelated credential; not
  part of this change.

## Spellforge (cards) — карточная игра

Отдельный репозиторий (не в этом монорепо), on-demand стек по образцу `deploy/civa-game`. Первый
деплой:

```sh
# 1) Код игры на сервер (путь /root/cards зашит в манифест оркестратора и его volume-маунт).
git clone <cards-repo-url> /root/cards

# 2) Секреты и образы игры.
cd /root/cards/deploy && cp .env.example .env   # выставить CARDS_JWT_SECRET и CARDS_PG_PASSWORD
bash build-images.sh

# 3) Обновлённая платформа (Caddyfile получил /cards-io/* и /cards/*; оркестратор — манифест cards).
git -C /root/gamehub pull
cd /root/gamehub/deploy/gamehub && docker compose up -d --build web orchestrator

# 4) Smoke.
curl -s -X POST localhost:8088/orchestrator/games/cards/enter   # {"ready":true} — стек поднялся
docker ps | grep cards-                                         # cards-postgres/server/web живы
curl -s localhost:8088/cards/ | head -c 60                      # SPA отдаётся
```

Обновление игры: `git -C /root/cards pull && bash /root/cards/deploy/build-images.sh && cd
/root/cards/deploy && docker compose up -d`. Оркестратор гасит стек после 10 минут без игроков
(`/cards-io/`-сокеты считаются через `GET /metrics` на `cards-server:8091`); данные Postgres
переживают stop/start на named volume `cards-postgres-data`.

## Своя игра (Svoyak) — квиз-баззер

Отдельный репозиторий (не в этом монорепо, `deploy/svoyak/Dockerfile` клонирует его при сборке
образа). Раздаётся по HTTPS через шлюз хаба на `https://mygame-quiz.ru/svoyak/` (**secure context**,
нужен для `getUserMedia` — голос/камера в игре) — прямой `http://<host>:8089` остаётся только как
dev-фолбэк (`ports: '8089:8089'` в `deploy/svoyak/docker-compose.yml`).

Три части этой маршрутизации должны катиться **вместе** (иначе ассеты с префиксом `/svoyak/*` 404):
Caddyfile-роут (`handle_path /svoyak/*`), сборка Свояка с `VITE_BASE_PATH=/svoyak/`, и
`packages/shared-types/src/gameCatalog.ts`'s `path: 'svoyak'`. Первый деплой:

```sh
# 1) Секреты и образ игры (тот же JWT_SECRET, что у платформы — см. deploy/gamehub/.env).
cd /root/gamehub/deploy/svoyak && cp .env.example .env
PLATFORM_SECRET=$(grep ^JWT_SECRET= ../gamehub/.env | cut -d= -f2)
sed -i "s/change-me-to-a-long-random-string/$PLATFORM_SECRET/" .env

# --no-cache: Dockerfile git-clone'ит репозиторий Свояка внутри сборки — без этого флага
# образ пересоберётся со СТАРЫМ кодом игры из кэша слоя git clone.
docker build --network=host --no-cache -t svoyak:latest .

# 2) Платформа уже несёт Caddy-роут /svoyak/* и path:'svoyak' в реестре — просто поднять оба стека.
cd /root/gamehub/deploy/gamehub && docker compose up -d web
cd /root/gamehub/deploy/svoyak && docker compose up -d --force-recreate

# 3) Smoke — стек on-demand, будим оркестратором.
curl -s -X POST localhost:8088/orchestrator/games/svoyak/enter        # {"ready":true}
curl -s localhost:8088/svoyak/ | grep -o "/svoyak/assets/[^\"']*"     # ассеты с правильным префиксом
curl -s -o /dev/null -w "%{http_code}" localhost:8088/svoyak/vendor/mygame-sdk.global.js   # 200
```

Обновление игры: пересобрать образ (`--no-cache`, шаг 1 выше) и
`docker compose up -d --force-recreate` в `deploy/svoyak`. Оркестратор гасит стек после 10 минут без
игроков (`GET /metrics` на `svoyak:8089`, путь пробы не меняется base-путём — он живёт в корне).
## Резервный маршрут для звонков через TURN/TLS

Для сети, в которой доступен только TCP 443, у GAMEHUB есть дополнительная конфигурация
`deploy/gamehub/compose.turn.yml`. Она включает встроенный TURN LiveKit. Браузер получает
временные учётные данные вместе с параметрами комнаты.

1. Выделите для TURN локальный IP с доступным TCP 443 и направьте A-запись выбранного поддомена
   (например, `turn.mygame-quiz.ru`) на соответствующий публичный IP. Существующий HTTPS-сервис
   должен слушать свой адрес. Привязка `0.0.0.0:443` займёт и дополнительный адрес.
2. Подготовьте сертификат выбранного домена. В каталоге `TURN_CERT_DIR` должны быть читаемые
   LiveKit файлы `fullchain.pem` и `privkey.pem`. При использовании Certbot разместите там реальные
   файлы, поскольку ссылки на каталог `archive` за пределами монтирования не разрешатся.
   При обновлении сертификата запланируйте перезапуск LiveKit с учётом активных звонков.
3. В окружении Compose задайте `TURN_DOMAIN`, `TURN_BIND_IP` и абсолютный `TURN_CERT_DIR`.
   Из `deploy/gamehub` проверьте `docker compose -f docker-compose.yml -f compose.turn.yml config --quiet`.
   При развёртывании используйте оба файла. Открытыми остаются прямые RTC-порты из `livekit.yaml`.
4. При приёмке подключите два клиента через HTTPS. Ограничьте тестовый клиент маршрутом
   `iceTransportPolicy: 'relay'` и проверьте входящий звук и первый кадр. В выбранной ICE-паре
   локальный кандидат этого клиента должен иметь тип `relay` с транспортом TURN/TLS.
