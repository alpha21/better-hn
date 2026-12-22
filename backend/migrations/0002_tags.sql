-- Comma-separated. Summaries from before this are NULL and get written again.
ALTER TABLE summaries ADD COLUMN tags TEXT;
