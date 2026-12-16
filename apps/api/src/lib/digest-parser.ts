// Epic 19 (FR-43): pull the articles out of the dev-digest e-mail. The
// e-mail's exact layout isn't known yet (Mel's cloud task writes it), so this
// is generic: every link with a real title, minus the newsletter furniture.
// To be tuned on a real e-mail.

interface ExtractedArticle {
  title: string
  url: string
  source: string
}

const MAX_ARTICLES = 10
const MIN_TITLE = 12
const MAX_TITLE = 200

// Links that are the e-mail's furniture, not articles.
const FURNITURE =
  /(unsubscribe|d[ée]sabonn|d[ée]sinscri|preferences|pr[ée]f[ée]rences|view (it )?in (your )?browser|voir (dans|en) (le )?navigateur|lire en ligne|version en ligne|manage (your )?subscription|privacy|confidentialit[ée]|mentions l[ée]gales)/i
const FURNITURE_URL =
  /(unsubscribe|list-manage\.com\/unsubscribe|\/preferences|mailto:|\/track\/open|\/o\/|\.gif(\?|$))/i

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&ldquo;': '“',
  '&rdquo;': '”',
  '&hellip;': '…',
  '&mdash;': '—',
  '&ndash;': '–',
}

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&[a-z]+;|&#39;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? entity)
}

function clean(text: string): string {
  return decode(text.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function sourceOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function keep(articles: ExtractedArticle[], seen: Set<string>, title: string, url: string): void {
  if (!/^https?:\/\//i.test(url) || FURNITURE_URL.test(url) || seen.has(url)) return
  if (title.length < MIN_TITLE || title.length > MAX_TITLE || FURNITURE.test(title)) return
  seen.add(url)
  articles.push({ title, url, source: sourceOf(url) })
}

export function extractArticles(
  html: string | null | undefined,
  text: string | null | undefined,
): ExtractedArticle[] {
  const articles: ExtractedArticle[] = []
  const seen = new Set<string>()
  if (html) {
    const anchor = /<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi
    for (const match of html.matchAll(anchor)) {
      keep(articles, seen, clean(match[3] ?? ''), decode(match[2] ?? '').trim())
    }
  }
  // Plain-text e-mails (or none of the links had a title): "Title — https://…"
  // or "Title" on one line and the URL on the next.
  if (articles.length === 0 && text) {
    const lines = text.split(/\r?\n/).map((line) => line.trim())
    lines.forEach((line, index) => {
      const inline = /^(.*?)[\s:–—-]*\(?(https?:\/\/\S+?)\)?$/.exec(line)
      if (inline && inline[1] && inline[1].length >= MIN_TITLE) {
        keep(articles, seen, clean(inline[1]).replace(/[\s:–—-]+$/, ''), inline[2]!)
      } else if (/^https?:\/\/\S+$/.test(line) && index > 0) {
        keep(articles, seen, clean(lines[index - 1] ?? ''), line)
      }
    })
  }
  return articles.slice(0, MAX_ARTICLES)
}
