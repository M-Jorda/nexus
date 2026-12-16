import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import type { SearchResult } from '@nexus/types'

// Top-N by relevance, no cursor pagination — consistent with every other
// list endpoint in this app (deferred-work.md notes the same choice for
// GET /people, /dreams, /notes: none of them paginate either), and a search
// box's own UX expectation is "best matches first", not "browse everything".
const MAX_RESULTS = 30

interface SearchRow {
  id: string
  type: string
  label: string | null
  snippet: string
  createdAt: Date
  rank: number
}

// `ts_headline`'s StartSel/StopSel are inserted into the snippet verbatim,
// unescaped — using literal `<mark>` tags would mean rendering this snippet
// client-side required either `v-html` (XSS risk: unrelated HTML the note's
// own content happens to contain would render as real markup) or a lot of
// string-surgery to escape everything except our own tags. `\x01`/`\x02`
// (bytes no keyboard can type) are used as sentinel markers instead — the
// client escapes the whole snippet as plain text first, then only replaces
// these two bytes with real highlight elements (SearchPane.tsx).
//
// Distinct from graph-service.ts's embedding-based similarity search — this
// is lexical (does the text contain these words/phrases), Postgres-native
// via the generated `searchVector` columns (migration
// 20260723110824_add_fulltext_search_and_chat_query), not semantic. The two
// are complementary: this answers "where did I write this word", the graph
// answers "what's conceptually similar".
export async function search(fastify: FastifyInstance, userId: string, query: string): Promise<SearchResult[]> {
  const rows = await fastify.prisma.$queryRaw<SearchRow[]>(Prisma.sql`
    SELECT id, type, label, snippet, "createdAt", rank FROM (
      SELECT
        "id",
        'note'::text AS type,
        NULL::text AS label,
        ts_headline(
          'french', "content", websearch_to_tsquery('french', ${query}),
          E'MaxFragments=1, MaxWords=24, MinWords=8, StartSel=\\x01, StopSel=\\x02'
        ) AS snippet,
        "createdAt",
        ts_rank("searchVector", websearch_to_tsquery('french', ${query})) AS rank
      FROM "Note"
      WHERE "userId" = ${userId} AND "searchVector" @@ websearch_to_tsquery('french', ${query})

      UNION ALL

      SELECT
        "id",
        'dream'::text AS type,
        "title" AS label,
        ts_headline(
          'french', "narrative", websearch_to_tsquery('french', ${query}),
          E'MaxFragments=1, MaxWords=24, MinWords=8, StartSel=\\x01, StopSel=\\x02'
        ) AS snippet,
        "createdAt",
        ts_rank("searchVector", websearch_to_tsquery('french', ${query})) AS rank
      FROM "Dream"
      WHERE "userId" = ${userId} AND "searchVector" @@ websearch_to_tsquery('french', ${query})
    ) combined
    ORDER BY rank DESC, "createdAt" DESC
    LIMIT ${MAX_RESULTS}
  `)

  return rows.map((row) => ({
    id: row.id,
    type: row.type as 'note' | 'dream',
    label: row.label,
    snippet: row.snippet,
    createdAt: row.createdAt.toISOString(),
  }))
}
