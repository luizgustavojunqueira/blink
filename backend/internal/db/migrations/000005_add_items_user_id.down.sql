DROP INDEX IF EXISTS idx_items_user;

CREATE TABLE items_old (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guid         TEXT UNIQUE NOT NULL,
    title        TEXT NOT NULL,
    description  TEXT,
    type         TEXT NOT NULL CHECK(type IN ('TASK', 'GROUP')),
    parent_id    INTEGER REFERENCES items_old(id),
    status       TEXT NOT NULL CHECK(status IN ('TODO', 'IN_PROGRESS', 'DONE', 'CANCELED', 'ARCHIVED')),
    priority     TEXT NOT NULL CHECK(priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    tags         TEXT,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    deleted_at   DATETIME
);

INSERT INTO items_old (id, guid, title, description, type, parent_id, status, priority, tags, created_at, updated_at, completed_at, deleted_at)
SELECT id, guid, title, description, type, parent_id, status, priority, tags, created_at, updated_at, completed_at, deleted_at FROM items;

DROP TABLE items;

ALTER TABLE items_old RENAME TO items;

CREATE INDEX IF NOT EXISTS idx_items_guid ON items(guid);
CREATE INDEX IF NOT EXISTS idx_items_parent ON items(parent_id);
CREATE INDEX IF NOT EXISTS idx_items_deleted ON items(deleted_at);
