-- Clients set up their own login from an invite link (ADR 0010): an email and a code they choose.
-- Access Codes issued earlier (access_grants) keep working until their Client finishes setup.
ALTER TABLE clients ADD COLUMN owner INTEGER NOT NULL DEFAULT 0; -- 1 for Stone, who reads every Private Post

CREATE TABLE client_logins (
  client_id TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,         -- named by sessions; replaced by each setup, which signs every device out
  email TEXT NOT NULL UNIQUE,      -- trimmed and lower-cased
  code_hash TEXT NOT NULL,         -- salted PBKDF2, see LoginCode
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE client_invites (
  token_hash TEXT PRIMARY KEY,     -- SHA-256 of the link's token
  client_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('invite', 'reset')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX client_invites_client ON client_invites (client_id);
