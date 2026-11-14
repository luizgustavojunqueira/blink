ALTER TABLE item_history ADD COLUMN agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;
ALTER TABLE item_history ADD COLUMN agent_name TEXT;
CREATE INDEX IF NOT EXISTS idx_item_history_agent ON item_history(agent_id);
