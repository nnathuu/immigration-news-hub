export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ADMIN_REFRESH_TOKEN?: string;
}
export interface ArticleRow {
  id: string; source_id: string; source_name: string; country: string; category: string;
  legal_status: string; title: string; summary: string; content: string; url: string;
  published_at: string | null; effective_date: string | null; language: string;
  first_seen_at: string; updated_at: string;
  title_vi?: string; summary_vi?: string; content_vi?: string;
}
