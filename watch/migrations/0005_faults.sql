-- What Venture's server could not finish (2027-01-02): a page that did not open, a file or another system's question, a button. The route's
-- pattern and the error's own name or code: no address, not a word of an error, nobody's name. Times as in 0003. What of it is a problem
-- is worked out as it is read (src/faults.ts): that Venture was down is known minutes later.

CREATE TABLE faults (
  id       INTEGER PRIMARY KEY,
  slot     INTEGER NOT NULL,             -- the ten minutes it was in: one that breaks all day is a hundred rows, and hides no other
  kind     TEXT NOT NULL,                -- 'page', 'route' or 'action'
  name     TEXT NOT NULL,                -- its tab, and its pattern
  code     TEXT NOT NULL,
  first_at INTEGER NOT NULL,             -- the first and the last time in them,
  last_at  INTEGER NOT NULL,
  times    INTEGER NOT NULL,             -- and how often it was told: a server that breaks all the time tells less
  digest   TEXT,                         -- the number the page showed, and Vercel's log has it under
  build    TEXT                          -- the commit that was live
);
CREATE UNIQUE INDEX faults_one ON faults (slot, kind, name, code);
