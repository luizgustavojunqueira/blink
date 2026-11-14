CREATE INDEX IF NOT EXISTS idx_items_user_parent ON items(user_id, parent_id, deleted_at);
DROP INDEX IF EXISTS idx_items_user;
DROP INDEX IF EXISTS idx_items_guid;
DROP INDEX IF EXISTS idx_items_deleted;
CREATE INDEX IF NOT EXISTS idx_item_history_actor ON item_history(actor_id);
