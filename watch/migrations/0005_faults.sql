-- What Venture's server could not finish (2027-01-02): a page that did not open, a file or another system's question, a button. The route's
-- pattern and the error's own name or code: no address, not a word of an error, nobody's name. Times as in 0003. What of it is a problem
-- is worked out as it is read (src/faults.ts): that Venture was down is known minutes later.

CREATE TABLE faults (
  id     INTEGER PRIMARY KEY,
  at     INTEGER NOT NULL,
  kind   TEXT NOT NULL,                  -- 'page', 'route' or 'action'
  name   TEXT NOT NULL,                  -- its tab, and its pattern
  code   TEXT NOT NULL,
  digest TEXT,                           -- the number the page showed, and Vercel's log has it under
  build  TEXT                            -- the commit that was live
);
CREATE INDEX faults_at ON faults (at);
