# GAMEHUB

GAMEHUB is a browser-game launcher with shared accounts, friends, chat, calls and on-demand game servers.
Games integrate through `@mygame/sdk`. The hub and admin panel share a [game catalog](packages/shared-types/src/gameCatalog.ts).

## Local development

Use Node.js 20+ and the workspace version of pnpm (9.15.9). Enable the Corepack shim with
`corepack enable pnpm` and check `pnpm --version` before running Turbo.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm typecheck
pnpm lint
```

Run `pnpm dev:back`, `pnpm --filter @mygame/hub dev` and `pnpm dev:example` in separate terminals.
The hub opens at <http://localhost:5180> and the example game at <http://localhost:5190>.
The backend uses memory by default. For persistent data and local voice calls, run `pnpm infra:up`
and export the service settings from [.env.example](.env.example). The orchestrator uses Docker
to start managed games. The optional Redis service runs with Compose profile `redis`.

## Workspace

| Location | Responsibility |
| --- | --- |
| `apps/hub`, `apps/admin` | Player launcher and platform administration |
| `apps/example-game` | Runnable SDK integration with login, achievements, activity and chat |
| `packages/sdk`, `packages/ui-kit` | Embeddable client, overlay and shared theme |
| `services/` | Accounts and playtime, presence, messaging, game content and game servers |
| `packages/` | Wire schemas, shared contracts, JWT, persistence, bot client and test adapters |

[Острова — правила, генерация поля и локальный запуск](apps/islands/README.md)

## Guides

- [Embed the SDK and add a game](packages/sdk/README.md)
- [Service architecture](docs/ARCHITECTURE.md) and [conventions](docs/CONVENTIONS.md)
- [Server-side SSO exchange](docs/SSO-FEDERATION.md)
- [Deployment](deploy/DEPLOY.md) and [server layout](docs/SERVER.md)
