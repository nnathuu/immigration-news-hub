import type { Env, ArticleRow } from './types';
import { parseRss, stripHtml, extractArticleText, classifyArticle, stableId } from './lib/parsers.ts';

const SOURCES = [
  { id: 'ircc-news', name: 'Immigration, Refugees and Citizenship Canada', country: 'Canada', type: 'rss', url: 'https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentofcitizenshipandimmigration&sort=publishedDate&orderBy=desc&pick=50&format=atom&atomtitle=Immigration,%20Refugees%20and%20Citizenship%20Canada' },
  { id: 'canada-gazette-p1', name: 'Canada Gazette — Part I', country: 'Canada', type: 'rss', url: 'https://www.gazette.gc.ca/rss/p1-eng.xml' },
  { id: 'canada-gazette-p2', name: 'Canada Gazette — Part II', country: 'Canada', type: 'rss', url: 'https://www.gazette.gc.ca/rss/p2-eng.xml' },
  {
  id: 'home-affairs-news',
  name: 'Australian Department of Home Affairs',
  country: 'Australia',
  type: 'html',
  url: 'https://immi.homeaffairs.gov.au/news-media?TermId=fdbe0e65-9d74-4c77-8ca9-68c99dd9a5e0&TermSetId=a76074c9-979d-4db3-adcc-34af89495da2&TermStoreId=1cafda66-8aac-4a45-95fa-3e03872913b6'
  },
  {
  id: 'home-affairs-portfolio',
  name: 'Australian Home Affairs — Portfolio & OMARA',
  country: 'Australia',
  type: 'html',
  url: 'https://www.homeaffairs.gov.au/news-media/archive/overview'
  },
  {
  id: 'skillselect-current-rounds',
  name: 'Home Affairs — SkillSelect Current Rounds',
  country: 'Australia',
  type: 'html',
  url: 'https://immi.homeaffairs.gov.au/visas/working-in-australia/skillselect/rounds/invitation-rounds'
  },
  {
  id: 'skillselect-previous-rounds',
  name: 'Home Affairs — SkillSelect Previous Rounds',
  country: 'Australia',
  type: 'html',
  url: 'https://immi.homeaffairs.gov.au/visas/working-in-australia/skillselect/rounds/previous-rounds'
  },
  { id: 'legislation-au', name: 'Federal Register of Legislation', country: 'Australia', type: 'api', url: 'https://api.prod.legislation.gov.au/v1/' }
] as const;

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { headers: { 'User-Agent': 'BorderBrief/1.0 (official-source-monitor)', 'Accept': 'application/atom+xml, application/rss+xml, application/xml, text/html, application/json' }, cf: { cacheTtl: 300, cacheEverything: true } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function decodeHomeAffairsMarkup(html: string): string {
  return html
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
    .replace(/\\u0027/gi, "'")
    .replace(/\\u0022/gi, '"')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u0003/gi, '');
}


function parseHomeAffairsPage(
  html: string,
  pageUrl: string
) {
  const decoded = decodeHomeAffairsMarkup(html);

  const anchors = [
    ...decoded.matchAll(
      /<a\b([^>]*)>([\s\S]*?)<\/a>/gi
    )
  ];

  const items: {
    title: string;
    url: string;
    summary: string;
    publishedAt: string | null;
  }[] = [];

  let nextUrl: string | null = null;

  for (let i = 0; i < anchors.length; i++) {
    const match = anchors[i];

    const attrs = match[1];
    const innerHtml = match[2];

    const href = attrs.match(
      /\bhref\s*=\s*["']([^"']+)["']/i
    )?.[1];

    const anchorText = stripHtml(innerHtml)
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();

    if (!href) continue;

    let link: URL;

    try {
      link = new URL(
        href.replace(/&amp;/g, '&'),
        pageUrl
      );
    } catch {
      continue;
    }

    // Nhận diện nút chuyển trang Next.
    const isNext =
      /^next$/i.test(anchorText) ||
      /\bnext\b/i.test(attrs);

    if (
      isNext &&
      link.hostname === new URL(pageUrl).hostname
    ) {
      nextUrl = link.toString();
      continue;
    }

    // Chỉ lấy bài viết có itemId.
    if (
      !/\/news-media\/archive\/article/i.test(link.pathname) ||
      !link.searchParams.has('itemId')
    ) {
      continue;
    }

    if (!anchorText || anchorText.length < 8) continue;

    link.hash = '';

    const articleUrl = link.toString();

    // Tìm ngày đăng ở vùng HTML gần tiêu đề.
    const before = decoded.slice(
      Math.max(0, (match.index ?? 0) - 500),
      match.index ?? 0
    );

    const dateMatches = [
      ...before.matchAll(
        /\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/g
      )
    ];

    const rawDate = dateMatches.at(-1)?.[1];

    const parsedDate = rawDate
      ? new Date(`${rawDate} 00:00:00 UTC`)
      : null;

    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : null;

    // Lấy đoạn preview nằm sau tiêu đề.
    const nextAnchor =
      anchors[i + 1]?.index ?? decoded.length;

    const after = decoded.slice(
      (match.index ?? 0) + match[0].length,
      nextAnchor
    );

    const summary = stripHtml(after)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);

    items.push({
      title: anchorText,
      url: articleUrl,
      summary,
      publishedAt
    });
  }

  return { items, nextUrl };
}


async function parseHomeAffairsArchive(
  startUrl: string,
  portfolioOnly = false
) {
  const articles = new Map<string, {
    title: string;
    url: string;
    summary: string;
    publishedAt: string | null;
  }>();

  const visitedPages = new Set<string>();

  let currentUrl: string | null = startUrl;

  // Tối đa 5 trang cho mỗi lần refresh.
  for (let page = 0; page < 5 && currentUrl; page++) {
    if (visitedPages.has(currentUrl)) break;

    visitedPages.add(currentUrl);

    const html = await fetchText(currentUrl);

    const result = parseHomeAffairsPage(
      html,
      currentUrl
    );

    for (const item of result.items) {
      const relevant =
        /visa|immigration|migration|citizenship|omara|skillselect|refugee|border|immiaccount|working holiday|permanent resident|humanitarian|asylum|protection/i;

      // Portfolio Archive có nhiều nội dung không liên quan
      // nên chỉ giữ nội dung liên quan đến di trú.
      if (
        portfolioOnly &&
        !relevant.test(`${item.title} ${item.summary}`)
      ) {
        continue;
      }

      articles.set(item.url, item);
    }

    const next = result.nextUrl;

    if (!next || visitedPages.has(next)) break;

    currentUrl = next;
  }

  return [...articles.values()].slice(0, 100);
}

function parseSkillSelectRounds(
  html: string,
  pageUrl: string
) {
  const decoded = decodeHomeAffairsMarkup(html);
  const plain = stripHtml(decoded);

  const matches = [
    ...plain.matchAll(
      /Invitations issued on\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/gi
    )
  ];

  // Chỉ giữ các đợt mời từ đầu năm 2026 trở đi để loại bỏ dữ liệu cũ (2023–2025)
  const minTimestamp = Date.parse('2026-01-01T00:00:00Z');

  const items: {
    title: string;
    url: string;
    summary: string;
    publishedAt: string | null;
  }[] = [];

  const seenDates = new Set<string>();

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const roundDate = match[1];
    const parsedDate = new Date(`${roundDate} 00:00:00 UTC`);

    const timestamp = parsedDate.getTime();
    if (Number.isNaN(timestamp)) continue;

    // Bỏ qua các đợt mời cũ trước mốc thời gian chọn lọc
    if (timestamp < minTimestamp) continue;

    const dateKey = parsedDate.toISOString().slice(0, 10);

    if (seenDates.has(dateKey)) continue;
    seenDates.add(dateKey);

    const start = match.index ?? 0;
    const nextStart = matches[i + 1]?.index
      ?? Math.min(plain.length, start + 3000);

    const excerpt = plain
      .slice(start, nextStart)
      .replace(/\s+/g, ' ')
      .trim();

    items.push({
      title: `SkillSelect invitation round — ${roundDate}`,
      url: `${pageUrl}#round-${dateKey}`,
      summary:
        `Official SkillSelect invitation round. ` +
        `Round date: ${roundDate}. ` +
        excerpt.slice(0, 900),
      publishedAt: parsedDate.toISOString()
    });
  }

  // Sắp xếp bài mới nhất lên đầu
  items.sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return tB - tA;
  });

  return items;
}

async function parseLegislationApi() {
  const base = 'https://api.prod.legislation.gov.au/v1';

  // Thu thập và gộp kết quả, loại bỏ title trùng ID.
  const searchTerms = ['Migration', 'Visa', 'Citizenship', 'Refugee'];

  const searchResults = await Promise.all(
    searchTerms.map(async (term) => {
      const res = await fetchText(`${base}/titles?$search=${encodeURIComponent(term)}&$top=50&$count=true`);
      return (JSON.parse(res) as { value?: Record<string, unknown>[] }).value ?? [];
    })
  );

// Gộp và loại trùng bằng Register ID
  const uniqueTitles = new Map<string, Record<string, unknown>>(
    searchResults.flat().filter((r) => r.id).map((r) => [String(r.id), r])
  );

  const titles = [...uniqueTitles.values()]
    .filter((r) => /migration|immigration|visa|refugee|citizenship/i.test(String(r.name ?? r.title ?? '')))
    .sort((a, b) => (Date.parse(String(b.makingDate ?? '')) || 0) - (Date.parse(String(a.makingDate ?? '')) || 0))
    .slice(0, 30);

  const items = await Promise.all(
    titles.map(async (row) => {
      const title = String(row.name ?? row.title ?? '');
      const id = String(row.id ?? '');

      try {
        const versionsText = await fetchText(
          `${base}/versions?$filter=titleId eq '${id}'&$orderby=start desc&$top=1`
        );

        const versions = JSON.parse(versionsText) as {
          value?: Record<string, unknown>[];
        };

        const version = versions.value?.[0];

        const date = String(
          version?.start ?? row.makingDate ?? ''
        ).slice(0, 10);

        const status = String(
          version?.status ?? row.status ?? 'Status not confirmed'
        );

        // Không đưa văn bản đã bãi bỏ hoặc bị thay thế
        // vào danh sách cập nhật pháp luật hiện hành.
        if (/repealed|superseded|ceased/i.test(status)) {
          return null;
        }

        const url = date
          ? `https://www.legislation.gov.au/${encodeURIComponent(id)}/${encodeURIComponent(date)}/text`
          : `https://www.legislation.gov.au/${encodeURIComponent(id)}`;

        return {
          title,
          url,
          summary:
            `Federal Register status: ${status}. ` +
            `Latest version date: ${date || 'not supplied'}. ` +
            `Register ID: ${id}.`,
          publishedAt:
            date && !Number.isNaN(Date.parse(date))
              ? new Date(`${date}T00:00:00Z`).toISOString()
              : null
        };
      } catch {
        // Không tự tạo một bài viết khi không kiểm tra được version.
        return null;
      }
    })
  );

  return items.filter(
    (item): item is NonNullable<typeof item> => item !== null
  );
}

async function upsertItems(env: Env, source: typeof SOURCES[number], items: ReturnType<typeof parseRss>) {
  const now = new Date().toISOString();
  let count = 0;
  for (const item of items) {
    if (!item.title || !item.url) continue;
    const id = stableId(source.id, item.url);
    const { category, legalStatus } = classifyArticle(item.title, item.summary, source.id);
    await env.DB.prepare(`INSERT INTO articles (id,source_id,source_name,country,category,legal_status,title,summary,content,url,published_at,language,first_seen_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title, summary=CASE WHEN excluded.summary='' THEN articles.summary ELSE excluded.summary END, updated_at=excluded.updated_at`)
      .bind(id, source.id, source.name, source.country, category, legalStatus, item.title, item.summary.slice(0, 5000), '', item.url, item.publishedAt, 'en', now, now).run();
    count++;
  }
  await env.DB.prepare(`INSERT INTO source_status (source_id,source_name,country,last_checked_at,last_success_at,last_error,items_found) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(source_id) DO UPDATE SET last_checked_at=excluded.last_checked_at,last_success_at=excluded.last_success_at,last_error=NULL,items_found=excluded.items_found`)
    .bind(source.id, source.name, source.country, now, now, null, count).run();
  return count;
}

async function refreshSource(env: Env, source: typeof SOURCES[number]) {
  try {
    let items: ReturnType<typeof parseRss> = [];
    if (source.type === 'rss') {
      items = parseRss(await fetchText(source.url));
    } else if (source.type === 'html') {
      items = source.id.startsWith('skillselect-')
        ? parseSkillSelectRounds(await fetchText(source.url), source.url)
        : await parseHomeAffairsArchive(source.url, source.id === 'home-affairs-portfolio');
    } else if (source.type === 'api') {
      items = await parseLegislationApi();
    }

// Không đánh dấu nguồn thành công nếu không lấy được bài viết nào
    if (items.length === 0) throw new Error(`No articles found for source: ${source.id}`);
    const count = await upsertItems(env, source, items);
    return { source: source.id, success: true, count };
  } catch (error) {
    const now = new Date().toISOString();
    const message = error instanceof Error ? error.message : 'Unknown source error';
    await env.DB.prepare(`INSERT INTO source_status (source_id,source_name,country,last_checked_at,last_error,items_found) VALUES (?,?,?,?,?,0)
      ON CONFLICT(source_id) DO UPDATE SET last_checked_at=excluded.last_checked_at,last_error=excluded.last_error`)
      .bind(source.id, source.name, source.country, now, message).run();
    return { source: source.id, success: false, error: message };
  }
}

async function refreshAll(env: Env) {
  const results = [];
  for (const source of SOURCES) results.push(await refreshSource(env, source));
  return results;
}

async function translateArticle(env: Env, id: string) {
  const article = await env.DB.prepare('SELECT * FROM articles WHERE id=?').bind(id).first<ArticleRow>();
  if (!article) return json({ error: 'Article not found' }, 404);
  const cached = await env.DB.prepare('SELECT title_vi,summary_vi,content_vi FROM translations WHERE article_id=?').bind(id).first<{title_vi:string;summary_vi:string;content_vi:string}>();
  if (cached) return json({ ...article, ...cached, translationCached: true });
  if (!env.GEMINI_API_KEY) return json({ error: 'Vietnamese translation is not configured. Add GEMINI_API_KEY as a Worker secret.' }, 503);
  const model = env.GEMINI_MODEL || 'gemini-3.8-flash';
  const sourceText = `TITLE: ${article.title}\nSUMMARY: ${article.summary}\nCONTENT: ${article.content}`.slice(0, 12000);
  const prompt = `Translate the following official Canadian/Australian immigration government publication into precise Vietnamese. Return ONLY valid JSON with keys title_vi, summary_vi, content_vi. Preserve all numbers, dates, visa subclass names, program names, legal citations, agency names and URLs exactly. Do not infer missing effective dates. Preserve uncertainty and distinguish proposed from enacted rules. Do not add facts. If content is empty, return an empty content_vi.\n\n${sourceText}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }) });
  if (!response.ok) return json({ error: `Translation provider returned HTTP ${response.status}` }, 502);
  const payload = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return json({ error: 'Translation provider returned an empty response' }, 502);
  let translated: { title_vi: string; summary_vi: string; content_vi: string };
  try { translated = JSON.parse(text); } catch { return json({ error: 'Could not parse translation JSON' }, 502); }
  await env.DB.prepare('INSERT OR REPLACE INTO translations (article_id,title_vi,summary_vi,content_vi,translated_at,model) VALUES (?,?,?,?,?,?)')
    .bind(id, translated.title_vi || article.title, translated.summary_vi || '', translated.content_vi || '', new Date().toISOString(), model).run();
  return json({ ...article, ...translated, translationCached: false });
}

async function getArticleDetail(env: Env, id: string) {
  const article = await env.DB.prepare('SELECT * FROM articles WHERE id=?').bind(id).first<ArticleRow>();
  if (!article) return json({ error: 'Article not found' }, 404);
  // Re-validate any previously cached body. Older builds could have stored a 404 page
  // or a Gazette issue index as if it were the article itself.
  if (article.content) {
    const cachedLooksBad = /we couldn't find that web page|error 404|nous ne pouvons trouver cette page web|the canada gazette, part (i|ii), consists of/i.test(article.content);
    if (cachedLooksBad) {
      await env.DB.prepare('UPDATE articles SET content=\'\',updated_at=? WHERE id=?').bind(new Date().toISOString(), id).run();
      await env.DB.prepare('DELETE FROM translations WHERE article_id=?').bind(id).run();
      article.content = '';
    }
  }
  if (!article.content) {
    try {
      const html = await fetchText(article.url);
      const content = extractArticleText(html, article.source_id);
      if (content) {
        await env.DB.prepare('UPDATE articles SET content=?,updated_at=? WHERE id=?').bind(content, new Date().toISOString(), id).run();
        article.content = content;
      }
    } catch { /* Keep the feed summary and official source link if full-text extraction is blocked. */ }
  }
  return json({ ...article, contentAvailable: Boolean(article.content) });
}

async function getArticles(env: Env, url: URL) {
  const country = url.searchParams.get('country');
  const source = url.searchParams.get('source');
  const category = url.searchParams.get('category');
  const q = url.searchParams.get('q');
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 100), 1), 200);
  const conditions: string[] = [];
  const values: (string | number)[] = [];
  if (country && country !== 'All') { conditions.push('country=?'); values.push(country); }
  if (source && source !== 'All') { conditions.push('source_id=?'); values.push(source); }
  if (category && category !== 'All') { conditions.push('category=?'); values.push(category); }
  if (q) { conditions.push('(title LIKE ? OR summary LIKE ?)'); values.push(`%${q}%`, `%${q}%`); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await env.DB.prepare(`SELECT a.*, t.title_vi,t.summary_vi,t.content_vi FROM articles a LEFT JOIN translations t ON t.article_id=a.id ${where} ORDER BY COALESCE(a.published_at,a.first_seen_at) DESC LIMIT ?`)
    .bind(...values, limit).all<ArticleRow>();
  return json({ articles: result.results, total: result.results.length });
}

async function cleanupOldNews(env: Env) {
  const result = await env.DB.prepare(`
    DELETE FROM articles
    WHERE category = 'News'
      AND published_at IS NOT NULL
      AND datetime(published_at) < datetime('now', '-3 years')
  `).run();

  return result.meta.changes ?? 0;
}

async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(request.url);
  if (url.pathname === '/api/health') return json({ ok: true, name: 'BorderBrief', time: new Date().toISOString() });
  if (url.pathname === '/api/news' && request.method === 'GET') return getArticles(env, url);
  if (url.pathname.startsWith('/api/news/') && request.method === 'GET' && !url.pathname.endsWith('/translate')) {
    return getArticleDetail(env, decodeURIComponent(url.pathname.slice('/api/news/'.length)));
  }
  if (url.pathname === '/api/sources' && request.method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM source_status ORDER BY country,source_name').all();
    return json({ sources: rows.results, configuredSources: SOURCES.map(({id,name,country,type}) => ({id,name,country,type})) });
  }
  if (url.pathname.startsWith('/api/news/') && url.pathname.endsWith('/translate') && request.method === 'POST') {
    const id = decodeURIComponent(url.pathname.slice('/api/news/'.length, -'/translate'.length));
    return translateArticle(env, id);
  }
  if (url.pathname === '/api/refresh' && request.method === 'POST') {
    const expected = env.ADMIN_REFRESH_TOKEN;
    if (expected && request.headers.get('Authorization') !== `Bearer ${expected}`) return json({ error: 'Unauthorized' }, 401);
    if (!expected) {
      const previous = await env.DB.prepare('SELECT last_requested_at FROM refresh_control WHERE id=1').first<{ last_requested_at: string }>();
      if (previous && Date.now() - Date.parse(previous.last_requested_at) < 10 * 60 * 1000) {
        return json({ error: 'Manual refresh is limited to once every 10 minutes. The scheduled 3-hour refresh continues normally.' }, 429);
      }
      await env.DB.prepare('INSERT INTO refresh_control (id,last_requested_at) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET last_requested_at=excluded.last_requested_at')
        .bind(new Date().toISOString()).run();
    }
    return json({ results: await refreshAll(env) });
  }
  if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
  return env.ASSETS.fetch(request);
}

export default {
  fetch(request: Request, env: Env) { return handle(request, env); },
  async scheduled(
  _controller: ScheduledController,
  env: Env,
  ctx: ExecutionContext
) {
  ctx.waitUntil(
    (async () => {
      await refreshAll(env);
      await cleanupOldNews(env);
    })()
  ); }
};
