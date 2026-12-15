// Scrap market news, tenders and auctions, from Google News search feeds (India).
//
//   GET ?topic=market|tenders|policy   → { items: [{ title, source, url, at }] }
//
// Public headlines only, nothing about the business; cached at the edge for an hour.

type Item = { title: string; source: string; url: string; at: string }

const QUERIES: Record<string, string> = {
  market:
    '("scrap price" OR "scrap prices" OR "scrap rates" OR "steel scrap" OR "copper scrap" OR "aluminium scrap" OR "brass scrap" OR "HMS scrap" OR "scrap market") India when:14d',
  tenders:
    '("scrap auction" OR "scrap e-auction" OR "e-auction of scrap" OR "scrap tender" OR "scrap disposal" OR "sale of scrap" OR "MSTC e-auction" OR "MSTC auction" OR "condemned vehicles auction" OR "forward auction") India when:30d',
  policy:
    '("scrap policy" OR "vehicle scrapping" OR "scrappage" OR "metal recycling" OR "scrap import" OR "GST on scrap" OR "recycling policy") India when:30d',
}

// A headline must be about the trade for its topic...
const RELEVANT: Record<string, RegExp> = {
  market: /scrap|steel|copper|alumin|brass|metal|iron|ferrous|recycl|\bLME\b|billet|ingot|ship.?break/i,
  tenders: /scrap|e-?auction|auction of|disposal|condemned|salvage|sale of|forward auction|tender for/i,
  policy: /scrap|recycl|end-of-life|\bELV\b|e-?waste|metal|GST|import duty|circular/i,
}
// ...and not one of the stories that share its words.
const NOISE =
  /fire tender|fire broke|fire breaks|blaze|fire at|murder|killed|dead|arrested|loot|theft|stolen|cricket|\bIPL\b|player|bollywood|symposium|addiction|appoint|takes charge|director|leadership|coal block/i

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim()
const tag = (xml: string, name: string) => decode(xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '')

function parse(xml: string, topic: string): Item[] {
  const out: Item[] = []
  const seen = new Set<string>()
  for (const [, block] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const source = tag(block!, 'source')
    let title = tag(block!, 'title')
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3))
    const url = tag(block!, 'link')
    const at = new Date(tag(block!, 'pubDate')).toISOString()
    const key = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .slice(0, 70)
    if (!title || !url.startsWith('https://') || !RELEVANT[topic]!.test(title) || NOISE.test(title) || seen.has(key)) continue
    seen.add(key)
    out.push({ title, source, url, at })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30)
}

export default async function handler(req: Request) {
  const topic = new URL(req.url).searchParams.get('topic') ?? 'market'
  const q = QUERIES[topic]
  if (!q) return new Response(JSON.stringify({ error: 'Unknown topic' }), { status: 400, headers: { 'content-type': 'application/json' } })
  try {
    const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; KantaNews/1.0)' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`feed ${res.status}`)
    const items = parse(await res.text(), topic)
    return new Response(JSON.stringify({ items }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400' },
    })
  } catch {
    return new Response(JSON.stringify({ error: 'News is not available right now' }), { status: 502, headers: { 'content-type': 'application/json' } })
  }
}
