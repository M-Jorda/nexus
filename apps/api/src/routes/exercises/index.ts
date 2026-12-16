import type { FastifyInstance } from 'fastify'
import listExercisesRoute from './list.js'
import createExerciseRoute from './create.js'
import updateExerciseRoute from './update.js'
import exerciseProgressRoute from './progress.js'
import exercisePhotosRoutes from './photos.js'

// No DELETE route for an exercise by design: exercises are archived, never deleted, so past
// workouts keep their references (WorkoutExercise.exercise is NO ACTION).
export default async function exercisesRoutes(fastify: FastifyInstance): Promise<void> {
  await fastify.register(listExercisesRoute)
  await fastify.register(createExerciseRoute)
  await fastify.register(updateExerciseRoute)
  await fastify.register(exerciseProgressRoute)
  await fastify.register(exercisePhotosRoutes)
}
