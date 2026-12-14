-- The career of the Sakura game (docs/CONCEPT-GAME.md section 2, docs/ARCHITECTURE.md section 12): credits, experience, owned cars and the parts on each.
-- user_id is a hub person or a games account (no foreign key to either, as the game's other tables since 008: Drift.Owners deletes and exports by owner);
-- the career's own tables hang on the wallet, so a wallet that goes takes its cars, parts and ledger with it.
-- Cars and parts are named as game/sakura/career.json names them (a car's key; a part as slot and id); the server checks every name against that file,
-- the columns only hold what a key can look like. No price is stored: the ledger says what was paid.

-- The wallet: one row per player, made at the first thing that is kept (a purchase, an earning). Credits can never go below nothing.
create table drift_career (
  user_id    uuid primary key,
  credits    bigint not null default 0 check (credits >= 0),
  xp         bigint not null default 0 check (xp >= 0),       -- the driver level is read from it (career.json levels)
  car        text not null check (car ~ '^[a-z0-9-]{1,32}$'),  -- the selected car, one of the owned ones
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table drift_career_car (
  user_id   uuid not null references drift_career on delete cascade,
  car       text not null check (car ~ '^[a-z0-9-]{1,32}$'),
  bought_at timestamptz not null default now(),
  primary key (user_id, car)
);

-- A part a player owns for one of their cars. It stays owned when it is taken off; at most one part of a slot is fitted (no row fitted: the stock part).
create table drift_career_part (
  user_id   uuid not null,
  car       text not null,
  slot      text not null check (slot ~ '^[a-z0-9-]{1,32}$'),
  part      text not null check (part ~ '^[a-z0-9-]{1,32}$'),
  fitted    boolean not null default false,
  bought_at timestamptz not null default now(),
  primary key (user_id, car, slot, part),
  foreign key (user_id, car) references drift_career_car on delete cascade
);
create unique index drift_career_part_fitted on drift_career_part (user_id, car, slot) where fitted;

-- Every change of a player's credits, so a balance can be explained: the amounts of a player add up to the wallet's credits, and `balance` is what the
-- wallet held after the line. One event is one line: the same reason and reference never pay (or cost) twice.
create table drift_career_ledger (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references drift_career on delete cascade,
  amount    integer not null check (amount <> 0),   -- credits: earned above nothing, spent below
  reason    text not null check (reason ~ '^[a-z_]{1,24}$'),
  reference text not null check (length(reference) between 1 and 100),
  balance   bigint not null check (balance >= 0),
  at        timestamptz not null default now(),
  unique (user_id, reason, reference)
);
create index drift_career_ledger_day on drift_career_ledger (user_id, at);
