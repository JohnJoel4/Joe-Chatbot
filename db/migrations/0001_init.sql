-- JoeChatbot initial schema.
-- All application tables live in the dedicated "app" schema so they are not
-- exposed by any auto-generated REST layer (for example Supabase's Data API,
-- which only serves the "public" schema by default).

create extension if not exists pgcrypto;
create extension if not exists citext;

create schema if not exists app;

create table app.users (
  id              uuid primary key default gen_random_uuid(),
  email           citext unique,
  password_hash   text,
  display_name    text not null default '',
  is_guest        boolean not null default false,
  role            text not null default 'user' check (role in ('user', 'admin')),
  status          text not null default 'active' check (status in ('active', 'suspended')),
  failed_logins   integer not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  constraint registered_users_have_credentials
    check (is_guest or (email is not null and password_hash is not null))
);

create table app.sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references app.users(id) on delete cascade,
  token_hash    text not null unique,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  user_agent    text not null default ''
);
create index sessions_user_idx on app.sessions(user_id);
create index sessions_expires_idx on app.sessions(expires_at);

create table app.user_preferences (
  user_id           uuid primary key references app.users(id) on delete cascade,
  theme             text not null default 'system' check (theme in ('system', 'light', 'dark')),
  default_provider  text,
  default_model     text,
  memory_enabled    boolean not null default true,
  send_on_enter     boolean not null default true,
  updated_at        timestamptz not null default now()
);

create table app.provider_credentials (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references app.users(id) on delete cascade,
  provider           text not null,
  ciphertext         text not null,
  iv                 text not null,
  auth_tag           text not null,
  key_version        integer not null default 1,
  key_hint           text not null,
  status             text not null default 'unverified' check (status in ('valid', 'invalid', 'unverified')),
  last_error         text,
  last_validated_at  timestamptz,
  models             jsonb not null default '[]'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, provider)
);

create table app.conversations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references app.users(id) on delete cascade,
  title            text not null default 'New chat',
  title_generated  boolean not null default false,
  archived         boolean not null default false,
  system_prompt    text not null default '',
  temperature      real check (temperature is null or (temperature >= 0 and temperature <= 2)),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now()
);
create index conversations_user_recent_idx on app.conversations(user_id, archived, last_message_at desc);

create table app.messages (
  id               uuid primary key default gen_random_uuid(),
  seq              bigserial not null,
  conversation_id  uuid not null references app.conversations(id) on delete cascade,
  user_id          uuid not null references app.users(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null default '',
  provider         text,
  model            text,
  status           text not null default 'complete' check (status in ('complete', 'streaming', 'stopped', 'error')),
  error            text,
  input_tokens     integer,
  output_tokens    integer,
  latency_ms       integer,
  created_at       timestamptz not null default now()
);
create index messages_conversation_idx on app.messages(conversation_id, seq);
create index messages_user_idx on app.messages(user_id);

create table app.usage_records (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references app.users(id) on delete cascade,
  conversation_id     uuid references app.conversations(id) on delete set null,
  provider            text not null,
  model               text not null,
  kind                text not null check (kind in ('chat', 'title', 'validate')),
  success             boolean not null,
  error_code          text,
  input_tokens        integer,
  output_tokens       integer,
  estimated_cost_usd  numeric(14, 8),
  latency_ms          integer,
  created_at          timestamptz not null default now()
);
create index usage_user_time_idx on app.usage_records(user_id, created_at desc);
create index usage_time_idx on app.usage_records(created_at desc);

create table app.user_memories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app.users(id) on delete cascade,
  content     text not null,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index user_memories_user_idx on app.user_memories(user_id);

create table app.rate_limits (
  bucket        text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (bucket, window_start)
);

create table app.security_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references app.users(id) on delete set null,
  event       text not null,
  ip_hash     text,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index security_events_time_idx on app.security_events(created_at desc);

-- Defence in depth: nothing outside the application role should read these tables.
revoke all on schema app from public;
