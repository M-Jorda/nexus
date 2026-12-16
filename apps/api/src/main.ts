import { buildApp } from './app.js'
import { startTranscriptionWorker, closeTranscriptionWorker } from './workers/transcription-worker.js'
import { startEmbeddingWorker, closeEmbeddingWorker } from './workers/embedding-worker.js'
import { startGraphWorker, closeGraphWorker } from './workers/graph-worker.js'
import { startChatWorker, closeChatWorker } from './workers/chat-worker.js'
import { startSortWorker, closeSortWorker } from './workers/sort-worker.js'
import { startMaintenanceWorker, closeMaintenanceWorker } from './workers/maintenance-worker.js'

const app = buildApp()

startTranscriptionWorker()
startEmbeddingWorker()
startGraphWorker()
startChatWorker()
startSortWorker()
startMaintenanceWorker()
app.addHook('onClose', async () => {
  await closeTranscriptionWorker()
  await closeEmbeddingWorker()
  await closeGraphWorker()
  await closeChatWorker()
  await closeSortWorker()
  await closeMaintenanceWorker()
})

app.listen({ port: 3001, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err)
  process.exit(1)
})
