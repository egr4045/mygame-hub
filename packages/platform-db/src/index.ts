/**
 * @mygame/platform-db — shared Postgres plumbing for the platform services (auth, social, chat).
 *
 * It provides only infrastructure: a connection pool, the platform schema migration, and an ordered
 * write queue. The concrete store adapters (account / social / invite) live in each service next to
 * their port interfaces — this package never imports service logic (ports & adapters layering).
 *
 * Persistence model: each service keeps its in-memory working set authoritative for *reads* (the hot
 * friends/presence path stays fast and synchronous) and mirrors every *write* to Postgres through the
 * WriteQueue. On boot the service hydrates its memory from Postgres. So a restart no longer loses
 * data, and the realtime path never blocks on the database.
 */
import { Pool } from 'pg';
import type { Logger } from '@mygame/shared-types';

export { Pool };
export type { PoolClient, QueryResult } from 'pg';

/** A pooled Postgres connection from `DATABASE_URL` (e.g. `postgres://civa:civa@localhost:5432/civa`). */
export const createPool = (databaseUrl: string): Pool => new Pool({ connectionString: databaseUrl, max: 10 });

/**
 * The platform schema. Idempotent (`IF NOT EXISTS`), so it is safe to run on every boot. The
 * `accounts` table is shared by auth (authoritative for profile fields) and social (refreshes
 * display names for the friends list).
 */
export const runMigrations = async (pool: Pool): Promise<void> => {
  // PostgreSQL runs this single multi-statement query in one implicit transaction.
  // Serialize startup across services, including the first CREATE TABLE on an empty database.
  await pool.query(`
    SELECT pg_advisory_xact_lock(hashtext('mygame.platform-db.schema'));

    CREATE TABLE IF NOT EXISTS accounts (
      id            TEXT PRIMARY KEY,
      display_name  TEXT NOT NULL,
      telegram_id   TEXT UNIQUE,
      vk_id         TEXT UNIQUE,
      avatar_icon   TEXT,
      achievements  JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- Profile customization, added after accounts already had real rows — ALTER (not a fresh
    -- CREATE TABLE shape) so existing accounts/friendships/etc. aren't lost, unlike the earlier
    -- messages-table redesign which predated any real data.
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wallpaper TEXT;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS title_achievement JSONB;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS favorite_game_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS password_hash TEXT;
    UPDATE accounts SET password_hash = '' WHERE password_hash IS NULL;
    ALTER TABLE accounts ALTER COLUMN password_hash SET NOT NULL;
    -- The platform's one privileged tier (apps/admin). A bare boolean, not a role enum -- exactly one
    -- tier was ever asked for; widen into a real role column later if a second tier is ever needed.
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false;
    -- Short, human-dictatable friend code (e.g. "K7W2PX"), unique per account. Backfilled in app
    -- (auth) for rows that predate it — a per-row unique value can't be generated cleanly in DDL.
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS friend_code TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_friend_code_idx ON accounts (friend_code);

    CREATE TABLE IF NOT EXISTS friendships (
      lo            TEXT NOT NULL,
      hi            TEXT NOT NULL,
      accepted      BOOLEAN NOT NULL DEFAULT false,
      requested_by  TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (lo, hi)
    );

    -- Directed: only the blocker can remove their own block. Does not touch the friendships table --
    -- blocking hides presence/activity and rejects new requests without deleting the underlying
    -- friend edge, so unblocking silently restores visibility with no re-friending step.
    CREATE TABLE IF NOT EXISTS blocks (
      blocker       TEXT NOT NULL,
      blocked       TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (blocker, blocked)
    );
    CREATE INDEX IF NOT EXISTS blocks_blocked_idx ON blocks (blocked);

    -- Which notifications an account has already read. Only the *marker* lives here: the content of
    -- every notification kind is already durable in its own home (friendships for requests, the chat
    -- call-log for missed calls, accounts.achievements, invites), so copying it would duplicate state
    -- that can then drift from the truth. The key column is a stable synthetic id minted by the
    -- client from the source row (e.g. friend-req:<accountId>, missed:<conversationId>:<at>), which
    -- is what makes read-state agree across devices.
    CREATE TABLE IF NOT EXISTS notification_reads (
      account_id    TEXT NOT NULL,
      key           TEXT NOT NULL,
      read_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (account_id, key)
    );
    -- Bounded per account by a prune-on-write (see services/social/src/pgReads.ts): markers for
    -- sources that have themselves aged out would otherwise accumulate forever.
    CREATE INDEX IF NOT EXISTS notification_reads_account_read_at_idx
      ON notification_reads (account_id, read_at DESC);

    CREATE TABLE IF NOT EXISTS invites (
      code          TEXT PRIMARY KEY,
      game          TEXT NOT NULL,
      game_name     TEXT NOT NULL,
      room          TEXT NOT NULL,
      role          TEXT NOT NULL,
      inviter       TEXT NOT NULL,
      inviter_name  TEXT NOT NULL,
      expires_at    BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS invites_expires_at_idx ON invites (expires_at);

    -- Chat: a conversation is either a 2-member 'dm' or a named 'group' with mutable membership.
    -- Membership carries per-member read state, so a message has no per-recipient row to update —
    -- "read" is "created_at <= my last_read_at".
    CREATE TABLE IF NOT EXISTS conversations (
      id            TEXT PRIMARY KEY,
      type          TEXT NOT NULL, -- 'dm' | 'group'
      name          TEXT,          -- set for groups; null for dm (name is derived client-side)
      created_at    BIGINT NOT NULL
    );
    -- group only: the creator, who alone may remove *other* members. Null for dm.
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS owner_id TEXT;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS admins JSONB DEFAULT '[]'::jsonb;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned_message_id TEXT;

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id  TEXT NOT NULL,
      account_id       TEXT NOT NULL,
      last_read_at     BIGINT NOT NULL,
      PRIMARY KEY (conversation_id, account_id)
    );
    CREATE INDEX IF NOT EXISTS conversation_members_account_idx ON conversation_members (account_id);

    CREATE TABLE IF NOT EXISTS messages (
      id               TEXT PRIMARY KEY,
      conversation_id  TEXT NOT NULL,
      sender_id        TEXT NOT NULL,
      text             TEXT NOT NULL,
      created_at       BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, created_at);
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id TEXT;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT '[]'::jsonb;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;
    -- Edit/delete (epoch ms, matching created_at). Deletes are tombstones -- text/attachments are
    -- blanked but the row survives so reply chains and ordering stay stable.
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at BIGINT;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at BIGINT;

    -- Playtime per (account, game), owned by auth. last_played_at is written on game launch;
    -- seconds_played accrues from in-game SDK heartbeats, clamped server-side so a gap or closed
    -- tab never over-credits (last_heartbeat_at is the window anchor).
    CREATE TABLE IF NOT EXISTS game_stats (
      account_id        TEXT NOT NULL,
      game_id           TEXT NOT NULL,
      seconds_played    BIGINT NOT NULL DEFAULT 0,
      last_played_at    BIGINT,
      last_heartbeat_at BIGINT,
      PRIMARY KEY (account_id, game_id)
    );
    CREATE INDEX IF NOT EXISTS game_stats_account_idx ON game_stats (account_id);

    -- Community: per-game changelog (curated — see @mygame/community's admin allowlist).
    CREATE TABLE IF NOT EXISTS changelog (
      id            TEXT PRIMARY KEY,
      game_id       TEXT NOT NULL,
      version       TEXT NOT NULL,
      title         TEXT NOT NULL,
      body          TEXT NOT NULL,
      published_at  BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS changelog_game_idx ON changelog (game_id, published_at DESC);

    -- Community: per-game discussion forum. Any logged-in account may start a thread or reply (same
    -- trust model as chat); author_name is denormalized at write time (community has no cross-service
    -- account lookup), mirroring chat's senderName.
    CREATE TABLE IF NOT EXISTS discussion_threads (
      id            TEXT PRIMARY KEY,
      game_id       TEXT NOT NULL,
      author_id     TEXT NOT NULL,
      author_name   TEXT NOT NULL,
      title         TEXT NOT NULL,
      created_at    BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS discussion_threads_game_idx ON discussion_threads (game_id, created_at DESC);
    -- Admin moderation (apps/admin) soft-deletes rather than hard-deletes UGC — worth being able to
    -- see "removed by admin" during an investigation rather than content silently vanishing.
    ALTER TABLE discussion_threads ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS discussion_posts (
      id            TEXT PRIMARY KEY,
      thread_id     TEXT NOT NULL,
      author_id     TEXT NOT NULL,
      author_name   TEXT NOT NULL,
      body          TEXT NOT NULL,
      created_at    BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS discussion_posts_thread_idx ON discussion_posts (thread_id, created_at ASC);
    ALTER TABLE discussion_posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

    -- Small fixed set of admin-editable platform settings (apps/admin) — a key-value table so adding a
    -- new known key never needs a schema migration.
    CREATE TABLE IF NOT EXISTS platform_settings (
      key           TEXT PRIMARY KEY,
      value         TEXT NOT NULL,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Achievement DISPLAY catalog (name/description/icon/color), owned by auth. Separate from the
    -- per-account unlocks (accounts.achievements): unlocks are just (game_id, achievement_id) facts,
    -- and only the game knows what those ids mean. A game registers its catalog via the platform so
    -- the hub can render a real showcase (locked+unlocked, with descriptions) for every game, not just
    -- CIVA. Same client-trust model as granting (v1) — a valid session may register a game's catalog.
    CREATE TABLE IF NOT EXISTS achievement_definitions (
      game_id        TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      name           TEXT NOT NULL,
      description    TEXT NOT NULL DEFAULT '',
      icon           TEXT NOT NULL DEFAULT '🏅',
      color          TEXT NOT NULL DEFAULT '#66c0f4',
      sort_order     INT  NOT NULL DEFAULT 0,
      PRIMARY KEY (game_id, achievement_id)
    );
    -- Seed CIVA's catalog (its game repo isn't in this monorepo, so it can't self-register yet). Idempotent:
    -- ON CONFLICT DO NOTHING leaves any later edit/registration untouched.
    INSERT INTO achievement_definitions (game_id, achievement_id, name, description, icon, color, sort_order) VALUES
      ('civa', 'first_blood', 'Первая кровь',  'Одержите свою первую победу.',  '🏆', '#ffd700', 0),
      ('civa', 'veteran',     'Ветеран',       'Сыграйте 100 матчей.',          '⚔',  '#c0c0c0', 1),
      ('civa', 'rich',        'Богач',         'Соберите 10 000 золота.',       '💰', '#ffb347', 2),
      ('civa', 'social',      'Душа компании', 'Добавьте 10 друзей.',           '🤝', '#66c0f4', 3),
      ('civa', 'night_owl',   'Сова',          'Сыграйте матч после полуночи.', '🦉', '#a020f0', 4)
    ON CONFLICT (game_id, achievement_id) DO NOTHING;

    -- Player suggestions ("предложить идею"), owned by community. A lightweight moderation queue with a
    -- status the author's admin moves through (new → accepted/rejected/implemented). Distinct from the
    -- discussion forum: no replies, just a triaged idea list surfaced in apps/admin.
    CREATE TABLE IF NOT EXISTS suggestions (
      id            TEXT PRIMARY KEY,
      author_id     TEXT NOT NULL,
      author_name   TEXT NOT NULL,
      body          TEXT NOT NULL,
      status        TEXT NOT NULL DEFAULT 'new',
      created_at    BIGINT NOT NULL,
      updated_at    BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS suggestions_created_idx ON suggestions (created_at DESC);
  `);
};

/**
 * Ordered, non-blocking write queue. Mutations apply to the in-memory working set synchronously; the
 * durable write is pushed here and runs in submission order, so callers (e.g. socket handlers) never
 * await the database. A failed write is logged, not thrown — the in-memory state stays correct and
 * the next write for that key overwrites it. Call `drain()` on shutdown to flush.
 */
export class WriteQueue {
  private tail: Promise<void> = Promise.resolve();
  constructor(private readonly logger: Logger) {}

  push(label: string, op: () => Promise<unknown>): void {
    this.tail = this.tail.then(op).then(
      () => undefined,
      (err: unknown) => this.logger.error('db write failed', { label, err: String(err) }),
    );
  }

  /** Resolve once every queued write so far has settled. */
  drain(): Promise<void> {
    return this.tail;
  }
}
