ALTER TABLE connection_import_batches
    ADD COLUMN enriched integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT connection_import_enriched_count CHECK (enriched >= 0 AND imported + enriched <= submitted);
