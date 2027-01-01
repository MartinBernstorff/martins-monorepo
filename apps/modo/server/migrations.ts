const BOARDS = `
CREATE TABLE board (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url_pattern TEXT NOT NULL,
  default_column_id TEXT NOT NULL REFERENCES "column" (id) DEFERRABLE INITIALLY DEFERRED,
  archive_column_id TEXT NOT NULL REFERENCES "column" (id) DEFERRABLE INITIALLY DEFERRED,
  deleted_at TEXT,
  CHECK (default_column_id <> archive_column_id)
) STRICT;

CREATE TABLE "column" (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) DEFERRABLE INITIALLY DEFERRED,
  title TEXT NOT NULL,
  rank TEXT NOT NULL,
  collapsed INTEGER NOT NULL CHECK (collapsed IN (0, 1)),
  UNIQUE (board_id, rank)
) STRICT;

CREATE TABLE task (
  id TEXT PRIMARY KEY,
  column_id TEXT NOT NULL REFERENCES "column" (id),
  rank TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL,
  link TEXT,
  snoozed_until TEXT,
  focused INTEGER NOT NULL CHECK (focused IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (column_id, rank)
) STRICT;

CREATE UNIQUE INDEX one_focused_task ON task (focused) WHERE focused = 1;
`;

const TAGS = `
ALTER TABLE board ADD COLUMN tag_groups TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tag_groups));
ALTER TABLE task ADD COLUMN tag_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tag_ids));
`;

export const MIGRATIONS: readonly string[] = [BOARDS, TAGS];
