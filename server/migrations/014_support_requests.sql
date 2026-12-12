CREATE TABLE support_requests (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message text NOT NULL CHECK (length(message) BETWEEN 1 AND 3000),
    created_at timestamptz NOT NULL DEFAULT now(),
    reply text CHECK (length(reply) BETWEEN 1 AND 3000),
    replied_at timestamptz,
    replied_by uuid REFERENCES users(id) ON DELETE SET NULL,
    CHECK ((reply IS NULL) = (replied_at IS NULL))
);

CREATE INDEX support_requests_account_idx ON support_requests (account_id, created_at DESC, id DESC);
CREATE INDEX support_requests_inbox_idx ON support_requests ((reply IS NOT NULL), created_at DESC, id DESC);
