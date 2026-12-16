import type { FastifyInstance } from 'fastify'
import createNoteRoute from './create.js'
import listNotesRoute from './list.js'
import getNoteRoute from './get.js'
import updateNoteRoute from './update.js'
import deleteNoteRoute from './delete.js'
import noteGenreRoutes from './genres.js'
import noteSortRoutes from './sort.js'

export default async function notesRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(createNoteRoute)
  await fastify.register(listNotesRoute)
  await fastify.register(getNoteRoute)
  await fastify.register(updateNoteRoute)
  await fastify.register(deleteNoteRoute)
  await fastify.register(noteGenreRoutes)
  await fastify.register(noteSortRoutes)
}
