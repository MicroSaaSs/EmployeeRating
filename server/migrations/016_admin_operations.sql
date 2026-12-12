ALTER TABLE oauth_attempts ADD COLUMN admin boolean NOT NULL DEFAULT false;
ALTER TABLE sessions ADD COLUMN admin boolean NOT NULL DEFAULT false;

ALTER TABLE colleague_drafts ADD COLUMN imported_company text CHECK (length(imported_company) <= 120);
ALTER TABLE colleague_drafts ADD COLUMN imported_title text CHECK (length(imported_title) <= 120);

CREATE TABLE connection_import_batches (
    id uuid PRIMARY KEY,
    operator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    input_digest text NOT NULL,
    submitted integer NOT NULL CHECK (submitted BETWEEN 1 AND 100),
    imported integer NOT NULL CHECK (imported BETWEEN 0 AND submitted),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX connection_import_operator_idx ON connection_import_batches (operator_id, created_at DESC);

CREATE TABLE operations_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('error', 'admin_action')),
    actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
    route text NOT NULL CHECK (length(route) <= 160),
    method text NOT NULL CHECK (length(method) <= 10),
    status smallint NOT NULL,
    duration_ms integer NOT NULL CHECK (duration_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX operations_events_recent_idx ON operations_events (kind, created_at DESC, id DESC);
