import type { AgentCaller } from './caller'
import { ToolProblem } from './tool'
import { callTool, instructionsFor, isTool, offWords, toolsFor } from './tools'

/**
 * The Model Context Protocol's messages, as much of it as this connector needs (2026-12-24): one JSON-RPC message
 * in, one answer out, nothing kept between two calls — so any instance answers any call. Written here rather than taken
 * from the SDK: five methods, no streams, no sessions.
 */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const

type Id = string | number | null
export interface RpcAnswer {
  jsonrpc: '2.0'
  id: Id
  result?: unknown
  error?: { code: number; message: string }
}

const answer = (id: Id, result: unknown): RpcAnswer => ({ jsonrpc: '2.0', id, result })
export const refusal = (id: Id, code: number, message: string): RpcAnswer => ({ jsonrpc: '2.0', id, error: { code, message } })

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** `null`: a notification, which gets no answer. */
export async function handleMessage(message: unknown, caller: AgentCaller): Promise<RpcAnswer | null> {
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return refusal(null, -32600, 'Invalid Request')
  if (!('id' in message)) return null
  const id = typeof message.id === 'string' || typeof message.id === 'number' ? message.id : null
  if (id === null) return refusal(null, -32600, 'Invalid Request')
  const params = isObject(message.params) ? message.params : {}

  switch (message.method) {
    case 'initialize':
      return answer(id, {
        protocolVersion: VERSIONS.find(v => v === params.protocolVersion) ?? VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'houzs-venture-portal', title: 'HOUZS Venture Portal', version: '2.0.0' },
        instructions: instructionsFor(caller),
      })
    case 'ping':
      return answer(id, {})
    case 'tools/list':
      return answer(id, { tools: toolsFor(caller) })
    case 'tools/call': {
      const name = params.name
      if (typeof name !== 'string' || !isTool(caller, name)) return refusal(id, -32602, offWords(caller, String(name)) ?? `Unknown tool: ${String(name)}`)
      try {
        const result = await callTool(caller, name, isObject(params.arguments) ? params.arguments : {})
        return answer(id, { content: [{ type: 'text', text: JSON.stringify(result) }] })
      } catch (problem) {
        if (!(problem instanceof ToolProblem)) console.error('[mcp]', name, problem instanceof Error ? problem.message : problem)
        const words = problem instanceof ToolProblem ? problem.message : 'The portal could not answer that. Try again shortly.'
        return answer(id, { content: [{ type: 'text', text: words }], isError: true })
      }
    }
    default:
      return refusal(id, -32601, `Method not found: ${message.method}`)
  }
}
