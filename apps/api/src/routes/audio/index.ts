import type { FastifyInstance } from 'fastify'
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { extname, join, relative, resolve, sep } from 'node:path'
import { NexusError } from '../../lib/nexus-error.js'
import { firstUserId } from '../../lib/day-keys.js'

// Mel, 2026-11-06 — « dans la partie learn, un onglet audio »: Savoir's
// audios (podcasts, lessons) live on the PC, in <cwd>/uploads/audio (the
// Docker volume), one folder per section:
//   uploads/audio/Cours — C++/01 Les sept C du Vect2.m4a
// A file's name is its title; a leading number (« 01 ») sets the order and is
// not shown. Dropping a file in a folder is all it takes to add one. Mel's
// own files: the owner's account only (NEXUS, never the Alpha).
//
// Each audio comes with a link signed for 12 h (a 40-minute listen outlives
// the 15-minute login token), which the phone streams (Range, to move about
// in it) or downloads to listen offline.

const TYPES: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
}
const LINK_TTL = '12h'

const audioDir = () => process.env.NEXUS_AUDIO_DIR || join(process.cwd(), 'uploads', 'audio')

const isAudio = (name: string) => !name.startsWith('.') && extname(name).toLowerCase() in TYPES

// « 01 Les sept C du Vect2.m4a » → « Les sept C du Vect2 » (underscores as
// spaces, for a file named by a download).
export function audioTitle(file: string): string {
  return file
    .slice(0, file.length - extname(file).length)
    .replace(/_/g, ' ')
    .replace(/^\d+[\s.-]+/, '')
    .trim()
}

const byName = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true })

export interface AudioTrack {
  id: string
  title: string
  size: number
  url: string
}

export interface AudioSection {
  name: string | null
  tracks: AudioTrack[]
}

export default async function audioRoutes(fastify: FastifyInstance): Promise<void> {
  const link = (userId: string, path: string) =>
    `/api/v1/audio/file?k=${encodeURIComponent(
      fastify.jwt.sign({ sub: userId, type: 'audio', path }, { expiresIn: LINK_TTL }),
    )}`

  // The sections, in order: the loose files first (no name), then each folder.
  fastify.get(
    '/',
    {
      preHandler: [fastify.authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      if ((await firstUserId(fastify.prisma)) !== req.user.sub) {
        throw new NexusError('NOT_OWNER', 403, 'Only the owner has audios')
      }
      const root = audioDir()
      const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
      const tracksOf = async (folder: string, names: string[]) => {
        const tracks: AudioTrack[] = []
        for (const name of names.filter(isAudio).sort(byName)) {
          const path = folder ? `${folder}/${name}` : name
          const info = await stat(join(root, path)).catch(() => null)
          if (!info?.isFile()) continue
          tracks.push({
            id: path,
            title: audioTitle(name),
            size: info.size,
            url: link(req.user.sub, path),
          })
        }
        return tracks
      }
      const sections: AudioSection[] = []
      const loose = await tracksOf(
        '',
        entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
      )
      if (loose.length) sections.push({ name: null, tracks: loose })
      const folders = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort(byName)
      for (const folder of folders) {
        const names = await readdir(join(root, folder)).catch(() => [] as string[])
        const tracks = await tracksOf(folder, names)
        if (tracks.length) sections.push({ name: folder, tracks })
      }
      return reply.header('cache-control', 'no-store').send({ data: { sections }, error: null })
    },
  )

  // One audio, by its signed link; a Range asks for a part of it.
  fastify.get<{ Querystring: { k?: string } }>(
    '/file',
    { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } },
    async (req, reply) => {
      let path: string | undefined
      try {
        const payload = fastify.jwt.verify<{ type?: string; path?: string }>(req.query.k ?? '')
        if (payload.type === 'audio') path = payload.path
      } catch {
        // expired or forged: as not found
      }
      const root = resolve(audioDir())
      const full = path ? resolve(root, path) : ''
      const inside = path && !relative(root, full).startsWith('..') && full.startsWith(root + sep)
      const info = inside && isAudio(full) ? await stat(full).catch(() => null) : null
      if (!info?.isFile()) {
        return reply.code(404).send({ data: null, error: { message: 'not found' } })
      }
      const size = info.size
      reply
        .header('content-type', TYPES[extname(full).toLowerCase()])
        .header('accept-ranges', 'bytes')
        .header('cache-control', 'private, max-age=3600')

      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
      if (!range || (!range[1] && !range[2])) {
        return reply.header('content-length', String(size)).send(createReadStream(full))
      }
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start >= size || start > end) {
        return reply.code(416).header('content-range', `bytes */${size}`).send()
      }
      return reply
        .code(206)
        .header('content-range', `bytes ${start}-${end}/${size}`)
        .header('content-length', String(end - start + 1))
        .send(createReadStream(full, { start, end }))
    },
  )
}
