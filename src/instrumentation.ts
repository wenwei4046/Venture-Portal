import type { Instrumentation } from 'next'

// Next.js runs this file as the server starts, and calls `onRequestError` with whatever a page, a route or an action could not finish
// (2027-01-02: System Health › Problems). Nothing is loaded before that: what breaks here keeps every page from opening.
export const onRequestError: Instrumentation.onRequestError = async (error, { method }, context) => {
  try {
    const { tellFault } = await import('@/lib/system-health/faults')
    await tellFault(error, method, context)
  } catch {
    // The page's own error is in the log already.
  }
}
