# @mygame/example-game

Run `pnpm dev:back` and `pnpm dev:example` from the repository root. Open
<http://localhost:5190> to register or log in directly. For SSO, start the hub with
`pnpm --filter @mygame/hub dev` and launch Example Game from <http://localhost:5180>.

The example exercises achievements, presence, chat, playtime, changelog and discussions.
Vite uses SDK source for hot reload and the built package in production. Run `pnpm build` at
the workspace root to build both. Set `VITE_HUB_URL` when deploying on a separate origin.

Open [Киноклуб](http://127.0.0.1:5190/?studio=1) and select **Репетиция без входа**
to try the lobby-to-quiz transition without backend services. For a live room, start
LiveKit with `docker compose -f infra/docker-compose.yml up -d livekit`, sign in, and send
the room link to another player. **Камера с телефона** creates a second link for the same
account with the microphone and speaker off on that device. A physical phone needs a
reachable HTTPS game and platform endpoint with LiveKit configured for the network.

See the [SDK guide](../../packages/sdk/README.md) to add your game.
