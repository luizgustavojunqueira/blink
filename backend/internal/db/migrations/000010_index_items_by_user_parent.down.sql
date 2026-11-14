DROP INDEX IF EXISTS idx_item_history_actor;
CREATE INDEX IF NOT EXISTS idx_items_deleted ON items(deleted_at);
CREATE INDEX IF NOT EXISTS idx_items_guid ON items(guid);
CREATE INDEX IF NOT EXISTS idx_items_user ON items(user_id);
DROP INDEX IF EXISTS idx_items_user_parent;
