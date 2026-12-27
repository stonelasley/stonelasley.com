-- Search indexed image alt text and Sources lists as body text, and quoted them as excerpts (#135). Clearing the
-- stored hash of each indexed Post that has either makes the next ingest ask for it again, so its keyword text is
-- rebuilt without them, as 0013 did for HTML comments. The keyword row serves until then.
UPDATE posts SET content_hash = ''
WHERE id IN (SELECT post_id FROM posts_fts) AND (body LIKE '%![%' OR body LIKE '%## Sources%');
