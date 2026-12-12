import { describe, expect, it } from 'vitest';
import { classifyArticle, decodeEntities, extractArticleText, parseRss, stableId, stripHtml } from '../worker/lib/parsers';

describe('feed parser helpers', () => {
  it('decodes common XML entities and CDATA', () => {
    expect(decodeEntities('<![CDATA[Visa &amp; migration]]>')).toBe('Visa & migration');
  });
  it('parses RSS items and Atom entries', () => {
    const rss = `<rss><channel><item><title>Policy update</title><link>https://example.gov/a</link><description>New rules</description><pubDate>Sat, 12 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
    const atom = `<feed><entry><title>Atom update</title><link href="https://example.gov/b"/><summary>Summary</summary><updated>2026-12-12T10:00:00Z</updated></entry></feed>`;
    expect(parseRss(rss)[0]).toMatchObject({ title: 'Policy update', url: 'https://example.gov/a', summary: 'New rules' });
    expect(parseRss(atom)[0]).toMatchObject({ title: 'Atom update', url: 'https://example.gov/b', summary: 'Summary' });
  });
  it('ignores feed entries without a valid URL', () => {
    expect(parseRss('<rss><item><title>No link</title></item></rss>')).toHaveLength(0);
  });
  it('strips scripts and HTML', () => {
    expect(stripHtml('<p>Hello <b>world</b></p><script>bad()</script>')).toBe('Hello world');
  });
  it('rejects 404 pages instead of treating them as article content', () => {
    const html = '<main><h1>Error 404</h1><p>We couldn\'t find that Web page.</p></main>';
    expect(extractArticleText(html, 'canada-gazette-p2')).toBe('');
  });
  it('rejects Canada Gazette issue index boilerplate', () => {
    const html = '<main><p>The Canada Gazette, Part I, consists of a weekly issue.</p><p>Index December 5, 2026</p></main>';
    expect(extractArticleText(html, 'canada-gazette-p1')).toBe('');
  });
  it('extracts a real article body and removes navigation', () => {
    const html = '<header>Menu</header><main><h1>Immigration update</h1><p>' + 'This official notice explains the updated application requirements and the dates that apply to affected applicants. '.repeat(5) + '</p></main><footer>Footer</footer>';
    const text = extractArticleText(html, 'ircc-news');
    expect(text).toContain('Immigration update');
    expect(text).not.toContain('Footer');
  });
  it('labels Canada Gazette Part I as proposed/notice, not in force', () => {
    expect(classifyArticle('New notice', '', 'canada-gazette-p1')).toEqual({ category: 'Legislation', legalStatus: 'Proposed / Notice' });
  });
  it('creates deterministic article identifiers', () => {
    expect(stableId('ircc-news', 'https://example.gov/a')).toBe('ircc-news:https://example.gov/a');
  });
});
