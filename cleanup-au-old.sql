DELETE FROM translations
WHERE article_id IN (
    SELECT id
    FROM articles
    WHERE source_id = 'legislation-au'
      AND title LIKE '%Immigration Act 1901%'
);

DELETE FROM articles
WHERE source_id = 'legislation-au'
  AND title LIKE '%Immigration Act 1901%';