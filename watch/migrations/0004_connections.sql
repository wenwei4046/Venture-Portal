-- What Venture is connected to (2027-01-02): looked at once an hour, and told as one more job whose steps are the connections. What is new of
-- it is the names, which only the portal knows, and that the phone is told when customers and we cannot reach each other. Names of our own Pages and
-- numbers, and codes: no customer, no message, no order's number. Times as in 0003.

-- The steps the report names itself, how each was at the last run and when it was last seen well, in its order: [{ key, name, how, well }].
ALTER TABLE jobs ADD COLUMN links TEXT;

ALTER TABLE job_troubles ADD COLUMN name TEXT;       -- the step's name then: a Page may have been taken off since
ALTER TABLE job_troubles ADD COLUMN ring TEXT;       -- why, in the words the phone is told; NULL: no phone is
ALTER TABLE job_troubles ADD COLUMN told_at INTEGER; -- a phone took that it began,
ALTER TABLE job_troubles ADD COLUMN eased_at INTEGER; -- and that it is over
CREATE INDEX job_troubles_ring ON job_troubles (id) WHERE ring IS NOT NULL AND eased_at IS NULL;
