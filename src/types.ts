export type Article = {
  id: string; source_id: string; source_name: string; country: 'Canada' | 'Australia';
  category: string; legal_status: string; title: string; summary: string; content: string;
  url: string; published_at: string | null; effective_date: string | null;
  title_vi?: string; summary_vi?: string; content_vi?: string;
};
export type SourceStatus = { source_id: string; source_name: string; country: string; last_checked_at: string | null; last_success_at: string | null; last_error: string | null; items_found: number };
