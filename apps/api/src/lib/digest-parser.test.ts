import { describe, expect, it } from 'vitest'
import { extractArticles } from './digest-parser.js'

const NEWSLETTER = `
<html><body>
  <a href="https://example.com/view?id=1">Lire en ligne</a>
  <h1>Ton dev digest du 25 septembre</h1>
  <a href="https://example.com/logo"><img src="https://example.com/logo.png" alt=""></a>
  <ol>
    <li><a href="https://dev.to/alice/react-19-server-actions">React 19 : les Server Actions expliquées</a> — dev.to</li>
    <li><a href="https://www.smashingmagazine.com/2026/09/css-anchor-positioning/">CSS anchor positioning, enfin utilisable</a></li>
    <li><a href='https://blog.example.org/postgres?utm_source=digest&amp;utm_medium=email'>Postgres 18 : ce qui change pour les index</a></li>
    <li><a href="https://dev.to/alice/react-19-server-actions">React 19 : les Server Actions expliquées</a></li>
    <li><a href="https://github.blog/2026-09-24-copilot/">Ce que l&#39;IA change &amp; ne change pas</a></li>
    <li><a href="https://nodejs.org/en/blog/release/v24">Node.js 24 passe en LTS</a></li>
  </ol>
  <a href="mailto:digest@example.com">Répondre à ce mail</a>
  <img src="https://track.example.com/track/open.gif?u=1">
  <p><a href="https://example.com/unsubscribe?u=1">Se désabonner</a> · <a href="https://example.com/preferences">Préférences</a></p>
</body></html>`

describe('extractArticles', () => {
  it('keeps the articles in order, once each, without the newsletter furniture', () => {
    expect(extractArticles(NEWSLETTER, null)).toEqual([
      {
        title: 'React 19 : les Server Actions expliquées',
        url: 'https://dev.to/alice/react-19-server-actions',
        source: 'dev.to',
      },
      {
        title: 'CSS anchor positioning, enfin utilisable',
        url: 'https://www.smashingmagazine.com/2026/09/css-anchor-positioning/',
        source: 'smashingmagazine.com',
      },
      {
        title: 'Postgres 18 : ce qui change pour les index',
        url: 'https://blog.example.org/postgres?utm_source=digest&utm_medium=email',
        source: 'blog.example.org',
      },
      {
        title: "Ce que l'IA change & ne change pas",
        url: 'https://github.blog/2026-09-24-copilot/',
        source: 'github.blog',
      },
      {
        title: 'Node.js 24 passe en LTS',
        url: 'https://nodejs.org/en/blog/release/v24',
        source: 'nodejs.org',
      },
    ])
  })

  it('falls back on the text version', () => {
    const text = [
      'Ton dev digest',
      '1. React 19 : les Server Actions expliquées — https://dev.to/alice/react-19',
      '2. Node.js 24 passe en LTS',
      'https://nodejs.org/en/blog/release/v24',
      'Se désabonner : https://example.com/unsubscribe',
    ].join('\n')
    expect(extractArticles(null, text).map((a) => [a.title, a.url])).toEqual([
      ['1. React 19 : les Server Actions expliquées', 'https://dev.to/alice/react-19'],
      ['2. Node.js 24 passe en LTS', 'https://nodejs.org/en/blog/release/v24'],
    ])
  })

  it('returns nothing for an e-mail without articles', () => {
    expect(extractArticles('<p>Pas de liens aujourd’hui.</p>', 'Pas de liens.')).toEqual([])
  })
})
