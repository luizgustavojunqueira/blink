package db

import (
	"context"
	"database/sql"
	"slices"
	"strings"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

func nullUser(ctx context.Context) (sql.NullInt64, error) {
	id, err := userctx.ID(ctx)
	if err != nil {
		return sql.NullInt64{}, err
	}
	return sql.NullInt64{Int64: id, Valid: true}, nil
}

func (s *SQLStore) GetItem(ctx context.Context, id int64) (Item, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return Item{}, err
	}
	return s.Queries.GetItem(ctx, GetItemParams{ID: id, UserID: user})
}

func (s *SQLStore) GetItemByGuid(ctx context.Context, guid string) (Item, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return Item{}, err
	}
	return s.Queries.GetItemByGuid(ctx, GetItemByGuidParams{Guid: guid, UserID: user})
}

func (s *SQLStore) CreateItem(ctx context.Context, arg CreateItemParams) (Item, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return Item{}, err
	}
	arg.UserID = sql.NullInt64{Int64: userID, Valid: true}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Item{}, err
	}
	defer func() { _ = tx.Rollback() }()

	item, err := s.WithTx(tx).CreateItem(ctx, arg)
	if err != nil {
		return Item{}, err
	}

	if item.Status == "DONE" || item.Status == "CANCELED" {
		if err := tx.QueryRowContext(ctx, `UPDATE items SET completed_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING completed_at`, item.ID).Scan(&item.CompletedAt); err != nil {
			return Item{}, err
		}
	}

	created := historyEntry{itemID: item.ID, field: "created", newValue: sql.NullString{String: item.Title, Valid: true}}
	if err := insertHistory(ctx, tx, userID, []historyEntry{created}); err != nil {
		return Item{}, err
	}

	return item, tx.Commit()
}

func (s *SQLStore) UpdateItem(ctx context.Context, arg UpdateItemParams) (ItemWithParent, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return ItemWithParent{}, err
	}
	arg.UserID = sql.NullInt64{Int64: userID, Valid: true}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ItemWithParent{}, err
	}
	defer func() { _ = tx.Rollback() }()

	before, err := loadStates(ctx, tx, userID, []string{arg.Guid})
	if err != nil {
		return ItemWithParent{}, err
	}

	item, err := s.WithTx(tx).UpdateItem(ctx, arg)
	if err != nil {
		return ItemWithParent{}, err
	}

	previous, ok := before[item.ID]
	after := itemState{
		ID:          item.ID,
		Title:       item.Title,
		Description: item.Description,
		Status:      item.Status,
		Priority:    item.Priority,
		Tags:        item.Tags,
		ParentGuid:  previous.ParentGuid,
		DueDate:     item.DueDate,
	}
	if arg.ParentID.Valid || !ok {
		states, err := loadStates(ctx, tx, userID, []string{arg.Guid})
		if err != nil {
			return ItemWithParent{}, err
		}
		after = states[item.ID]
	}

	if ok {
		if err := insertHistory(ctx, tx, userID, diffStates(previous, after)); err != nil {
			return ItemWithParent{}, err
		}
	}

	return ItemWithParent{Item: item, ParentGuid: after.ParentGuid}, tx.Commit()
}

func (s *SQLStore) ListItemHistory(ctx context.Context, guid string, before *int64) ([]ListItemHistoryRow, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return nil, err
	}
	params := ListItemHistoryParams{Guid: guid, UserID: user}
	if before != nil {
		params.Before = *before
	}
	return s.Queries.ListItemHistory(ctx, params)
}

func (s *SQLStore) GetTags(ctx context.Context) ([]string, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return nil, err
	}

	rows, err := s.ListItemTags(ctx, user)
	if err != nil {
		return nil, err
	}

	seen := make(map[string]struct{})
	tags := []string{}
	for _, row := range rows {
		for tag := range strings.SplitSeq(row.String, ",") {
			tag = strings.TrimSpace(tag)
			if _, dup := seen[tag]; tag == "" || dup {
				continue
			}
			seen[tag] = struct{}{}
			tags = append(tags, tag)
		}
	}
	slices.Sort(tags)

	return tags, nil
}

func (s *SQLStore) CreateAgent(ctx context.Context, arg CreateAgentParams) (Agent, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return Agent{}, err
	}
	arg.UserID = user
	agent, err := s.Queries.CreateAgent(ctx, arg)
	return agent, duplicate(err)
}

func (s *SQLStore) CreateUser(ctx context.Context, arg CreateUserParams) (User, error) {
	user, err := s.Queries.CreateUser(ctx, arg)
	return user, duplicate(err)
}

func (s *SQLStore) ListAgents(ctx context.Context) ([]Agent, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return nil, err
	}
	return s.Queries.ListAgents(ctx, user)
}

func (s *SQLStore) DeleteAgent(ctx context.Context, guid string) (int64, error) {
	user, err := nullUser(ctx)
	if err != nil {
		return 0, err
	}
	return s.Queries.DeleteAgent(ctx, DeleteAgentParams{Guid: guid, UserID: user})
}

func (s *SQLStore) ReplacePassword(ctx context.Context, userID int64, passwordHash string, session CreateSessionParams) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	q := s.WithTx(tx)
	if err := q.UpdateUserPassword(ctx, UpdateUserPasswordParams{PasswordHash: passwordHash, ID: userID}); err != nil {
		return err
	}
	if err := q.DeleteUserSessions(ctx, userID); err != nil {
		return err
	}
	if err := q.DeleteUserAgents(ctx, sql.NullInt64{Int64: userID, Valid: true}); err != nil {
		return err
	}
	if err := q.CreateSession(ctx, session); err != nil {
		return err
	}

	return tx.Commit()
}

func (s *SQLStore) DeleteUserData(ctx context.Context, userID int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	q := s.WithTx(tx)
	owner := sql.NullInt64{Int64: userID, Valid: true}

	if err := q.DeleteUserItems(ctx, owner); err != nil {
		return err
	}
	if err := q.DeleteUserAgents(ctx, owner); err != nil {
		return err
	}
	if err := q.DeleteUserSessions(ctx, userID); err != nil {
		return err
	}
	if err := q.DeleteUser(ctx, userID); err != nil {
		return err
	}

	return tx.Commit()
}

func (s *SQLStore) PurgeDeletedItems(ctx context.Context, before time.Time) error {
	for {
		n, err := s.PurgeDeletedLeaves(ctx, sql.NullTime{Time: before, Valid: true})
		if err != nil || n == 0 {
			return err
		}
	}
}
