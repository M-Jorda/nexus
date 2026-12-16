import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

// A fake `claude` (a shell script) stands in: what it prints depends on the
// FAKE_CLAUDE mode written beside it; it records its arguments, stdin and
// token so the tests can check them.
const dir = await mkdtemp(path.join(tmpdir(), 'fake-claude-'))
const bin = path.join(dir, 'claude')
const env = {
  NEXUS_CLAUDE_OAUTH_TOKEN: 'fake-token-never-real' as string | undefined,
  NEXUS_CLAUDE_BIN: bin,
  NEXUS_REPO_DIR: dir,
  NEXUS_GEMINI_API_KEY: 'fake-key-never-real',
  NEXUS_GEMINI_BASE_URL: 'https://gemini.test/v1beta',
  NEXUS_GEMINI_CHAT_MODEL: 'chat-model',
}
vi.mock('../../config/env.js', () => ({ parseEnv: () => env }))

const { ClaudeError, runClaude, toJsonSchema } = await import('./claude-cli.js')
const { generateJson } = await import('./llm-chat-service.js')

async function mode(value: string): Promise<void> {
  await writeFile(path.join(dir, 'mode'), value)
}

beforeAll(async () => {
  await writeFile(
    bin,
    `#!/bin/sh
printf '%s\\n' "$@" > "${dir}/args"
cat > "${dir}/stdin"
printf '%s' "$CLAUDE_CODE_OAUTH_TOKEN" > "${dir}/token"
case "$(cat "${dir}/mode")" in
  json) echo '{"type":"result","subtype":"success","is_error":false,"result":"{}","structured_output":{"capital":"Rome"}}' ;;
  text) echo '{"type":"result","subtype":"success","is_error":false,"result":"  Rome.  "}' ;;
  quota) echo '{"type":"result","subtype":"error_during_execution","is_error":true,"api_error_status":429,"result":"limit"}' ;;
  slow) sleep 5 ;;
  crash) echo 'boom' >&2; exit 3 ;;
esac
`,
  )
  await chmod(bin, 0o755)
})

afterEach(() => {
  env.NEXUS_CLAUDE_OAUTH_TOKEN = 'fake-token-never-real'
  vi.unstubAllGlobals()
})

const request = { prompt: 'Capital of Italy?', system: 'JSON only.', model: 'sonnet' as const, timeoutMs: 3_000 }

describe('claude -p', () => {
  it('turns Gemini schemas into JSON Schema', () => {
    expect(
      toJsonSchema({
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', nullable: true },
          tags: { type: 'ARRAY', items: { type: 'STRING', enum: ['a', 'b'] } },
        },
        required: ['name'],
      }),
    ).toEqual({
      type: 'object',
      properties: {
        name: { type: ['string', 'null'] },
        tags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
      },
      required: ['name'],
    })
  })

  it('returns the structured answer, with no tool, the prompt on stdin and the token in its env only', async () => {
    await mode('json')
    expect(await runClaude({ ...request, schema: { type: 'OBJECT' } })).toEqual({ capital: 'Rome' })
    const args = (await readFile(path.join(dir, 'args'), 'utf-8')).split('\n')
    expect(args).toEqual(expect.arrayContaining(['-p', '--model', 'sonnet', '--tools', '', '--json-schema']))
    expect(args).not.toContain('Read,Grep,Glob')
    expect(args.join(' ')).not.toContain('Capital of Italy')
    expect(await readFile(path.join(dir, 'stdin'), 'utf-8')).toBe('Capital of Italy?')
    expect(await readFile(path.join(dir, 'token'), 'utf-8')).toBe('fake-token-never-real')
  })

  it('reads the repo only when asked', async () => {
    await mode('text')
    expect(await runClaude({ ...request, readRepo: true })).toBe('Rome.')
    expect(await readFile(path.join(dir, 'args'), 'utf-8')).toContain('Read,Grep,Glob')
  })

  it('reads a folder (a photo) with Read only, run from that folder', async () => {
    await mode('text')
    expect(await runClaude({ ...request, readDir: dir })).toBe('Rome.')
    const args = (await readFile(path.join(dir, 'args'), 'utf-8')).split('\n')
    expect(args).toEqual(expect.arrayContaining(['--tools', 'Read', '--allowedTools']))
    expect(args).not.toContain('Read,Grep,Glob')
  })

  it('reports a quota, a crash and a timeout as ClaudeErrors, never with the token', async () => {
    await mode('quota')
    await expect(runClaude(request)).rejects.toMatchObject({ name: 'ClaudeError', kind: 'quota' })
    await mode('crash')
    const crash = await runClaude(request).catch((err: unknown) => err)
    expect(crash).toBeInstanceOf(ClaudeError)
    expect(String(crash)).not.toContain('fake-token')
    await mode('slow')
    await expect(runClaude({ ...request, timeoutMs: 300 })).rejects.toMatchObject({ kind: 'unavailable' })
  })

  it('falls back to Gemini when Claude fails, and skips Claude when it is not configured', async () => {
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"capital":"Roma"}' }] } }] }), {
        status: 200,
      }),
    )
    vi.stubGlobal('fetch', fetch)
    await mode('quota')
    expect(await generateJson('Capital?', 'JSON only.', { type: 'OBJECT' }, { claude: 'sonnet' })).toEqual({
      capital: 'Roma',
    })
    expect(fetch).toHaveBeenCalledTimes(1)

    await mode('json')
    expect(await generateJson('Capital?', 'JSON only.', { type: 'OBJECT' }, { claude: 'sonnet' })).toEqual({
      capital: 'Rome',
    })
    expect(fetch).toHaveBeenCalledTimes(1)

    env.NEXUS_CLAUDE_OAUTH_TOKEN = undefined
    expect(await generateJson('Capital?', 'JSON only.', { type: 'OBJECT' }, { claude: 'sonnet' })).toEqual({
      capital: 'Roma',
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
