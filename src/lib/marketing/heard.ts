/** A refusal in the database's own words carries a SQLSTATE, five signs. Anything else — the line to it broke, PostgREST had no
 * connection for it — is no answer: what was asked may have been done all the same. */
export const isAnswer = (error: { code?: string }) => /^[0-9A-Z]{5}$/.test(error.code ?? '')
