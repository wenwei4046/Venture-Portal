-- Venture's own work on a clock (2027-01-02): each job says, once it has run, how its steps went. Keys, times and error codes alone: not a
-- word of an error, no customer, nobody's name. Times as in 0001, but to the millisecond: they are the jobs' own.

-- Each job as it last said so.
CREATE TABLE jobs (
  job     TEXT PRIMARY KEY,
  every   INTEGER NOT NULL,              -- minutes from one run to the next, as the portal has it now
  since   INTEGER NOT NULL,              -- when the portal first named it
  came    INTEGER,                       -- when it last said that it ran; NULL: it has not yet
  began   INTEGER,                       -- when that run began,
  ms      INTEGER,                       -- how long it took,
  wrong   INTEGER,                       -- and how many of its steps went wrong
  failing TEXT NOT NULL DEFAULT '{}'     -- what is counted: each step that has not gone well since: how often in a row, since when, last when, and its code
) WITHOUT ROWID;

-- What went wrong for long enough to be a problem. Kept for good, as the outages are.
CREATE TABLE job_troubles (
  id         INTEGER PRIMARY KEY,
  job        TEXT NOT NULL,
  step       TEXT,                       -- NULL: the job itself did not come
  started_at INTEGER NOT NULL,           -- the first run that went wrong; or when it should have come
  opened_at  INTEGER NOT NULL,           -- when that had been enough
  ended_at   INTEGER,                    -- the first run that went well again; or the last that went wrong, where nothing was there to do since
  times      INTEGER,                    -- how many in a row went wrong
  code       TEXT                        -- what the last of them said
);
CREATE INDEX job_troubles_open ON job_troubles (id) WHERE ended_at IS NULL;
-- Two reports at once must not open one thing twice: the run that ends it would end one of them.
CREATE UNIQUE INDEX job_troubles_one ON job_troubles (job, step) WHERE ended_at IS NULL;
