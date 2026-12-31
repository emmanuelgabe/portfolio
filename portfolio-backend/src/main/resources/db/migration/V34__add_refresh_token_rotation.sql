-- The default gives each existing token its own family, so open sessions stay valid.
-- It is kept so that the previous application version can still insert tokens after a rollback.
ALTER TABLE refresh_tokens
    ADD COLUMN family_id UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN rotated_at TIMESTAMP;

CREATE INDEX idx_refresh_tokens_family_id ON refresh_tokens(family_id);

COMMENT ON COLUMN refresh_tokens.family_id IS 'Identifier shared by all tokens issued from the same login';
COMMENT ON COLUMN refresh_tokens.rotated_at IS 'When the token was replaced by its successor, NULL if it never was';
