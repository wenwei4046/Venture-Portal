/** How long it rests before it asks again. */
const REST = 1200

/**
 * Asked of the server once more where its answer was lost on the way — a line that broke, a computer that slept: whether the
 * first was heard nobody can say. For what may be asked twice alone: a whole list, a file by its path. A refusal is an answer.
 */
export const askTwice = <T>(ask: () => Promise<T>): Promise<T> => ask().catch(() => new Promise(done => window.setTimeout(done, REST)).then(ask))

/** For what may not be asked twice, since each time makes another: its answer lost, it is looked for where it would stand. */
export const askOnce = <T>(ask: () => Promise<T>, find: () => Promise<T | null>): Promise<T> => ask().catch(async lost => {
  await new Promise(done => window.setTimeout(done, REST))
  const there = await find()
  if (there) return there
  throw lost
})
