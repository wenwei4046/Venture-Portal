/** How long it rests before it asks again. */
const REST = 1200

/**
 * Asked of the server once more where its answer was lost on the way — a line that broke, a computer that slept: whether the
 * first was heard nobody can say. For what may be asked twice alone: a whole list, a file by its path. A refusal is an answer.
 */
export const askTwice = <T>(ask: () => Promise<T>): Promise<T> => ask().catch(() => new Promise(done => window.setTimeout(done, REST)).then(ask))
