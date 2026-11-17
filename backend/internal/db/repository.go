// Package db
package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Masterminds/squirrel"
	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

type GetItemsFilter struct {
	Status      []string
	Priority    []string
	Type        []string
	Title       *string
	Description *string
	Tags        []string
	Order       []OrderBy
	ParentID    *string
	Recursive   bool
	DueFrom     *string
	DueTo       *string
}

type ItemWithParent struct {
	Item
	ParentGuid sql.NullString
}

type BulkUpdateItemsParams struct {
	Guids       []string
	Title       *string
	Description *string
	Status      *string
	Priority    *string
	Tags        *string
	ParentGuid  *string
	DueDate     *string
}

var (
	ErrParentNotGroup = apperr.New("parent_not_group", "parent is not of type Group")
	ErrMoveIntoItself = apperr.New("move_into_itself", "cannot move a group into itself")
)

type OrderBy struct {
	Field string
	Desc  bool
}

type SQLStore struct {
	db *sql.DB
	*Queries
}

func NewRepository(dbConn *sql.DB) *SQLStore {
	return &SQLStore{
		db:      dbConn,
		Queries: New(dbConn),
	}
}

const (
	statusRankExpr   = "CASE i.status WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'DONE' THEN 2 WHEN 'CANCELED' THEN 3 WHEN 'ARCHIVED' THEN 4 ELSE 5 END"
	priorityRankExpr = "CASE i.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 WHEN 'LOW' THEN 3 ELSE 4 END"
	orderTiebreaker  = "i.id DESC"
)

const completedAtExpr = `CASE
	WHEN ? = 'ARCHIVED' THEN completed_at
	WHEN ? IN ('DONE', 'CANCELED') THEN CASE WHEN status IN ('DONE', 'CANCELED') THEN completed_at ELSE CURRENT_TIMESTAMP END
	WHEN ? IS NOT NULL THEN NULL
END`

const subtreeQuery = `i.id IN (WITH RECURSIVE tree(id, user_id) AS (
	SELECT c.id, c.user_id FROM items c JOIN items p ON c.parent_id = p.id AND c.user_id = p.user_id WHERE p.guid = ? AND p.user_id = ?
	UNION
	SELECT c.id, c.user_id FROM items c JOIN tree t ON c.parent_id = t.id AND c.user_id = t.user_id
) SELECT id FROM tree)`

var defaultOrder = []string{statusRankExpr + " ASC", "i.created_at DESC"}

var itemColumns = []string{
	"id", "guid", "title", "description", "type", "parent_id", "status", "priority",
	"tags", "created_at", "updated_at", "completed_at", "deleted_at", "due_date",
}

func itemFields(i *ItemWithParent) []any {
	return []any{
		&i.ID, &i.Guid, &i.Title, &i.Description, &i.Type, &i.ParentID, &i.Status, &i.Priority,
		&i.Tags, &i.CreatedAt, &i.UpdatedAt, &i.CompletedAt, &i.DeletedAt, &i.DueDate, &i.ParentGuid,
	}
}

func prefixed(alias string, columns []string) []string {
	out := make([]string, len(columns))
	for n, c := range columns {
		out[n] = alias + "." + c
	}
	return out
}

var bulkUpdateReturning = "RETURNING " + strings.Join(itemColumns, ", ") +
	", (SELECT p.guid FROM items p WHERE p.id = items.parent_id AND p.user_id = items.user_id) AS parent_guid"

var orderColumns = map[string]string{
	"title":    "i.title COLLATE NOCASE",
	"created":  "i.created_at",
	"updated":  "i.updated_at",
	"priority": priorityRankExpr,
	"status":   statusRankExpr,
	"due":      "COALESCE(i.due_date, '9999-12-31')",
}

func (s *SQLStore) GetItemsDynamic(ctx context.Context, filter GetItemsFilter) ([]ItemWithParent, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return nil, err
	}

	query := squirrel.Select(append(prefixed("i", itemColumns), "p.guid AS parent_guid")...).
		From("items i").
		LeftJoin("items p ON p.id = i.parent_id AND p.user_id = i.user_id").
		Where(squirrel.Eq{"i.deleted_at": nil, "i.user_id": userID}).
		PlaceholderFormat(squirrel.Question)

	if len(filter.Status) > 0 {
		query = query.Where(squirrel.Eq{"i.status": filter.Status})
	}
	if len(filter.Priority) > 0 {
		query = query.Where(squirrel.Eq{"i.priority": filter.Priority})
	}
	if len(filter.Type) > 0 {
		query = query.Where(squirrel.Eq{"i.type": filter.Type})
	}

	if filter.Title != nil {
		query = query.Where(squirrel.Expr(`i.title LIKE ? ESCAPE '\'`, containsPattern(*filter.Title)))
	}
	if filter.Description != nil {
		query = query.Where(squirrel.Expr(`i.description LIKE ? ESCAPE '\'`, containsPattern(*filter.Description)))
	}
	if filter.DueFrom != nil {
		query = query.Where(squirrel.GtOrEq{"i.due_date": *filter.DueFrom})
	}
	if filter.DueTo != nil {
		query = query.Where(squirrel.LtOrEq{"i.due_date": *filter.DueTo})
	}

	switch {
	case filter.Recursive && filter.ParentID != nil:
		query = query.Where(squirrel.Expr(subtreeQuery, *filter.ParentID, userID))
	case filter.Recursive:
	case filter.ParentID == nil:
		query = query.Where(squirrel.Eq{"i.parent_id": nil})
	default:
		sub := squirrel.Select("id").From("items").Where(squirrel.Eq{"guid": *filter.ParentID, "user_id": userID})
		query = query.Where(squirrel.Expr("i.parent_id = (?)", sub))
	}

	for _, tag := range filter.Tags {
		query = query.Where(squirrel.Expr("instr(',' || i.tags || ',', ?) > 0", ","+tag+","))
	}

	if len(filter.Order) == 0 {
		query = query.OrderBy(defaultOrder...)
	} else {
		for _, order := range filter.Order {
			if expr, ok := orderColumns[order.Field]; ok {
				if order.Desc {
					query = query.OrderBy(expr + " DESC")
				} else {
					query = query.OrderBy(expr + " ASC")
				}
			}
		}
	}

	query = query.OrderBy(orderTiebreaker)

	sql, args, err := query.ToSql()
	if err != nil {
		return nil, err
	}

	rows, err := s.db.QueryContext(ctx, sql, args...)
	if err != nil {
		return nil, err
	}

	return scanItemsWithParent(rows)
}

func (s *SQLStore) BulkUpdateItems(ctx context.Context, arg BulkUpdateItemsParams) ([]ItemWithParent, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return nil, err
	}

	query := squirrel.Update("items").
		Where(squirrel.Expr("guid IN (SELECT value FROM json_each(?))", guidsJSON(arg.Guids))).
		Where(squirrel.Eq{"user_id": userID, "deleted_at": nil}).
		Suffix(bulkUpdateReturning).
		PlaceholderFormat(squirrel.Question)

	if arg.Title != nil {
		query = query.Set("title", *arg.Title)
	}
	if arg.Description != nil {
		query = query.Set("description", *arg.Description)
	}
	if arg.Status != nil {
		query = query.Set("status", *arg.Status)
		query = query.Set("completed_at", squirrel.Expr(completedAtExpr, *arg.Status, *arg.Status, *arg.Status))
	}
	if arg.Priority != nil {
		query = query.Set("priority", *arg.Priority)
	}
	if arg.Tags != nil {
		query = query.Set("tags", *arg.Tags)
	}
	if arg.DueDate != nil {
		query = query.Set("due_date", squirrel.Expr("NULLIF(?, '')", *arg.DueDate))
	}

	query = query.Set("updated_at", squirrel.Expr("CURRENT_TIMESTAMP"))

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if arg.ParentGuid != nil {
		parentID, err := resolveParent(ctx, tx, userID, arg.Guids, *arg.ParentGuid)
		if err != nil {
			return nil, err
		}
		query = query.Set("parent_id", parentID)
	}

	sql, args, err := query.ToSql()
	if err != nil {
		return nil, err
	}

	before, err := loadStates(ctx, tx, userID, arg.Guids)
	if err != nil {
		return nil, err
	}

	rows, err := tx.QueryContext(ctx, sql, args...)
	if err != nil {
		return nil, err
	}

	items, err := scanItemsWithParent(rows)
	if err != nil {
		return nil, err
	}

	after := make([]itemState, 0, len(items))
	for _, i := range items {
		after = append(after, stateOf(i))
	}

	if err := insertHistory(ctx, tx, userID, diffAll(before, after)); err != nil {
		return nil, err
	}

	return items, tx.Commit()
}

const deleteItemsQuery = `WITH RECURSIVE tree(id, user_id) AS (
	SELECT id, user_id FROM items WHERE guid IN (%s) AND user_id = ? AND deleted_at IS NULL
	UNION
	SELECT i.id, i.user_id FROM items i JOIN tree t ON i.parent_id = t.id AND i.user_id = t.user_id WHERE i.deleted_at IS NULL
)
UPDATE items SET deleted_at = strftime('%%Y-%%m-%%d %%H:%%M:%%f', 'now') WHERE id IN (SELECT id FROM tree) RETURNING id`

var restoreItemsQuery = `WITH RECURSIVE tree(id, user_id) AS (
	SELECT id, user_id FROM items WHERE guid IN (%s) AND user_id = ? AND deleted_at IS NOT NULL
	UNION
	SELECT i.id, i.user_id FROM items i JOIN tree t ON i.parent_id = t.id AND i.user_id = t.user_id
	WHERE i.deleted_at = (SELECT deleted_at FROM items WHERE id = t.id)
)
UPDATE items SET deleted_at = NULL WHERE id IN (SELECT id FROM tree) ` + bulkUpdateReturning

const inTreeQuery = `WITH RECURSIVE tree(id, user_id) AS (
	SELECT id, user_id FROM items WHERE guid IN (%s) AND user_id = ?
	UNION
	SELECT i.id, i.user_id FROM items i JOIN tree t ON i.parent_id = t.id AND i.user_id = t.user_id
)
SELECT EXISTS(SELECT 1 FROM tree WHERE id = (SELECT id FROM items WHERE guid = ? AND user_id = ?))`

func resolveParent(ctx context.Context, q execer, userID int64, guids []string, parentGuid string) (int64, error) {
	var parentID int64
	var parentType string
	err := q.QueryRowContext(ctx, `SELECT id, type FROM items WHERE guid = ? AND user_id = ? AND deleted_at IS NULL`, parentGuid, userID).
		Scan(&parentID, &parentType)
	if err != nil {
		return 0, err
	}
	if parentType != "GROUP" {
		return 0, ErrParentNotGroup
	}

	placeholders, args := guidPlaceholders(guids)
	args = append(args, userID, parentGuid, userID)

	var inside bool
	if err := q.QueryRowContext(ctx, fmt.Sprintf(inTreeQuery, placeholders), args...).Scan(&inside); err != nil {
		return 0, err
	}
	if inside {
		return 0, ErrMoveIntoItself
	}

	return parentID, nil
}

func (s *SQLStore) IsInTree(ctx context.Context, rootGuids []string, guid string) (bool, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return false, err
	}

	placeholders, args := guidPlaceholders(rootGuids)
	args = append(args, userID, guid, userID)

	var found bool
	err = s.db.QueryRowContext(ctx, fmt.Sprintf(inTreeQuery, placeholders), args...).Scan(&found)

	return found, err
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`)

func containsPattern(text string) string {
	return "%" + likeEscaper.Replace(text) + "%"
}

func guidPlaceholders(guids []string) (string, []any) {
	return "SELECT value FROM json_each(?)", []any{guidsJSON(guids)}
}

func guidsJSON(guids []string) string {
	raw, _ := json.Marshal(guids)
	return string(raw)
}

func (s *SQLStore) DeleteItems(ctx context.Context, guids []string) error {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return err
	}

	placeholders, args := guidPlaceholders(guids)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	rows, err := tx.QueryContext(ctx, fmt.Sprintf(deleteItemsQuery, placeholders), append(args, userID)...)
	if err != nil {
		return err
	}

	ids, err := scanIDs(rows)
	if err != nil {
		return err
	}

	if err := insertHistory(ctx, tx, userID, marker("deleted", ids)); err != nil {
		return err
	}

	return tx.Commit()
}

func (s *SQLStore) RestoreItems(ctx context.Context, guids []string) ([]ItemWithParent, error) {
	userID, err := userctx.ID(ctx)
	if err != nil {
		return nil, err
	}

	placeholders, args := guidPlaceholders(guids)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	rows, err := tx.QueryContext(ctx, fmt.Sprintf(restoreItemsQuery, placeholders), append(args, userID)...)
	if err != nil {
		return nil, err
	}

	items, err := scanItemsWithParent(rows)
	if err != nil {
		return nil, err
	}

	ids := make([]int64, 0, len(items))
	for _, i := range items {
		ids = append(ids, i.ID)
	}

	if err := insertHistory(ctx, tx, userID, marker("restored", ids)); err != nil {
		return nil, err
	}

	return items, tx.Commit()
}

func scanIDs(rows *sql.Rows) ([]int64, error) {
	defer func() { _ = rows.Close() }()

	var ids []int64

	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}

	return ids, rows.Err()
}

func scanItemsWithParent(rows *sql.Rows) ([]ItemWithParent, error) {
	defer func() { _ = rows.Close() }()

	var items []ItemWithParent

	for rows.Next() {
		var i ItemWithParent
		if err := rows.Scan(itemFields(&i)...); err != nil {
			return nil, err
		}
		items = append(items, i)
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}
