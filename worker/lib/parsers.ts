export type FeedItem = { title: string; url: string; summary: string; publishedAt: string | null };

export function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function tag(block: string, name: string): string {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i');
  return decodeEntities(block.match(re)?.[1] ?? '');
}

export function parseRss(xml: string): FeedItem[] {
  const blocks = xml.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) ?? [];
  return blocks.map((block) => {
    const title = tag(block, 'title');
    const linkHref = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1];
    const linkText = tag(block, 'link');
    const url = linkHref || linkText || block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i)?.[1]?.trim() || '';
    const rawDate = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date');
    const date = rawDate ? new Date(rawDate) : null;
    return { title, url: decodeEntities(url), summary: tag(block, 'description') || tag(block, 'summary') || tag(block, 'content'), publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null };
  }).filter((item) => item.title && /^https?:\/\//i.test(item.url));
}

export function stripHtml(html: string): string {
  return decodeEntities(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(p|div|li|h[1-6]|br|article)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/\n\s*\n+/g, '\n').trim();
}

/** Extract readable article text while rejecting error pages and section landing pages. */
export function extractArticleText(html: string, sourceId: string): string {
  const raw = html || '';
  const plain = stripHtml(raw);
  const plainLower = plain.toLowerCase();

  // Never store a site's 404 / access-denied / maintenance page as article content.
  const errorMarkers = [
    "we couldn't find that web page", "we could not find that web page",
    'page not found', 'error 404', '404 not found',
    'nous ne pouvons trouver cette page web', 'accès refusé', 'access denied',
    'temporarily unavailable', 'service unavailable'
  ];
  if (errorMarkers.some((marker) => plainLower.includes(marker))) return '';

  // Gazette RSS links can point to a whole issue/index page, not an individual notice.
  // The introductory boilerplate plus an issue index is not the legal instrument itself.
  if (sourceId.startsWith('canada-gazette-')) {
    const hasSectionBoilerplate = /the canada gazette, part (i|ii), consists of/i.test(plain);
    const looksLikeIssueIndex = /index\s+(?:december|january|february|march|april|may|june|july|august|september|october|november)/i.test(plain)
      || /table of contents/i.test(plain);
    if (hasSectionBoilerplate || looksLikeIssueIndex) return '';
  }

  // Remove non-content regions before selecting the article/main region.
  let cleaned = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = cleaned.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)>/i)?.[1]
    || cleaned.match(/<div[^>]+role=[\"']main[\"'][^>]*>([\s\S]*?)<\/div>/i)?.[1]
    || cleaned;
  const text = stripHtml(main).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  if (text.length < 180) return '';

  // Reject obvious site chrome / generic archive pages rather than presenting them as full text.
  const genericMarkers = ['subscribe to our newsletter', 'search canada.ca', 'you are here:', 'skip to main content'];
  if (genericMarkers.filter((marker) => text.toLowerCase().includes(marker)).length >= 2) return '';
  return text.slice(0, 18000);
}

export function classifyArticle(title: string, summary: string, sourceId: string): { category: string; legalStatus: string } {
  const text = `${title} ${summary}`.toLowerCase();
  if (sourceId.startsWith('skillselect-')) {
    return {
      category: 'Policy',
      legalStatus: 'Official program information — not legislation'
    };
  }
  if (sourceId.includes('gazette-p1')) return { category: 'Legislation', legalStatus: 'Proposed / Notice' };
  if (sourceId.includes('gazette-p2')) return { category: 'Legislation', legalStatus: 'Enacted / Regulation' };
  if (sourceId.includes('legislation-au')) {
    if (/inforce|in force/i.test(text)) return { category: 'Legislation', legalStatus: 'In force (register status)' };
    if (/repealed/i.test(text)) return { category: 'Legislation', legalStatus: 'Repealed (register status)' };
    if (/ceased/i.test(text)) return { category: 'Legislation', legalStatus: 'Ceased (register status)' };
    return { category: 'Legislation', legalStatus: 'Register entry — verify status' };
  }
  if (/proposed|draft regulation|consultation|exposure draft|invitation to comment/.test(text)) return { category: 'Policy', legalStatus: 'Proposed' };
  if (/commences?|comes into effect|effective from|will take effect|in force/.test(text)) return { category: 'Policy', legalStatus: 'Check effective date' };
  return { category: 'News', legalStatus: 'Unclassified' };
}

export function stableId(sourceId: string, url: string): string {
  return `${sourceId}:${url}`;
}
