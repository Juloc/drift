-- The Sakura pass: what a person's finished races gave, one row per person and map. The numbers are what the page reported: the server does not
-- drive the race again yet (docs/PLAN-SAKURA.md step 3), so `checked` stays false and no board shows these rows until it does.
-- user_id is a hub person or a games account (no foreign key, as the other tables of the game since 008: Drift.Owners deletes by owner).
create table drift_pass_result (
  user_id uuid not null,
  map     text not null check (map in ('sakura')),
  laps    smallint not null check (laps between 1 and 9),
  ms      integer not null check (ms > 0),              -- the fastest finished race, milliseconds
  score   integer not null check (score >= 0),          -- the highest drift score of one race
  car_id  smallint not null check (car_id >= 0),        -- the car of the fastest race (the pass's own list)
  runs    integer not null default 1 check (runs > 0),  -- finished races reported
  checked boolean not null default false,
  set_at  timestamptz not null default now(),
  primary key (user_id, map)
);
