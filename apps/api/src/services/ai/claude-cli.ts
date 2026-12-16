import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { parseEnv } from '../../config/env.js'

// Mel, 2026-10-05 — Claude first for most AI work, through Mel's own
// subscription: Claude Code run as `claude -p` (one process per request),
// authenticated by the long-lived token of `claude setup-token`. Only
// llm-chat-service.ts calls it, and falls back to Gemini when it fails.
// No tool at all, unless `readRepo` lets it read NEXUS's code (Read, Grep,
// Glob in the repo mounted read-only). The token goes to the child process
// only — never into an error message or a log.

export type ClaudeModel = 'opus' | 'sonnet'

type ClaudeErrorKind = 'quota' | 'unavailable' | 'auth' | 'bad_response'

export class ClaudeError extends Error {
  readonly kind: ClaudeErrorKind

  constructor(kind: ClaudeErrorKind, message: string) {
    super(message)
    this.name = 'ClaudeError'
    this.kind = kind
  }
}

// Every worker runs in the one API process: at most this many `claude`
// processes at once (the subscription's limits are shared with Mel's own
// Claude Code sessions).
const MAX_RUNNING = 2
let running = 0
const waiting: Array<() => void> = []

async function slot(): Promise<() => void> {
  if (running >= MAX_RUNNING) await new Promise<void>((resolve) => waiting.push(resolve))
  running += 1
  return () => {
    running -= 1
    waiting.shift()?.()
  }
}

export function claudeEnabled(): boolean {
  return Boolean(parseEnv().NEXUS_CLAUDE_OAUTH_TOKEN)
}

// Gemini's schemas (OpenAPI subset: OBJECT, STRING, nullable…) as the JSON
// Schema `claude --json-schema` takes; the callers keep one schema each.
export function toJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toJsonSchema)
  if (!schema || typeof schema !== 'object') return schema
  const out: Record<string, unknown> = {}
  const source = schema as Record<string, unknown>
  for (const [key, value] of Object.entries(source)) {
    if (key === 'nullable') continue
    if (key === 'type' && typeof value === 'string') {
      const type = value.toLowerCase()
      out.type = source.nullable === true ? [type, 'null'] : type
    } else if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, toJsonSchema(inner)]))
    } else {
      out[key] = toJsonSchema(value)
    }
  }
  return out
}

interface ClaudeResult {
  is_error?: boolean
  subtype?: string
  result?: string
  structured_output?: unknown
  api_error_status?: number | null
}

function kindOf(result: ClaudeResult): ClaudeErrorKind {
  const status = result.api_error_status ?? 0
  if (status === 429) return 'quota'
  if (status === 401 || status === 403) return 'auth'
  return status >= 500 || status === 0 ? 'unavailable' : 'bad_response'
}

export interface ClaudeRequest {
  prompt: string
  system: string
  model: ClaudeModel
  // A JSON Schema (or Gemini's form): the answer is then the validated object.
  schema?: object
  readRepo?: boolean
  // Mel, 2026-10-05: a folder Claude may read (a photo) — its only tool then.
  readDir?: string
  timeoutMs: number
}

// The answer: the structured object with a schema, else the text.
export async function runClaude(request: ClaudeRequest): Promise<unknown> {
  const env = parseEnv()
  const token = env.NEXUS_CLAUDE_OAUTH_TOKEN
  if (!token) throw new ClaudeError('auth', 'Claude is not configured')
  const args = [
    '-p',
    '--output-format',
    'json',
    '--model',
    request.model,
    '--no-session-persistence',
    '--strict-mcp-config',
    '--system-prompt',
    request.system,
    '--tools',
    request.readRepo ? 'Read,Grep,Glob' : request.readDir ? 'Read' : '',
    ...(request.readRepo ? ['--allowedTools', 'Read', 'Grep', 'Glob'] : request.readDir ? ['--allowedTools', 'Read'] : []),
    ...(request.schema ? ['--json-schema', JSON.stringify(toJsonSchema(request.schema))] : []),
  ]
  const release = await slot()
  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn(env.NEXUS_CLAUDE_BIN, args, {
        cwd: request.readRepo ? (env.NEXUS_REPO_DIR ?? process.cwd()) : (request.readDir ?? tmpdir()),
        env: { PATH: process.env.PATH, HOME: process.env.HOME ?? tmpdir(), CLAUDE_CODE_OAUTH_TOKEN: token },
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      let out = ''
      let err = ''
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new ClaudeError('unavailable', `claude timed out after ${request.timeoutMs} ms`))
      }, request.timeoutMs)
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()))
      child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()))
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(new ClaudeError('unavailable', `claude could not start: ${error.message}`))
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        // A failed run still prints its JSON result (with is_error) on stdout.
        if (code !== 0 && !out.trim()) {
          reject(new ClaudeError('unavailable', `claude exited with ${code}: ${err.trim().slice(0, 200)}`))
        } else {
          resolve(out)
        }
      })
      child.stdin.end(request.prompt)
    })
    let result: ClaudeResult
    try {
      result = JSON.parse(stdout) as ClaudeResult
    } catch {
      throw new ClaudeError('bad_response', 'claude printed no JSON result')
    }
    if (result.is_error || result.subtype !== 'success') {
      throw new ClaudeError(kindOf(result), `claude failed (${result.subtype ?? 'error'}): ${(result.result ?? '').slice(0, 200)}`)
    }
    if (request.schema) {
      if (result.structured_output === undefined || result.structured_output === null) {
        throw new ClaudeError('bad_response', 'claude returned no structured output')
      }
      return result.structured_output
    }
    const text = (result.result ?? '').trim()
    if (!text) throw new ClaudeError('bad_response', 'claude returned an empty answer')
    return text
  } finally {
    release()
  }
}
