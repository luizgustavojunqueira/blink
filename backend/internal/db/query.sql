-- name: GetItem :one
SELECT * FROM items WHERE id = sqlc.arg('id') AND user_id = sqlc.arg('user_id') AND deleted_at IS NULL;

-- name: GetItemByGuid :one
SELECT * FROM items WHERE guid = sqlc.arg('guid') AND user_id = sqlc.arg('user_id') AND deleted_at IS NULL;

-- name: CreateItem :one
INSERT INTO items (
    guid, title, description, type, parent_id, status, priority, tags, due_date, user_id
) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
)
RETURNING *;

-- name: UpdateItem :one
UPDATE items
SET
    title = COALESCE(sqlc.narg('title'), title),
    description = COALESCE(sqlc.narg('description'), description),
    status = COALESCE(sqlc.narg('status'), status),
    priority = COALESCE(sqlc.narg('priority'), priority),
    tags = COALESCE(sqlc.narg('tags'), tags),
    parent_id = COALESCE(sqlc.narg('parent_id'), parent_id),
    due_date = CASE WHEN sqlc.narg('due_date') IS NULL THEN due_date ELSE NULLIF(sqlc.narg('due_date'), '') END,
    updated_at = CURRENT_TIMESTAMP,
    completed_at = CASE
        WHEN sqlc.narg('status') IS NULL OR sqlc.narg('status') = 'ARCHIVED' THEN completed_at
        WHEN sqlc.narg('status') IN ('DONE', 'CANCELED') THEN
            CASE WHEN status IN ('DONE', 'CANCELED') THEN completed_at ELSE CURRENT_TIMESTAMP END
        ELSE NULL
    END
WHERE guid = sqlc.arg('guid') AND user_id = sqlc.arg('user_id') AND deleted_at IS NULL
RETURNING *;

-- name: ListItemTags :many
SELECT tags FROM items
WHERE user_id = sqlc.arg('user_id') AND deleted_at IS NULL AND tags IS NOT NULL AND tags != '';

-- name: CreateAgent :one
INSERT INTO agents (
    guid, name, token_hash, user_id
) VALUES (
    ?, ?, ?, ?
)
RETURNING *;

-- name: ListAgents :many
SELECT * FROM agents WHERE user_id = ? ORDER BY created_at ASC, id ASC;

-- name: DeleteAgent :execrows
DELETE FROM agents WHERE guid = sqlc.arg('guid') AND user_id = sqlc.arg('user_id');

-- name: GetAgentByTokenHash :one
SELECT id, user_id, name, last_used_at FROM agents WHERE token_hash = ? AND user_id IS NOT NULL;

-- name: TouchAgent :exec
UPDATE agents SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?;

-- name: CreateUser :one
INSERT INTO users (guid, username, password_hash) VALUES (?, ?, ?)
RETURNING *;

-- name: GetUserByUsername :one
SELECT * FROM users WHERE username = ?;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = ?;

-- name: CountUsers :one
SELECT COUNT(*) FROM users;

-- name: UpdateUserPassword :exec
UPDATE users SET password_hash = ? WHERE id = ?;

-- name: CreateSession :exec
INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?);

-- name: GetSessionUser :one
SELECT u.id, u.guid, u.username, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.token_hash = ?;

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = ?;

-- name: DeleteUserSessions :exec
DELETE FROM sessions WHERE user_id = ?;

-- name: DeleteExpiredSessions :exec
DELETE FROM sessions WHERE expires_at <= ?;

-- name: PurgeDeletedLeaves :execrows
DELETE FROM items
WHERE id IN (
  SELECT p.id FROM items p
  WHERE p.deleted_at IS NOT NULL AND p.deleted_at < sqlc.arg('before')
    AND NOT EXISTS (SELECT 1 FROM items c WHERE c.parent_id = p.id)
);

-- name: DeleteUserItems :exec
DELETE FROM items WHERE user_id = ?;

-- name: DeleteUserAgents :exec
DELETE FROM agents WHERE user_id = ?;

-- name: DeleteUser :exec
DELETE FROM users WHERE id = ?;

-- name: ListItemHistory :many
SELECT
    h.id,
    u.username AS actor,
    h.agent_name,
    h.field,
    h.old_value,
    h.new_value,
    h.at
FROM item_history h
JOIN items i ON i.id = h.item_id
LEFT JOIN users u ON u.id = h.actor_id
WHERE i.guid = sqlc.arg('guid') AND i.user_id = sqlc.arg('user_id')
    AND (sqlc.narg('before') IS NULL OR h.id < sqlc.narg('before'))
ORDER BY h.id DESC
LIMIT 200;

-- name: GetUserSettings :one
SELECT settings FROM users WHERE id = ?;

-- name: UpdateUserSettings :exec
UPDATE users SET settings = ? WHERE id = ?;
