-- How hard the database works (2027-01-02): six numbers a minute, and each time it was too much for too long. Numbers alone: no query, no
-- table, nobody's name. Times as in 0001.

CREATE TABLE loads (
  minute  INTEGER PRIMARY KEY,           -- as the minute of runs; two weeks are kept
  used    INTEGER NOT NULL,              -- connections held,
  most    INTEGER NOT NULL,              -- of as many as the database takes
  busy    INTEGER NOT NULL,              -- questions of the portal and the apps being answered that moment,
  api     INTEGER NOT NULL,              -- of the connections they had open
  slow_ms INTEGER NOT NULL,              -- how long the longest of those had taken already
  stuck   INTEGER NOT NULL               -- transactions left open and idle for over a minute
) WITHOUT ROWID;

-- Kept for good, as the outages are.
CREATE TABLE strains (
  id         INTEGER PRIMARY KEY,        -- the minute it was known in
  started_at INTEGER NOT NULL,           -- the first look that was too much
  ended_at   INTEGER,                    -- the first of the good ones it ended with
  why        TEXT NOT NULL,              -- 'full', 'slow' or 'full,slow'
  worst      TEXT NOT NULL,              -- the highest of each number meanwhile (load.ts › Load)
  told_at    INTEGER                     -- a phone took the ring
);
CREATE INDEX strains_open ON strains (id) WHERE ended_at IS NULL;
