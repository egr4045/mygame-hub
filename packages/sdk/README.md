# @mygame/sdk

Use the same game ID in the SDK, the platform catalog and the orchestrator manifest.
The [example game](../../apps/example-game/src/App.tsx) demonstrates the React integration.

## Connect a game

In this workspace, depend on `@mygame/sdk` with `workspace:*`. For an external project, run
`pnpm --filter @mygame/sdk build` and `pnpm --dir packages/sdk pack`, then install the resulting
tarball in the game. ESM and CommonJS consumers use React 18.3 and React DOM 18.3 as peers.
For plain HTML, copy `dist/mygame-sdk.global.js` to the game and load it with a deferred script.
The same client is available as `window.mygame`.

```ts
import { mygame } from '@mygame/sdk';

mygame.configure({ hubUrl: 'https://hub.example' });
const url = new URL(location.href);
const handoff = url.searchParams.get('pt');
if (handoff) {
  url.searchParams.delete('pt');
  history.replaceState(history.state, '', url);
  const session = await mygame.auth.loginWithToken(handoff);
  if (!session) throw new Error('Open the game from the hub again');
}
mygame.init('my-game');
```

Configure the hub before the first auth request when hosting on another origin. Games sharing the
production gateway can use the defaults. Local development with separate services accepts
`authUrl`, `socialUrl`, `chatUrl`, `communityUrl` and `orchestratorUrl` overrides. Supply the direct
orchestrator base for a standalone service. A gateway serves it at `<hubUrl>/orchestrator`.

A game server that redeems a handoff passes the resulting session to `mygame.auth.adoptSession(session)`.
A direct visitor can use `mygame.auth.login` or `register`. After login, the client connects chat and
friends and starts playtime for the initialized game. Set the current room with `mygame.social.setActivity`
and send invitations with `mygame.social.createInvite` or `mygame.social.inviteFriend`.
When a single-page host removes the game, call `mygame.destroy()`. The login is available for the
next game. Use `mygame.auth.logout()` to sign out. Embedded pages with blocked browser storage
keep the current session in memory. Missed calls and recent notifications use account-specific
storage keys. Older unscoped entries stay under their original keys and have no verified owner.

The overlay mounts in Shadow DOM. Hosts can override `--mg-*` CSS variables, such as `--mg-accent`
and `--mg-font`, on the page root. React hosts can use the exported `mg` tokens in their own panels.

## Add the game to GAMEHUB

1. Add its ID, display name, launch path and development port to the [catalog](../shared-types/src/gameCatalog.ts).
   Both the hub and admin read it.
2. For path-based hosting, set the game's asset base and add its route to the [gateway](../../deploy/gamehub/Caddyfile).
3. For an on-demand server, add a [manifest entry](../../services/orchestrator/src/config.ts), its Compose
   stack and an activity endpoint returning the current player count.
