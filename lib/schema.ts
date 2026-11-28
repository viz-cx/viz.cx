// Applied at boot by instrumentation.ts (ensureSchema). Every statement is
// idempotent. Mongo TTL indexes (sessions.expiresAt, nonces.createdAt) are
// replaced by delete-on-write in lib/session.ts and app/api/auth/*.
export const SCHEMA = `
create table if not exists profiles (
  account text primary key,
  about text,
  preferred_lang text check (preferred_lang in ('en','ru')),
  created_at timestamptz not null default now()
);
create table if not exists posts (
  id bigint generated always as identity primary key,
  author text not null,
  slug text not null,
  lang text not null check (lang in ('en','ru')),
  title text not null,
  blocks jsonb not null,
  tags text[] not null default '{}',
  excerpt text not null default '',
  cover_image text,
  status text not null check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (author, slug)
);
create index if not exists posts_public_idx on posts (lang, created_at desc)
  where status = 'published' and deleted_at is null;
create index if not exists posts_tags_idx on posts using gin (tags);
create table if not exists comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references posts(id),
  author text not null,
  parent_id bigint references comments(id),
  body text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists comments_post_idx on comments (post_id, created_at);
create table if not exists follows (
  follower text not null,
  following text not null,
  created_at timestamptz not null default now(),
  primary key (follower, following)
);
create table if not exists sessions (
  token_hash text primary key,
  account text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists nonces (
  nonce text primary key,
  account text not null,
  created_at timestamptz not null default now()
);
-- ActivityPub. Fedify's own fedify_kv_v2 / fedify_message_v2 tables are
-- created by @fedify/postgres itself (lazily, on first use).
create table if not exists ap_keys (
  account text not null references profiles(account),
  type text not null,               -- 'RSASSA-PKCS1-v1_5' | 'Ed25519'
  private_key jsonb not null,       -- JWK; minted lazily on first actor fetch
  public_key jsonb not null,
  primary key (account, type)
);
create table if not exists ap_followers (
  account text not null references profiles(account),
  actor_id text not null,
  inbox_id text not null,
  shared_inbox_id text,
  handle text not null,             -- alice@mastodon.social, display only
  created_at timestamptz not null default now(),
  primary key (account, actor_id)
);
create table if not exists ap_reactions (
  post_id bigint not null references posts(id),
  actor_id text not null,
  type text not null check (type in ('like','announce')),
  primary key (post_id, actor_id, type)
);
alter table comments add column if not exists remote_actor text;
alter table comments add column if not exists remote_handle text;
alter table comments add column if not exists remote_object text;
-- Separate from the ALTER so re-running is a no-op either way. Nullable, so
-- local comments (all NULL) don't collide; makes inbound Create idempotent.
create unique index if not exists comments_remote_object_idx on comments (remote_object);
-- Outbound follows: a local account following a remote actor. inbox_id is kept
-- so Undo(Follow) needs no fetch; accepted flips on the remote's Accept.
create table if not exists ap_following (
  account text not null references profiles(account),
  actor_id text not null,
  inbox_id text not null,
  handle text not null,             -- alice@mastodon.social, display only
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (account, actor_id)
);
create index if not exists ap_following_actor_idx on ap_following (actor_id);
-- Top-level public posts from followed actors, as plain text plus a link back.
-- One row per remote object, shared by every local follower of that actor.
create table if not exists ap_remote_posts (
  object_id text primary key,
  actor_id text not null,
  title text,
  body text not null,
  url text not null,
  published_at timestamptz not null
);
create index if not exists ap_remote_posts_actor_idx on ap_remote_posts (actor_id, published_at desc);
-- Link aggregator: a post may point at an external URL; posts and comments
-- carry a denormalized score kept in step with votes by lib/votes.ts.
alter table posts add column if not exists url text;
alter table posts add column if not exists score integer not null default 0;
alter table comments add column if not exists score integer not null default 0;
create table if not exists votes (
  kind text not null check (kind in ('post','comment')),
  target_id bigint not null,
  account text not null,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (kind, target_id, account)
);
create index if not exists posts_url_idx on posts (url) where url is not null;
-- VIZ award totals, cached from the chain indexer (lib/award-cache.ts) so
-- listings can show and rank by them without one API call per card.
alter table posts add column if not exists award_count integer not null default 0;
alter table posts add column if not exists award_viz double precision not null default 0;
alter table comments add column if not exists award_count integer not null default 0;
alter table comments add column if not exists award_viz double precision not null default 0;
-- Distinct on-chain voters per side (lib/award-cache.ts); score = ups - downs.
alter table posts add column if not exists ups integer not null default 0;
alter table posts add column if not exists downs integer not null default 0;
alter table comments add column if not exists ups integer not null default 0;
alter table comments add column if not exists downs integer not null default 0;
-- Reddit hot: 10x the votes is worth 2 days (172800s) of freshness.
-- "at time zone 'UTC'" keeps the expression immutable, which a generated column needs.
alter table posts add column if not exists hot double precision generated always as (
  sign(score) * log(greatest(abs(score), 1)::double precision)
  + extract(epoch from created_at at time zone 'UTC') / 172800.0) stored;
create index if not exists posts_hot_idx on posts (hot desc);
-- Communities. The owner is always a moderator; other mods are members with role 'mod'.
create table if not exists communities (
  name text primary key check (name ~ '^[a-z0-9_]{3,21}$'),
  title text not null,
  description text not null default '',
  owner text not null,
  created_at timestamptz not null default now()
);
create table if not exists community_members (
  community text not null references communities(name),
  account text not null,
  role text not null default 'member' check (role in ('member','mod')),
  created_at timestamptz not null default now(),
  primary key (community, account)
);
create index if not exists community_members_account_idx on community_members (account);
alter table posts add column if not exists community text references communities(name);
create index if not exists posts_community_idx on posts (community, created_at desc) where community is not null;
-- One-time Voice ("V" protocol) import, lib/voice-import.ts. voice_block = chain
-- block of the source op; (author, voice_block) is what viz://@acc/block/ resolves to.
alter table posts add column if not exists voice_block bigint;
alter table comments add column if not exists voice_block bigint;
create unique index if not exists posts_voice_idx on posts (author, voice_block) where voice_block is not null;
create unique index if not exists comments_voice_idx on comments (author, voice_block) where voice_block is not null;
create table if not exists voice_import (id boolean primary key default true check (id), seq bigint not null default 0, done boolean not null default false);
-- Effective Voice object per op, so edit/append events can rebuild a row. Drop with the import route.
create table if not exists voice_src (account text not null, block bigint not null, src jsonb not null, primary key (account, block));
`
