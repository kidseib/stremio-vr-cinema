CREATE TABLE imports (
  digest TEXT PRIMARY KEY,
  account TEXT NOT NULL CHECK (account IN ('alex', 'sam')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX imports_expiry ON imports (expires_at);

CREATE TABLE issue_rate (
  bucket TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL
);
CREATE INDEX issue_rate_window ON issue_rate (window);
