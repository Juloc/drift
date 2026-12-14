-- A private lobby of the Sakura pass (docs/PLAN-SAKURA-ONLINE.md section 4). owner_id is a hub person or a games account
-- (no foreign key, as the game's other tables since 008: Drift.Owners deletes and exports by owner).
-- The code is what friends type: 6 characters from 32 without look-alikes (no 0, 1, I, O). It is short on purpose and guarded by the
-- limit on join tries; the id (a random uuid) is what the socket carries. A code is free again once its room has ended.
create table drift_pass_room (
  id          uuid primary key,
  owner_id    uuid not null,
  code        text not null check (code ~ '^[2-9A-HJ-NP-Z]{6}$'),
  max_players smallint not null default 16 check (max_players between 2 and 16),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  ended_at    timestamptz
);
create unique index drift_pass_room_code on drift_pass_room (code) where ended_at is null;
create index drift_pass_room_owner on drift_pass_room (owner_id);
