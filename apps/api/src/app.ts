import Fastify, { type FastifyInstance } from 'fastify'
import fastifyCors from '@fastify/cors'
import fastifyMultipart from '@fastify/multipart'
import { parseEnv } from './config/env.js'
import prismaPlugin from './plugins/prisma.js'
import redisPlugin from './plugins/redis.js'
import neo4jPlugin from './plugins/neo4j.js'
import authPlugin from './plugins/auth.js'
import errorHandlerPlugin from './plugins/error-handler.js'
import rateLimitPlugin from './plugins/rate-limit.js'
import authRoutes from './routes/auth/index.js'
import notesRoutes from './routes/notes/index.js'
import aiRoutes from './routes/ai/index.js'
import dreamsRoutes from './routes/dreams/index.js'
import habitsRoutes from './routes/habits/index.js'
import nutritionRoutes from './routes/nutrition/index.js'
import workoutsRoutes from './routes/workouts/index.js'
import exercisesRoutes from './routes/exercises/index.js'
import usersRoutes from './routes/users/index.js'
import eventsRoutes from './routes/events/index.js'
import calendarRoutes from './routes/calendar/index.js'
import learningRoutes from './routes/learning/index.js'
import dashboardRoutes from './routes/dashboard/index.js'
import graphRoutes from './routes/graph/index.js'
import syncRoutes from './routes/sync/index.js'
import peopleRoutes from './routes/people/index.js'
import mentionsRoutes from './routes/mentions/index.js'
import weightRoutes from './routes/weight/index.js'
import activityRoutes from './routes/activity/index.js'
import energyRoutes from './routes/energy/index.js'
import journalRoutes from './routes/journal/index.js'
import recipeRoutes from './routes/recipes/index.js'
import taskRoutes from './routes/tasks/index.js'
import placeRoutes from './routes/places/index.js'
import factRoutes from './routes/facts/index.js'
import cardRoutes from './routes/cards/index.js'
import aiActionRoutes from './routes/ai-actions/index.js'
import applicationRoutes from './routes/applications/index.js'
import recipeDraftRoutes from './routes/recipe-drafts/index.js'
import revisionRoutes from './routes/revision/index.js'
import reviewRoutes from './routes/review/index.js'
import digestRoutes from './routes/digest/index.js'
import coachRoutes from './routes/coach/index.js'
import practiceRoutes from './routes/practice/index.js'
import battleRoutes from './routes/battles/index.js'
import voidRoutes from './routes/void/index.js'
import searchRoutes from './routes/search/index.js'
import chatRoutes from './routes/chat/index.js'
import filesRoutes from './routes/files/index.js'
import webRoutes from './routes/web/index.js'
import appRoutes from './routes/app/index.js'
import feedbackRoutes from './routes/feedback/index.js'
import audioRoutes from './routes/audio/index.js'
import { closeQueues } from './workers/queue-registry.js'

export function buildApp(): FastifyInstance {
  const fastify = Fastify({ logger: true })

  const env = parseEnv()
  fastify.decorate('config', env)

  // credentials: true is required for the browser to send/receive the
  // httpOnly refresh cookie cross-origin (Vite dev server on :5173, API on
  // :3001). In production nginx unifies both under one origin, so this only
  // matters for local dev — but it must still be explicit here.
  // :5174 covers local envs where :5173 is unavailable on the host and the
  // dev server is remapped (see infrastructure/docker-compose.dev.yml).
  fastify.register(fastifyCors, {
    origin: ['http://localhost:5173', 'http://localhost:5174'],
    credentials: true,
  })

  fastify.register(prismaPlugin)
  fastify.register(redisPlugin)
  fastify.register(neo4jPlugin)
  fastify.register(authPlugin)
  fastify.register(errorHandlerPlugin)
  fastify.register(rateLimitPlugin)
  // architecture.md pre-selected `multer` for multipart uploads, but that's
  // an Express middleware with no native Fastify support — @fastify/multipart
  // is the framework's own idiomatic equivalent (Story 3.1's Dev Notes).
  fastify.register(fastifyMultipart, { limits: { fileSize: 25 * 1024 * 1024 } })

  fastify.get('/health', async () => ({ status: 'ok' }))

  fastify.register(authRoutes, { prefix: '/api/v1/auth' })
  fastify.register(notesRoutes, { prefix: '/api/v1/notes' })
  fastify.register(aiRoutes, { prefix: '/api/v1/ai' })
  fastify.register(dreamsRoutes, { prefix: '/api/v1/dreams' })
  fastify.register(habitsRoutes, { prefix: '/api/v1/habits' })
  fastify.register(nutritionRoutes, { prefix: '/api/v1/nutrition' })
  fastify.register(workoutsRoutes, { prefix: '/api/v1/workouts' })
  fastify.register(exercisesRoutes, { prefix: '/api/v1/exercises' })
  fastify.register(usersRoutes, { prefix: '/api/v1/users' })
  fastify.register(eventsRoutes, { prefix: '/api/v1/events' })
  fastify.register(calendarRoutes, { prefix: '/api/v1/calendar' })
  fastify.register(learningRoutes, { prefix: '/api/v1/learning' })
  fastify.register(dashboardRoutes, { prefix: '/api/v1/dashboard' })
  fastify.register(graphRoutes, { prefix: '/api/v1/graph' })
  fastify.register(syncRoutes, { prefix: '/api/v1/sync' })
  fastify.register(peopleRoutes, { prefix: '/api/v1/people' })
  fastify.register(mentionsRoutes, { prefix: '/api/v1/mentions' })
  fastify.register(weightRoutes, { prefix: '/api/v1/weight' })
  fastify.register(activityRoutes, { prefix: '/api/v1/activity' })
  fastify.register(energyRoutes, { prefix: '/api/v1/energy' })
  fastify.register(journalRoutes, { prefix: '/api/v1/journal' })
  fastify.register(recipeRoutes, { prefix: '/api/v1/recipes' })
  fastify.register(taskRoutes, { prefix: '/api/v1/tasks' })
  fastify.register(placeRoutes, { prefix: '/api/v1/places' })
  fastify.register(factRoutes, { prefix: '/api/v1/facts' })
  fastify.register(cardRoutes, { prefix: '/api/v1/cards' })
  fastify.register(aiActionRoutes, { prefix: '/api/v1/ai-actions' })
  fastify.register(applicationRoutes, { prefix: '/api/v1/applications' })
  fastify.register(recipeDraftRoutes, { prefix: '/api/v1/recipe-drafts' })
  fastify.register(revisionRoutes, { prefix: '/api/v1/revision' })
  fastify.register(reviewRoutes, { prefix: '/api/v1/review' })
  fastify.register(digestRoutes, { prefix: '/api/v1/digest' })
  fastify.register(coachRoutes, { prefix: '/api/v1/coach' })
  fastify.register(practiceRoutes, { prefix: '/api/v1/practice' })
  fastify.register(battleRoutes, { prefix: '/api/v1/battles' })
  fastify.register(voidRoutes, { prefix: '/api/v1/void' })
  fastify.register(searchRoutes, { prefix: '/api/v1/search' })
  fastify.register(chatRoutes, { prefix: '/api/v1/chat' })
  // Mel, 2026-10-12: the files passed through NEXUS, and the web page to drop them from the PC.
  fastify.register(filesRoutes, { prefix: '/api/v1/files' })
  fastify.register(webRoutes, { prefix: '/web' })
  // Mel, 2026-11-04 (NEXUS Alpha): the latest APK of each edition, public.
  fastify.register(appRoutes, { prefix: '/api/v1/app' })
  fastify.register(feedbackRoutes, { prefix: '/api/v1/feedback' })
  fastify.register(audioRoutes, { prefix: '/api/v1/audio' })

  // The BullMQ queues in workers/queue-registry.ts open their own dedicated
  // Redis connection (see that file for why) — it must be closed here or it
  // keeps the process (and vitest) alive past app.close().
  fastify.addHook('onClose', async () => {
    await closeQueues()
  })

  return fastify
}
