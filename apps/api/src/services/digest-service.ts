import type { FastifyInstance } from 'fastify'
import type { Digest as PrismaDigest, PrismaClient } from '@prisma/client'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import type { Digest, DigestArticle } from '@nexus/types'
import { parseEnv } from '../config/env.js'
import { extractArticles } from '../lib/digest-parser.js'
import { NexusError } from '../lib/nexus-error.js'
import { toApiCard } from './card-service.js'
import { firstUserId, parisDate } from '../lib/day-keys.js'

// Epic 19 (FR-43) — the dev digest Mel's cloud task e-mails every morning,
// read from his mailbox over IMAP. Strictly read-only: the mailbox is opened
// with EXAMINE (readOnly) and messages are fetched without being marked read;
// nothing is ever moved or deleted. Off until the .env lines are set.

const LOOKBACK_DAYS = 3
const TIMEOUT_MS = 30_000

type FetchOutcome = 'disabled' | 'none' | 'known' | 'stored'

export function digestConfig() {
  const env = parseEnv()
  if (!env.NEXUS_DIGEST_IMAP_USER || !env.NEXUS_DIGEST_IMAP_PASSWORD || !env.NEXUS_DIGEST_SENDER) {
    return null
  }
  return {
    host: env.NEXUS_DIGEST_IMAP_HOST,
    port: env.NEXUS_DIGEST_IMAP_PORT,
    user: env.NEXUS_DIGEST_IMAP_USER,
    pass: env.NEXUS_DIGEST_IMAP_PASSWORD,
    sender: env.NEXUS_DIGEST_SENDER,
  }
}

export async function fetchLatestDigest(
  prisma: PrismaClient,
  now = new Date(),
): Promise<FetchOutcome> {
  const config = digestConfig()
  if (!config) {
    return 'disabled'
  }
  // Single-user system (A-4): the digest belongs to the one account.
  const userId = await firstUserId(prisma)
  if (!userId) {
    return 'none'
  }

  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: true,
    auth: { user: config.user, pass: config.pass },
    logger: false,
    connectionTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  })
  await client.connect()
  try {
    const lock = await client.getMailboxLock('INBOX', { readOnly: true })
    try {
      const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000)
      const uids = await client.search({ from: config.sender, since }, { uid: true })
      const newest = uids && uids.length > 0 ? Math.max(...uids) : null
      if (newest === null) {
        return 'none'
      }
      const message = await client.fetchOne(
        String(newest),
        { source: true, envelope: true, internalDate: true },
        { uid: true },
      )
      if (!message || !message.source) {
        return 'none'
      }
      const parsed = await simpleParser(message.source)
      const messageId = parsed.messageId ?? `uid-${newest}-${config.sender}`
      if (await prisma.digest.findUnique({ where: { messageId }, select: { id: true } })) {
        return 'known'
      }
      const receivedAt =
        parsed.date ?? (message.internalDate ? new Date(message.internalDate) : now)
      const articles: DigestArticle[] = extractArticles(
        parsed.html || null,
        parsed.text ?? null,
      ).map((article) => ({
        ...article,
        keptCardId: null,
      }))
      await prisma.digest.create({
        data: {
          userId,
          messageId,
          day: parisDate(receivedAt),
          subject: (parsed.subject ?? 'Dev digest').slice(0, 300),
          receivedAt,
          articles: articles as unknown as object,
        },
      })
      return 'stored'
    } finally {
      lock.release()
    }
  } finally {
    await client.logout().catch(() => undefined)
  }
}

function toApiDigest(digest: PrismaDigest): Digest {
  return {
    id: digest.id,
    day: digest.day,
    subject: digest.subject,
    receivedAt: digest.receivedAt.toISOString(),
    articles: (digest.articles as unknown as DigestArticle[]) ?? [],
  }
}

// Only today's (Paris) — the tile hides when none arrived (FR-43).
export async function today(
  fastify: FastifyInstance,
  userId: string,
  now = new Date(),
): Promise<Digest | null> {
  const digest = await fastify.prisma.digest.findFirst({
    where: { userId, day: parisDate(now) },
    orderBy: { receivedAt: 'desc' },
  })
  return digest ? toApiDigest(digest) : null
}

// "À garder": the article becomes a knowledge card Mel can revise.
export async function keep(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  index: number,
): Promise<Digest> {
  const digest = await fastify.prisma.digest.findFirst({ where: { id, userId } })
  if (!digest) {
    throw new NexusError('DIGEST_NOT_FOUND', 404, 'Digest not found')
  }
  const articles = (digest.articles as unknown as DigestArticle[]) ?? []
  const article = articles[index]
  if (!article) {
    throw new NexusError('ARTICLE_NOT_FOUND', 404, 'Article not found')
  }
  if (!article.keptCardId) {
    const card = await fastify.prisma.card.create({
      data: {
        userId,
        kind: 'notion',
        title: article.title.slice(0, 200),
        body: `À lire (${article.source}) : ${article.url}`,
        context: 'work',
        // Epic 24 (Vent): the site is the school.
        source: article.source.slice(0, 200) || null,
      },
    })
    articles[index] = { ...article, keptCardId: toApiCard(card).id }
    await fastify.prisma.digest.update({
      where: { id },
      data: { articles: articles as unknown as object },
    })
  }
  return toApiDigest((await fastify.prisma.digest.findFirst({ where: { id, userId } }))!)
}
