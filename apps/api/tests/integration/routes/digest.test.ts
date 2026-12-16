import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadRealEnv } from '../../load-real-env.js'
import { scopedTo } from '../../safe-cleanup.js'

loadRealEnv()

// IMAP is mocked; everything a client could call to change the mailbox is a
// spy, so the test proves NEXUS never does.
const imap = vi.hoisted(() => ({
  instances: [] as unknown[],
  options: [] as unknown[],
  search: vi.fn(),
  fetchOne: vi.fn(),
  getMailboxLock: vi.fn(async () => ({ release: vi.fn() })),
  mutations: {
    messageFlagsAdd: vi.fn(),
    messageFlagsSet: vi.fn(),
    messageMove: vi.fn(),
    messageDelete: vi.fn(),
    messageCopy: vi.fn(),
  },
}))
vi.mock('imapflow', () => ({
  ImapFlow: class {
    constructor(options: unknown) {
      imap.options.push(options)
      imap.instances.push(this)
    }
    connect = vi.fn(async () => undefined)
    logout = vi.fn(async () => undefined)
    getMailboxLock = imap.getMailboxLock
    search = imap.search
    fetchOne = imap.fetchOne
    messageFlagsAdd = imap.mutations.messageFlagsAdd
    messageFlagsSet = imap.mutations.messageFlagsSet
    messageMove = imap.mutations.messageMove
    messageDelete = imap.mutations.messageDelete
    messageCopy = imap.mutations.messageCopy
  },
}))

const MESSAGE_ID = `<digest-${randomUUID()}@example.com>`
const RAW = Buffer.from(
  [
    'From: Claude Digest <digest@example.com>',
    'To: mel@example.com',
    'Subject: Ton dev digest du 25 septembre',
    `Message-ID: ${MESSAGE_ID}`,
    'Date: Fri, 25 Sep 2026 05:30:00 +0000',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p><a href="https://dev.to/a/react">React 19 : les Server Actions expliquées</a></p>',
    '<p><a href="https://nodejs.org/en/blog/v24">Node.js 24 passe en LTS</a></p>',
    '<p><a href="https://example.com/unsubscribe">Se désabonner</a></p>',
  ].join('\r\n'),
)

describe('dev digest (integration, real Postgres, IMAP mocked)', () => {
  let app: FastifyInstance
  let userId: string
  let otherToken: string
  let token: string
  let otherId: string
  let fetchLatestDigest: typeof import('../../../src/services/digest-service.js').fetchLatestDigest
  const saved = { ...process.env }

  async function call(method: 'GET' | 'POST', url: string, payload?: object, t = token) {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload ? { payload } : {}),
    })
    return { status: res.statusCode, body: res.json() }
  }

  beforeAll(async () => {
    const { buildApp } = await import('../../../src/app.js')
    ;({ fetchLatestDigest } = await import('../../../src/services/digest-service.js'))
    app = buildApp()
    await app.ready()
    userId = (
      await app.prisma.user.create({
        data: { email: `test-digest-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    otherId = (
      await app.prisma.user.create({
        data: { email: `test-digest-o-${randomUUID()}@example.com`, passwordHash: 'x' },
      })
    ).id
    token = app.jwt.sign({ sub: userId, type: 'access' })
    otherToken = app.jwt.sign({ sub: otherId, type: 'access' })
  })

  beforeEach(() => {
    vi.clearAllMocks()
    imap.options.length = 0
    process.env = { ...saved }
    delete process.env.NEXUS_DIGEST_IMAP_USER
    delete process.env.NEXUS_DIGEST_IMAP_PASSWORD
    delete process.env.NEXUS_DIGEST_SENDER
  })

  afterAll(async () => {
    process.env = saved
    await app.prisma.digest.deleteMany({ where: { messageId: MESSAGE_ID } })
    for (const id of [userId, otherId]) {
      await app.prisma.digest.deleteMany({ where: scopedTo(id) })
      await app.prisma.card.deleteMany({ where: scopedTo(id) })
      await app.prisma.user.delete({ where: { id } })
    }
    await app.close()
  })

  it('does nothing — not even connecting — until the mailbox is configured', async () => {
    expect(await fetchLatestDigest(app.prisma)).toBe('disabled')
    expect(imap.options).toHaveLength(0)
  })

  it('reads the newest digest read-only, once', async () => {
    Object.assign(process.env, {
      NEXUS_DIGEST_IMAP_USER: 'mel@example.com',
      NEXUS_DIGEST_IMAP_PASSWORD: 'app-password',
      NEXUS_DIGEST_SENDER: 'digest@example.com',
    })
    imap.search.mockResolvedValue([5, 9])
    imap.fetchOne.mockResolvedValue({ source: RAW, internalDate: new Date('2026-09-25T05:30:00Z') })
    const now = new Date('2026-09-25T09:00:00Z')

    expect(await fetchLatestDigest(app.prisma, now)).toBe('stored')
    expect(imap.options[0]).toMatchObject({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user: 'mel@example.com' },
    })
    expect(imap.getMailboxLock).toHaveBeenCalledWith('INBOX', { readOnly: true })
    expect(imap.search).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'digest@example.com' }),
      { uid: true },
    )
    expect(imap.fetchOne).toHaveBeenCalledWith('9', expect.objectContaining({ source: true }), {
      uid: true,
    })
    for (const mutation of Object.values(imap.mutations)) {
      expect(mutation).not.toHaveBeenCalled()
    }

    const stored = await app.prisma.digest.findUniqueOrThrow({ where: { messageId: MESSAGE_ID } })
    expect(stored).toMatchObject({ day: '2026-09-25', subject: 'Ton dev digest du 25 septembre' })
    expect((stored.articles as Array<{ title: string }>).map((a) => a.title)).toEqual([
      'React 19 : les Server Actions expliquées',
      'Node.js 24 passe en LTS',
    ])

    expect(await fetchLatestDigest(app.prisma, now)).toBe('known')
    imap.search.mockResolvedValue(false)
    expect(await fetchLatestDigest(app.prisma, now)).toBe('none')
  })

  it("serves today's digest and keeps an article as a card, once", async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
    const digest = await app.prisma.digest.create({
      data: {
        userId,
        messageId: `<route-${randomUUID()}@example.com>`,
        day: today,
        subject: 'Digest',
        receivedAt: new Date(),
        articles: [
          {
            title: 'Node.js 24 passe en LTS',
            url: 'https://nodejs.org/en/blog/v24',
            source: 'nodejs.org',
            keptCardId: null,
          },
        ],
      },
    })
    const served = (await call('GET', '/digest/today')).body.data
    expect(served).toMatchObject({ id: digest.id, day: today })
    expect((await call('GET', '/digest/today', undefined, otherToken)).body.data).toBeNull()

    const kept = (await call('POST', `/digest/${digest.id}/keep`, { index: 0 })).body.data
    const cardId = kept.articles[0].keptCardId
    expect(cardId).toBeTruthy()
    const again = (await call('POST', `/digest/${digest.id}/keep`, { index: 0 })).body.data
    expect(again.articles[0].keptCardId).toBe(cardId)
    const card = await app.prisma.card.findUniqueOrThrow({ where: { id: cardId } })
    expect(card).toMatchObject({
      title: 'Node.js 24 passe en LTS',
      kind: 'notion',
      context: 'work',
    })
    expect(await app.prisma.card.count({ where: { userId } })).toBe(1)

    expect((await call('POST', `/digest/${digest.id}/keep`, { index: 0 }, otherToken)).status).toBe(
      404,
    )
    expect((await call('POST', `/digest/${digest.id}/keep`, { index: 7 })).status).toBe(404)
  })
})
