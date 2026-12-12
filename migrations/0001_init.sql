CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  source_name TEXT NOT NULL,
  country TEXT NOT NULL CHECK(country IN ('Canada','Australia')),
  category TEXT NOT NULL DEFAULT 'News',
  legal_status TEXT NOT NULL DEFAULT 'Unclassified',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL UNIQUE,
  published_at TEXT,
  effective_date TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  first_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_country ON articles(country);
CREATE INDEX IF NOT EXISTS idx_articles_source ON articles(source_id);
CREATE TABLE IF NOT EXISTS translations (
  article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  title_vi TEXT NOT NULL,
  summary_vi TEXT NOT NULL,
  content_vi TEXT NOT NULL,
  translated_at TEXT NOT NULL,
  model TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS source_status (
  source_id TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  country TEXT NOT NULL,
  last_checked_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  items_found INTEGER NOT NULL DEFAULT 0
);
