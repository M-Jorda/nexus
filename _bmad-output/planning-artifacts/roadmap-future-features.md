# Roadmap — Future Features

Backlog of feature ideas not yet scoped into a formal epic/story. Not prioritized against the
current sprint — captured here so they aren't lost, to be turned into proper epics/stories
when picked up.

---

## Chat / RAG on personal notes

**Logged:** 2026-07-23, at Mel's request, following the second-brain landscape comparison
(`second-brain-landscape-comparison-2026-07-23.md`).

**What it is:** a conversational interface where Mel can ask a question in natural language
("qu'est-ce que j'ai écrit sur X ?", "résume mes notes de la semaine dernière") and get a
synthesized answer grounded in his own Notes/Dreams, instead of only browsing the Idea Graph.

**Why it matters:** identified as the single most expected feature by 2026 market standards
(Khoj, Reor, Mem, Reflect, Notion AI, Tana all ship some form of this) and the comparison
report flagged it as NEXUS's most visible gap.

**Why it should be cheaper than for most competitors:** the embedding infrastructure already
exists (`graph-service.ts`, Postgres stores embeddings as the source of truth, Neo4j stores
topology only per `architecture.md`) — most of the retrieval half of RAG is already built for
the Idea Graph's similarity search. The new work is primarily: a generation step (LLM call
over retrieved context — `NEXUS_OLLAMA_BASE_URL` already exists for local embeddings, could
extend to a local chat model, or call out to a hosted LLM), a chat UI (web + mobile), and a
retrieval query path distinct from the graph's edge-computation one (top-k similarity search
scoped to a free-text question rather than to one entity's own embedding).

**Open questions for whoever scopes this:** local model (Ollama) vs. hosted API (cost,
privacy trade-off — this is explicitly a private personal system); which entities are
in-scope for retrieval (Notes + Dreams only, matching the current graph, or also Habits/
Nutrition/People?); conversation history persistence or stateless per-question.

---

## Advanced full-text search

**Logged:** 2026-07-23, at Mel's request, same source as above.

**What it is:** fast, robust full-text/fuzzy search across the whole corpus (Notes, Dreams,
People, etc.) — "where did I write this exact word" — distinct from and complementary to the
Idea Graph's semantic similarity search ("what's related to this").

**Why it matters:** standard in every mainstream PKM competitor (Obsidian, Logseq, Joplin,
Roam); currently likely absent or basic in NEXUS.

**Likely approach (not yet investigated in depth):** Postgres already stores all the text
content — `pg_trgm` + `tsvector`/`tsquery` (native Postgres full-text search) would avoid
introducing a new infrastructure dependency (Elasticsearch/Meilisearch/Typesense), consistent
with this project's "avoid new infra unless needed" posture. Worth a short technical-research
pass before committing to an approach — flagged as "if ce n'est pas trop compliqué" by Mel,
suggesting Postgres-native search should be tried first before reaching for a dedicated
search engine.

---

## Sources

- `_bmad-output/planning-artifacts/second-brain-landscape-comparison-2026-07-23.md`
- `_bmad-output/planning-artifacts/hosting-comparison-2026-07-23.md`
