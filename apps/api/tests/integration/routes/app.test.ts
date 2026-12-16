import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'

loadRealEnv()
// Never the real uploads/app folder.
const dir = await mkdtemp(join(tmpdir(), 'nexus-app-'))
process.env.NEXUS_APP_DIR = dir

// Mel, 2026-11-04 (NEXUS Alpha) — « Mise à jour disponible ».
describe('the latest APK of an edition (public)', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    app = buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('answers nothing while nothing is published, 400 for an unknown edition', async () => {
    const none = await app.inject({ method: 'GET', url: '/api/v1/app/latest?edition=alpha' })
    expect(none.statusCode).toBe(200)
    expect(none.json()).toEqual({ data: { latest: null, betaEndedOn: null }, error: null })
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/app/latest?edition=../x' })).statusCode,
    ).toBe(400)
  })

  it('gives the published build, without a login, and serves its APK', async () => {
    await writeFile(join(dir, 'nexus-alpha-202611051230.apk'), Buffer.from('PK fake apk'))
    await writeFile(
      join(dir, 'latest-alpha.json'),
      JSON.stringify({
        build: 202611051230,
        version: '1.0.0',
        file: 'nexus-alpha-202611051230.apk',
        notes: { fr: 'Corrections', en: 'Fixes', xx1: 'ignored' },
      }),
    )
    const res = await app.inject({ method: 'GET', url: '/api/v1/app/latest?edition=alpha' })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.betaEndedOn).toBeNull()
    expect(res.json().data.latest).toEqual({
      build: 202611051230,
      version: '1.0.0',
      file: 'nexus-alpha-202611051230.apk',
      url: null,
      notes: { fr: 'Corrections', en: 'Fixes' },
    })
    const apk = await app.inject({
      method: 'GET',
      url: '/api/v1/app/files/nexus-alpha-202611051230.apk',
    })
    expect(apk.statusCode).toBe(200)
    expect(apk.headers['content-type']).toBe('application/vnd.android.package-archive')
    expect(apk.body).toBe('PK fake apk')
  })

  it('serves nothing but APKs from its folder', async () => {
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/app/files/latest-alpha.json' })).statusCode,
    ).toBe(404)
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/app/files/..%2F..%2Fpackage.json' }))
        .statusCode,
    ).toBe(404)
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/app/files/missing.apk' })).statusCode,
    ).toBe(404)
  })

  it('ignores a malformed file', async () => {
    await writeFile(
      join(dir, 'latest-full.json'),
      JSON.stringify({ build: 'x', file: '../../etc/passwd' }),
    )
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/app/latest?edition=full' })).json().data
        .latest,
    ).toBeNull()
  })

  // Mel, 2026-11-04 — « ne pas bloquer, mais juste ne plus donner de MAJ ».
  it('offers no new build to an account past its end of beta, and keeps offering it before', async () => {
    const ids: string[] = []
    const account = async (betaEndsOn: string | null) => {
      const user = await app.prisma.user.create({
        data: {
          email: `test-app-${randomUUID()}@example.com`,
          passwordHash: 'x',
          personalInfo: betaEndsOn ? { firstName: 'Alex', betaEndsOn } : { firstName: 'Mel' },
        },
      })
      ids.push(user.id)
      return { authorization: `Bearer ${app.jwt.sign({ sub: user.id, type: 'access' })}` }
    }
    try {
      const url = '/api/v1/app/latest?edition=alpha'
      const ended = await app.inject({ method: 'GET', url, headers: await account('2020-01-31') })
      expect(ended.json().data).toEqual({ latest: null, betaEndedOn: '2020-01-31' })
      const running = await app.inject({ method: 'GET', url, headers: await account('2099-12-31') })
      expect(running.json().data.latest.build).toBe(202611051230)
      const noEnd = await app.inject({ method: 'GET', url, headers: await account(null) })
      expect(noEnd.json().data.latest.build).toBe(202611051230)
      // A bad token is as logged out.
      const bad = await app.inject({
        method: 'GET',
        url,
        headers: { authorization: 'Bearer nope' },
      })
      expect(bad.json().data.latest.build).toBe(202611051230)
    } finally {
      await app.prisma.user.deleteMany({ where: { id: { in: ids } } })
    }
  })
})
