import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { firstUserId } from '../../../src/lib/day-keys.js'
import { audioTitle } from '../../../src/routes/audio/index.js'

loadRealEnv()
// Never the real uploads/audio folder.
const dir = await mkdtemp(join(tmpdir(), 'nexus-audio-'))
process.env.NEXUS_AUDIO_DIR = dir

// Mel, 2026-11-06 — « dans la partie learn, un onglet audio ».
describe("Savoir's audios (integration)", () => {
  let app: FastifyInstance
  const users: string[] = []
  const token = (sub: string) => app.jwt.sign({ sub, type: 'access' })
  const get = (url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, headers })

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
    await mkdir(join(dir, 'Cours — C++'))
    await writeFile(join(dir, 'Cours — C++', '02 Polyset.m4a'), Buffer.from('0123456789'))
    await writeFile(join(dir, 'Cours — C++', '01 Les_sept_C.m4a'), Buffer.from('abc'))
    await writeFile(join(dir, 'Cours — C++', 'notes.txt'), 'not an audio')
    await mkdir(join(dir, 'Vide'))
    await writeFile(join(dir, 'Seul.mp3'), Buffer.from('mp3'))
    await writeFile(join(dir, 'secret.txt'), 'never served')
  })

  afterAll(async () => {
    await app.prisma.user.deleteMany({ where: { id: { in: users } } })
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('names a file by its title, without its order number', () => {
    expect(audioTitle("01 L'architecture C++ de l'exercice Polyset.m4a")).toBe(
      "L'architecture C++ de l'exercice Polyset",
    )
    expect(audioTitle('Réussir_l_examen_Life_de_42.m4a')).toBe('Réussir l examen Life de 42')
  })

  it('lists the sections in order for the owner only, and streams by signed link', async () => {
    let owner = await firstUserId(app.prisma)
    if (!owner) {
      owner = (
        await app.prisma.user.create({
          data: { email: `test-owner-${randomUUID()}@example.com`, passwordHash: 'x' },
        })
      ).id
      users.push(owner)
    }
    const tester = await app.prisma.user.create({
      data: { email: `test-audio-${randomUUID()}@example.com`, passwordHash: 'x' },
    })
    users.push(tester.id)

    expect((await get('/api/v1/audio')).statusCode).toBe(401)
    const refused = await get('/api/v1/audio', { authorization: `Bearer ${token(tester.id)}` })
    expect(refused.statusCode).toBe(403)

    const res = await get('/api/v1/audio', { authorization: `Bearer ${token(owner)}` })
    expect(res.statusCode).toBe(200)
    const { sections } = res.json().data
    expect(
      sections.map((s: { name: string | null; tracks: { title: string }[] }) => [
        s.name,
        s.tracks.map((t) => t.title),
      ]),
    ).toEqual([
      [null, ['Seul']],
      ['Cours — C++', ['Les sept C', 'Polyset']],
    ])
    const polyset = sections[1].tracks[1]
    expect(polyset).toMatchObject({ id: 'Cours — C++/02 Polyset.m4a', size: 10 })

    const whole = await get(polyset.url)
    expect(whole.statusCode).toBe(200)
    expect(whole.headers['content-type']).toBe('audio/mp4')
    expect(whole.headers['accept-ranges']).toBe('bytes')
    expect(whole.body).toBe('0123456789')

    const part = await get(polyset.url, { range: 'bytes=2-5' })
    expect(part.statusCode).toBe(206)
    expect(part.headers['content-range']).toBe('bytes 2-5/10')
    expect(part.body).toBe('2345')
    const tail = await get(polyset.url, { range: 'bytes=-3' })
    expect(tail.body).toBe('789')
    const open = await get(polyset.url, { range: 'bytes=7-' })
    expect(open.body).toBe('789')
    expect((await get(polyset.url, { range: 'bytes=20-' })).statusCode).toBe(416)
  })

  it('serves nothing without a valid audio link, nor outside its folder', async () => {
    const sign = (payload: Record<string, unknown>) =>
      `/api/v1/audio/file?k=${encodeURIComponent(app.jwt.sign(payload as never))}`
    expect((await get('/api/v1/audio/file')).statusCode).toBe(404)
    expect((await get('/api/v1/audio/file?k=forged')).statusCode).toBe(404)
    // A login token is no audio link.
    expect((await get(sign({ sub: 'x', type: 'access', path: 'Seul.mp3' }))).statusCode).toBe(404)
    expect((await get(sign({ sub: 'x', type: 'audio', path: 'secret.txt' }))).statusCode).toBe(404)
    expect(
      (await get(sign({ sub: 'x', type: 'audio', path: '../../etc/passwd' }))).statusCode,
    ).toBe(404)
    expect((await get(sign({ sub: 'x', type: 'audio', path: 'Seul.mp3' }))).statusCode).toBe(200)
  })
})
