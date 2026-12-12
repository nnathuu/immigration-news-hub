import { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, Clock3, ExternalLink, FileText, Globe2, Languages, LoaderCircle, Moon, RefreshCw, Search, ShieldCheck, Sun, X } from 'lucide-react';
import type { Article, SourceStatus } from './types';

const API = import.meta.env.VITE_API_BASE || '';
type Lang = 'en' | 'vi';
type Country = 'All' | 'Canada' | 'Australia';
const fmtDate = (value: string | null, lang: Lang) => value ? new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : (lang === 'vi' ? 'Chưa rõ ngày' : 'Date unavailable');

export default function App() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [sources, setSources] = useState<SourceStatus[]>([]);
  const [country, setCountry] = useState<Country>('All');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [lang, setLang] = useState<Lang>('en');
  const [dark, setDark] = useState(() => localStorage.getItem('bb-theme') === 'dark');
  const [active, setActive] = useState<Article | null>(null);
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const copy = lang === 'vi' ? {
    eyebrow: 'THE IMMIGRATION INTELLIGENCE DESK', heading: 'Theo dõi chính sách di trú.', sub: 'Tin tức và văn bản chính thống từ Canada & Australia, tập trung vào những thay đổi có thể ảnh hưởng đến hồ sơ di trú.', search: 'Tìm kiếm tin tức, visa, chính sách...', all: 'Tất cả', news: 'Tin tức', policy: 'Chính sách', legislation: 'Pháp luật', latest: 'Tin mới nhất', sources: 'Nguồn theo dõi', update: 'Cập nhật', updated: 'Cập nhật gần nhất', read: 'Đọc bài gốc', detail: 'Chi tiết bài viết', original: 'Nguồn tiếng Anh', noNews: 'Chưa có tin phù hợp', loading: 'Đang tải tin...', preview: 'Xem nội dung', translated: 'Bản dịch AI', translate: 'Dịch sang tiếng Việt', disclaimer: 'Bản dịch AI chỉ hỗ trợ tham khảo. Luôn kiểm tra văn bản và đường dẫn chính thức trước khi tư vấn.', allCountries: 'Tất cả quốc gia', country: 'Quốc gia', category: 'Loại tin', close: 'Đóng', openSource: 'Mở nguồn chính thức', empty: 'Chưa có dữ liệu. Hãy chạy cập nhật nguồn lần đầu.'
  } : {
    eyebrow: 'THE IMMIGRATION INTELLIGENCE DESK', heading: 'Immigration policy, in focus.', sub: 'Official updates and legislation from Canada & Australia, with a focus on changes that may affect immigration applications.', search: 'Search news, visas, policies...', all: 'All', news: 'News', policy: 'Policy', legislation: 'Legislation', latest: 'Latest updates', sources: 'Monitored sources', update: 'Refresh', updated: 'Last updated', read: 'Read original', detail: 'Article details', original: 'Original English', noNews: 'No matching updates', loading: 'Loading updates...', preview: 'Preview', translated: 'AI translation', translate: 'Translate to Vietnamese', disclaimer: 'AI translation is for reading assistance only. Verify the official text and source link before advising on an application.', allCountries: 'All countries', country: 'Country', category: 'Category', close: 'Close', openSource: 'Open official source', empty: 'No data yet. Run the first source refresh.'
  };

  async function load() {
    setError('');
    try {
      const params = new URLSearchParams({ limit: '150' });
      if (country !== 'All') params.set('country', country);
      if (category !== 'All') params.set('category', category);
      if (query.trim()) params.set('q', query.trim());
      const [newsRes, sourceRes] = await Promise.all([fetch(`${API}/api/news?${params}`), fetch(`${API}/api/sources`)]);
      if (!newsRes.ok) throw new Error(`News API: HTTP ${newsRes.status}`);
      const news = await newsRes.json();
      setArticles(news.articles || []);
      if (sourceRes.ok) { const s = await sourceRes.json(); setSources(s.sources || []); }
      setLastUpdated(new Date().toISOString());
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load news'); }
  }
  useEffect(() => { void load(); }, [country, category]);
  useEffect(() => { const t = window.setTimeout(() => void load(), 350); return () => window.clearTimeout(t); }, [query]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('bb-theme', dark ? 'dark' : 'light'); }, [dark]);

  async function refresh() {
    setBusy(true); setError('');
    try {
      const response = await fetch(`${API}/api/refresh`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      await load();
      const failures = (result.results || []).filter((x: {success:boolean}) => !x.success).length;
      if (failures) setError(`${failures} source(s) could not be refreshed. Check source status below.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Refresh failed'); }
    finally { setBusy(false); }
  }

  async function openArticle(article: Article) {
    setActive(article);
    let detailArticle = article;
    try {
      const response = await fetch(`${API}/api/news/${encodeURIComponent(article.id)}`);
      if (response.ok) {
        const detail = await response.json();
        detailArticle = { ...article, ...detail };
        setArticles(prev => prev.map(a => a.id === article.id ? { ...a, ...detail } : a));
        setActive(prev => prev?.id === article.id ? { ...prev, ...detail } : prev);
      }
    } catch { /* The official link remains available if detail extraction fails. */ }
    if (lang === 'vi' && !detailArticle.title_vi) await translate(detailArticle);
  }
  async function translate(article: Article) {
    setTranslating(true);
    try {
      const res = await fetch(`${API}/api/news/${encodeURIComponent(article.id)}/translate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Translation unavailable');
      setArticles((prev) => prev.map((a) => a.id === article.id ? { ...a, ...data } : a));
      setActive((prev) => prev?.id === article.id ? { ...prev, ...data } : prev);
    } catch (e) { setError(e instanceof Error ? e.message : 'Translation failed'); }
    finally { setTranslating(false); }
  }

  const visible = articles;
  const counts = useMemo(() => ({ all: articles.length, canada: articles.filter(a => a.country === 'Canada').length, australia: articles.filter(a => a.country === 'Australia').length }), [articles]);
  const statusFor = (id: string) => sources.find(s => s.source_id === id);
  const textTitle = (a: Article) => lang === 'vi' && a.title_vi ? a.title_vi : a.title;
  const textSummary = (a: Article) => lang === 'vi' && a.summary_vi ? a.summary_vi : a.summary;

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top"><span className="brand-mark"><Globe2 size={20}/></span><span>border<span className="brand-accent">brief</span><small>IMMIGRATION INTELLIGENCE</small></span></a>
      <div className="top-actions">
        <button className="icon-button" onClick={() => setLang(lang === 'en' ? 'vi' : 'en')} title="Language"><Languages size={17}/><span>{lang === 'en' ? 'EN' : 'VI'}</span></button>
        <button className="icon-button" onClick={() => setDark(!dark)} title="Toggle theme">{dark ? <Sun size={17}/> : <Moon size={17}/>}</button>
        <button className="refresh-button" onClick={refresh} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <RefreshCw size={16}/>}<span>{copy.update}</span></button>
      </div>
    </header>

    <main id="top" className="main-content">
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span className="live-dot"/>{copy.eyebrow}</div><h1>{copy.heading}</h1><p>{copy.sub}</p>
          <div className="hero-meta"><span><ShieldCheck size={15}/> Official sources only</span><span><Clock3 size={15}/> 3-hour update cycle</span></div>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="orb orb-one"/><div className="orb orb-two"/><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-globe"><Globe2 size={78} strokeWidth={1}/></div><span className="float-tag tag-ca">CA</span><span className="float-tag tag-au">AU</span></div>
      </section>

      <section className="stats-row">
        <div className="stat-card"><span className="stat-label">{copy.latest}</span><strong>{counts.all.toString().padStart(2,'0')}</strong><span className="stat-foot">Official updates</span></div>
        <div className="stat-card"><span className="stat-label">Canada</span><strong>{counts.canada.toString().padStart(2,'0')}</strong><span className="stat-foot">IRCC · Gazette</span></div>
        <div className="stat-card"><span className="stat-label">Australia</span><strong>{counts.australia.toString().padStart(2,'0')}</strong><span className="stat-foot">Home Affairs · Register</span></div>
        <div className="stat-card update-stat"><span className="stat-label">{copy.updated}</span><strong className="update-time">{lastUpdated ? new Date(lastUpdated).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '—'}</strong><span className="stat-foot">Auto refresh every 3 hours</span></div>
      </section>

      <section className="feed-section">
        <div className="section-heading"><div><div className="eyebrow">CURATED GOVERNMENT UPDATES</div><h2>{copy.latest}</h2></div><div className="result-count"><span className="live-dot"/> {visible.length} {lang === 'vi' ? 'bài viết' : 'articles'}</div></div>
        <div className="toolbar">
          <div className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder={copy.search}/>{query && <button onClick={() => setQuery('')}><X size={15}/></button>}</div>
          <div className="filter-group" aria-label={copy.country}><Globe2 size={15}/><select value={country} onChange={e => setCountry(e.target.value as Country)}><option value="All">{copy.allCountries}</option><option value="Canada">Canada</option><option value="Australia">Australia</option></select><ChevronDown size={14}/></div>
          <div className="filter-group" aria-label={copy.category}><FileText size={15}/><select value={category} onChange={e => setCategory(e.target.value)}><option value="All">{copy.all}</option><option value="News">{copy.news}</option><option value="Policy">{copy.policy}</option><option value="Legislation">{copy.legislation}</option></select><ChevronDown size={14}/></div>
        </div>
        {error && <div className="notice error-notice">{error}</div>}
        {visible.length === 0 ? <div className="empty-state"><BookOpen size={30}/><h3>{copy.noNews}</h3><p>{articles.length === 0 ? copy.empty : 'Try another search or filter.'}</p><button className="refresh-button" onClick={refresh} disabled={busy}><RefreshCw size={15}/> {copy.update}</button></div> : <div className="news-grid">
          {visible.map((article) => <article className="news-card" key={article.id} onClick={() => void openArticle(article)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') void openArticle(article); }}>
            <div className="card-top"><span className={`country-chip ${article.country.toLowerCase()}`}><span className="country-dot"/>{article.country}</span><span className="date-label">{fmtDate(article.published_at, lang)}</span></div>
            <div className="source-name">{article.source_name}</div>
            <h3>{textTitle(article)}</h3>
            <p className="card-summary">{textSummary(article) || (lang === 'vi' ? 'Mở bài viết để xem thông tin từ nguồn chính thức.' : 'Open the source publication for the full official details.')}</p>
            <div className="card-bottom"><div className="tag-list"><span className="type-tag">{article.category}</span><span className="legal-tag">{article.legal_status}</span></div><button className="open-card" aria-label={copy.preview}><ArrowUpRight size={17}/></button></div>
          </article>)}
        </div>}
      </section>

      <section className="sources-section"><div className="section-heading"><div><div className="eyebrow">SOURCE MONITOR</div><h2>{copy.sources}</h2></div><span className="source-count">{sources.length || 5} TRACKED</span></div>
        <div className="source-grid">{[
          ['ircc-news','IRCC Newsroom','Canada','RSS / Atom'],['canada-gazette-p1','Canada Gazette · Part I','Canada','RSS'],['canada-gazette-p2','Canada Gazette · Part II','Canada','RSS'],['home-affairs-news','Department of Home Affairs','Australia','Official archive'],['legislation-au','Federal Register of Legislation','Australia','REST API']
        ].map(([id,name,countryName,kind]) => { const s = statusFor(id); return <div className="source-item" key={id}><div className="source-icon"><ShieldCheck size={17}/></div><div className="source-info"><strong>{name}</strong><span>{countryName} · {kind}</span>{s?.last_error && <small className="source-error">{s.last_error}</small>}</div><div className={`source-status ${s?.last_error ? 'failed' : s?.last_success_at ? 'ok' : 'pending'}`} title={s?.last_error || 'No check recorded'}>{s?.last_error ? 'Issue' : s?.last_success_at ? 'Active' : 'Pending'}</div></div>; })}</div>
        <p className="source-note"><ShieldCheck size={14}/> Content is collected from government domains. Always verify legal details against the linked original publication.</p>
      </section>
    </main>
    <footer><a className="footer-brand" href="#top">borderbrief</a><span>Independent monitoring of official immigration information.</span><span>© {new Date().getFullYear()} BorderBrief</span></footer>

    {active && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setActive(null); }}><section className="article-modal" role="dialog" aria-modal="true" aria-label={copy.detail}>
      <div className="modal-header"><button className="back-button" onClick={() => setActive(null)}><ArrowLeft size={17}/>{copy.close}</button><button className="icon-button" onClick={() => setActive(null)}><X size={18}/></button></div>
      <div className="modal-content"><div className="card-top"><span className={`country-chip ${active.country.toLowerCase()}`}><span className="country-dot"/>{active.country}</span><span className="date-label">{fmtDate(active.published_at, lang)}</span></div><div className="source-name">{active.source_name}</div><h2>{lang === 'vi' && active.title_vi ? active.title_vi : active.title}</h2><div className="tag-list modal-tags"><span className="type-tag">{active.category}</span><span className="legal-tag">{active.legal_status}</span></div>
        <div className="article-tools"><button className={`language-tab ${lang === 'en' ? 'selected' : ''}`} onClick={() => setLang('en')}>English</button><button className={`language-tab ${lang === 'vi' ? 'selected' : ''}`} onClick={() => { setLang('vi'); if (!active.title_vi) void translate(active); }}>Tiếng Việt</button>{lang === 'vi' && !active.title_vi && <button className="translate-button" onClick={() => void translate(active)} disabled={translating}>{translating ? <LoaderCircle className="spin" size={15}/> : <Languages size={15}/>} {copy.translate}</button>}</div>
        {lang === 'vi' && active.title_vi ? <><h4>{copy.translated}</h4><p className="article-body">{active.summary_vi || active.summary || 'Nguồn không cung cấp phần tóm tắt.'}</p>{active.content_vi && <p className="article-body">{active.content_vi}</p>}</> : <><h4>{copy.original}</h4><p className="article-body">{active.summary || 'The source feed does not provide a full article body.'}</p>{active.content && <p className="article-body">{active.content}</p>}</>}
        {!active.content && <div className="notice translation-notice">{lang === 'vi' ? 'Không thể trích xuất toàn văn đáng tin cậy từ trang này. Nội dung xem trước được lấy từ feed; hãy mở văn bản gốc để kiểm tra đầy đủ.' : 'A reliable full-text extraction was not available for this page. The preview comes from the official feed; open the original publication for the complete text.'}</div>}
        <div className="notice translation-notice">{copy.disclaimer}</div><div className="article-meta"><span><Clock3 size={14}/> Published: {fmtDate(active.published_at, 'en')}</span><span><ArrowDownUp size={14}/> Status: {active.legal_status}</span></div><a className="original-link" href={active.url} target="_blank" rel="noreferrer"><ExternalLink size={16}/>{copy.openSource}</a>
      </div>
    </section></div>}
  </div>;
}
