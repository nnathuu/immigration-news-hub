-- Earlier builds could cache Gazette section introductions, issue indexes, or 404 pages as article bodies.
UPDATE articles SET content = '' WHERE source_id IN ('canada-gazette-p1', 'canada-gazette-p2');
DELETE FROM translations WHERE article_id IN (SELECT id FROM articles WHERE source_id IN ('canada-gazette-p1', 'canada-gazette-p2'));
