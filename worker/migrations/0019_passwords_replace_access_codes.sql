-- Clients choose a password (ADR 0010), and the Access Codes Stone used to issue are gone: none was ever sent.
-- A separate file because preview has already applied 0018.
ALTER TABLE client_logins RENAME COLUMN code_hash TO password_hash;
DROP TABLE access_grants;
