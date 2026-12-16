# Epic 9: Idea Graph

Mel can explore a visual map of automatically-detected semantic connections between his notes and dreams.

## Story 9.1: Embedding pipeline and Neo4j node sync

As Mel,
I want notes and dreams to automatically appear in the Idea Graph as nodes,
So that the graph reflects my thought history in real time.

**Acceptance Criteria:**

**Given** a Note or Dream is created or updated, when `note-service.ts` or `dream-service.ts` calls `embeddingQueue.add('generate-embeddings', { entityType, entityId })`,
**Then** the BullMQ `embedding-worker.ts` calls Ollama `POST /api/embeddings` with model `nomic-embed-text` and the entity's content.

**Given** the embedding call succeeds, when the worker processes the response,
**Then** the 768-dimension float array is stored in `Note.embedding` or `Dream.embedding` in PostgreSQL, and a `sync-graph-node` job is enqueued.

**Given** the `sync-graph-node` job runs, when processed,
**Then** a Neo4j node `{ id, type, userId, label, createdAt }` is created or updated via the Neo4j driver.

**Given** a Note or Dream is deleted, when the `delete-graph-node` job runs,
**Then** the Neo4j node and all its `SIMILAR_TO` edges are deleted.

**Given** Ollama is unavailable, when the `generate-embeddings` job is attempted,
**Then** BullMQ retries with exponential backoff up to 5 attempts; the entity remains in PostgreSQL without an embedding until the retry succeeds.

---

## Story 9.2: Graph edge computation via cosine similarity

As Mel,
I want the graph to automatically create edges between semantically similar entries,
So that I can discover connections I didn't consciously make.

**Acceptance Criteria:**

**Given** the `compute-graph-edges` job runs for a new entity (triggered after `sync-graph-node` completes),
**When** cosine similarity is computed between the new node's embedding and all existing same-user node embeddings,
**Then** all pairs with similarity > 0.75 (configurable threshold) receive a `SIMILAR_TO { score, computedAt }` edge in Neo4j.

**Given** a node would have more than 20 edges, when edges are written,
**Then** only the top 20 by score are stored (the rest are discarded).

**Given** edge computation completes, when `GET /api/v1/graph/nodes` is called,
**Then** the new edges are reflected in the response.

---

## Story 9.3: Graph nodes API endpoint

As Mel,
I want to fetch graph nodes and their edges from the API with optional type filtering,
So that both web and mobile clients can render the graph.

**Acceptance Criteria:**

**Given** `GET /api/v1/graph/nodes`, when called,
**Then** all nodes and their `SIMILAR_TO` edges for the authenticated user are returned in `{ data: { nodes: [...], edges: [...] }, error: null }`.

**Given** `GET /api/v1/graph/nodes?type=note`, when called,
**Then** only `type: 'note'` nodes are returned, but edges connecting to `type: 'dream'` nodes are retained (cross-type edges are valid).

**Given** up to 500 nodes exist, when the endpoint responds,
**Then** the response is returned within a reasonable time under single-user load.

---

## Story 9.4: Web — Idea Graph full-screen D3.js view

As Mel,
I want to explore the full-screen interactive graph on the web,
So that I can discover and navigate connections between my thoughts visually.

**Acceptance Criteria:**

**Given** the Graph sidebar link or "Explore graph" link is clicked, when the Graph view opens,
**Then** D3.js renders all nodes and edges in an SVG canvas.

**Given** up to 500 nodes are rendered, when the graph loads,
**Then** there is no perceptible lag on the host PC browser.

**Given** the graph canvas, when mouse-dragged, then the viewport pans. When scroll+modifier-key is used, then the graph zooms in or out.

**Given** a node is clicked, when the Entry Detail panel slides in from the right,
**Then** the full content of the associated Note or Dream is displayed, including title, content, tags, and creation date.

**Given** the filter bar at the top, when "Notes only" chip is clicked,
**Then** non-Note nodes dim to 20% opacity while Note nodes remain at full opacity.

**Given** "All" filter chip is clicked, when it is active,
**Then** all nodes return to full opacity.

---

## Story 9.5: Web — Graph preview section on Dashboard

As Mel,
I want a read-only graph preview on the Dashboard,
So that I can get a quick sense of my thought connections from the home screen.

**Acceptance Criteria:**

**Given** the Dashboard loads, when the Graph preview section renders (full-width below the card grid),
**Then** a read-only thumbnail of the last 50 nodes and their edges is shown.

**Given** the "Explore graph" link in the preview is clicked,
**Then** the full-screen Graph view (`/graph`) opens.

**Given** graph data is loading, when the section renders,
**Then** a skeleton placeholder is shown.

---

## Story 9.6: Mobile — Graph screen (PC-connection required)

As Mel,
I want to access the Idea Graph on mobile when connected to my PC,
So that I can explore my thought connections at home.

**Acceptance Criteria:**

**Given** the Graph screen is opened and the PC backend is reachable, when graph data loads,
**Then** nodes and edges render in a pannable, pinch-to-zoom canvas.

**Given** a node is tapped, when the Entry Detail bottom sheet slides up,
**Then** the full entry content (Note or Dream) is displayed.

**Given** the PC is not reachable (offline), when the Graph screen opens,
**Then** a full-screen informational state is shown: "Graph requires a connection to your PC. Connect to your home network to explore." No partial load, no spinner.

**Given** the filter bar, when a type chip is tapped,
**Then** other node types dim and the active filter is highlighted.

---
