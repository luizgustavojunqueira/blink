DROP INDEX IF EXISTS idx_item_history_agent;
ALTER TABLE item_history DROP COLUMN agent_name;
ALTER TABLE item_history DROP COLUMN agent_id;
