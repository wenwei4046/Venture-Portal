-- The watch's own record (D1): what it saw of the three places, when something stopped and came back, and whose phone it told.
-- Nothing of Venture's is kept — no customer, no name, not a word of an answer: times, HTTP statuses and error codes alone.
-- Every time is milliseconds since 1970, on the minute the check belongs to.

-- How each place stands.
CREATE TABLE places (
  place      TEXT PRIMARY KEY CHECK (place IN ('web', 'auth', 'db')),
  down       INTEGER NOT NULL DEFAULT 0 CHECK (down IN (0, 1)),
  asked_at   INTEGER NOT NULL,
  fails      REAL NOT NULL DEFAULT 0,    -- missed answers in a row; one after the watch itself stood still counts half
  oks        INTEGER NOT NULL DEFAULT 0, -- good answers in a row
  first_fail INTEGER,                    -- where this run of missed answers began
  first_ok   INTEGER,                    -- where this run of good answers began
  last_ok    INTEGER,
  last_ok_ms INTEGER,                    -- how long that good answer took
  answer     TEXT,                       -- the last one (check.ts › Answer)
  build      TEXT,                       -- the web's: the build that last answered,
  build_at   INTEGER                     -- and since when
);

-- A problem: from the first missed answer to the third good one. What stops within ten minutes of its start belongs to it.
CREATE TABLE incidents (
  id         INTEGER PRIMARY KEY,        -- the minute it was opened in: no more than one is
  started_at INTEGER NOT NULL,           -- the first missed answer
  opened_at  INTEGER NOT NULL,           -- the second: it counts as down
  ended_at   INTEGER,                    -- the first of the good answers it ended with
  closed_at  INTEGER,                    -- the third: it counts as back
  build      TEXT,                       -- the portal's build when it started,
  build_at   INTEGER                     -- and since when that one had been live
);
CREATE INDEX incidents_open ON incidents (id) WHERE closed_at IS NULL;

CREATE TABLE incident_places (
  incident_id INTEGER NOT NULL REFERENCES incidents (id),
  place       TEXT NOT NULL CHECK (place IN ('web', 'auth', 'db')),
  started_at  INTEGER NOT NULL,          -- this time, where it came back and fell again
  ended_at    INTEGER,
  saw         TEXT NOT NULL,             -- the evidence: each new kind of answer, with the minute it first came
  last_ok     INTEGER,                   -- the last good answer before it stopped
  last_ok_ms  INTEGER,
  PRIMARY KEY (incident_id, place)
);

-- Each time there was something to tell the phones. The words are made as it is sent, so that they are true then (words.ts).
CREATE TABLE notices (
  id          INTEGER PRIMARY KEY,
  incident_id INTEGER REFERENCES incidents (id),
  phone_id    INTEGER,                   -- a test's: that phone alone
  kind        TEXT NOT NULL CHECK (kind IN ('down', 'again', 'up', 'test')),
  places      TEXT NOT NULL,             -- what it was about: 'auth,db'
  made_at     INTEGER NOT NULL,
  sent_at     INTEGER,                   -- the first phone took it
  done_at     INTEGER,                   -- nobody is told of it any more
  seen_at     INTEGER,                   -- somebody pressed 收到 on it
  UNIQUE (incident_id, made_at)          -- one word a minute about one problem
);
CREATE INDEX notices_due ON notices (id) WHERE done_at IS NULL;
CREATE INDEX notices_tests ON notices (phone_id, id) WHERE kind = 'test';

CREATE TABLE sends (
  notice_id INTEGER NOT NULL REFERENCES notices (id),
  phone_id  INTEGER NOT NULL,
  phone     TEXT NOT NULL,               -- its kind, kept after the phone is taken off
  at        INTEGER NOT NULL,            -- the last try
  tries     INTEGER NOT NULL,
  ok        INTEGER NOT NULL CHECK (ok IN (0, 1)),
  status    INTEGER,                     -- the push service's refusal: its status, and its own words
  reason    TEXT,
  PRIMARY KEY (notice_id, phone_id)
);

-- The owner's phones, each put here by 是我的 on /status, behind Cloudflare Access. Of one that only asks nothing is kept.
CREATE TABLE phones (
  -- Never given twice: 移除 on a page left open must not take off another.
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,               -- the kind of device (phone.ts › DEVICES), never a person
  key_hash  TEXT NOT NULL UNIQUE,        -- SHA-256 of the key the phone made for itself
  endpoint  TEXT NOT NULL,
  p256dh    TEXT NOT NULL,
  auth      TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  heard_at  INTEGER NOT NULL,            -- when it last said it is still itself
  proved_at INTEGER,                     -- when its push service last took something for this address
  gone_at   INTEGER                      -- its push service will take nothing for this address any more
);

-- One row a minute, two weeks of them: the key is the cron's own minute, so one delivered twice is worked once.
CREATE TABLE runs (
  minute  INTEGER PRIMARY KEY,
  until   INTEGER NOT NULL,              -- it has its turn until then, by the clock
  answers TEXT                           -- NULL: it never got as far as its answers
) WITHOUT ROWID;
