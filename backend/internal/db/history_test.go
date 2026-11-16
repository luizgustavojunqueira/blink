package db_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

func str(s string) *string { return &s }

func historyFields(ctx context.Context, t *testing.T, store *db.SQLStore, guid string) []db.ListItemHistoryRow {
	t.Helper()

	rows, err := store.ListItemHistory(ctx, guid, nil)
	if err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}
	return rows
}

func TestItemHistory_Create(t *testing.T) {
	store := newTestStore(t)

	if _, err := store.CreateItem(userCtx(), db.CreateItemParams{
		Guid: "new", Title: "fresh", Type: "TASK", Status: "TODO", Priority: "NORMAL",
	}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	rows := historyFields(userCtx(), t, store, "new")
	if len(rows) != 1 || rows[0].Field != "created" || rows[0].NewValue.String != "fresh" || rows[0].Actor.String != "tester" {
		t.Errorf("Unexpected history: %+v", rows)
	}
}

func TestItemHistory_UpdateItem(t *testing.T) {
	t.Run("Records one row per changed field with the actor", func(t *testing.T) {
		store := newTestStore(t)

		if _, err := store.UpdateItem(userCtx(), db.UpdateItemParams{
			Guid:   "b",
			Title:  sql.NullString{String: "bravo 2", Valid: true},
			Status: sql.NullString{String: "DONE", Valid: true},
		}); err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		got := map[string]db.ListItemHistoryRow{}
		for _, r := range historyFields(userCtx(), t, store, "b") {
			got[r.Field] = r
		}

		if len(got) != 2 {
			t.Fatalf("Expected 2 rows but got %+v", got)
		}
		if got["title"].OldValue.String != "bravo" || got["title"].NewValue.String != "bravo 2" {
			t.Errorf("Unexpected title row: %+v", got["title"])
		}
		if got["status"].OldValue.String != "TODO" || got["status"].NewValue.String != "DONE" || got["status"].Actor.String != "tester" {
			t.Errorf("Unexpected status row: %+v", got["status"])
		}
	})

	t.Run("A no-op update records nothing", func(t *testing.T) {
		store := newTestStore(t)

		if _, err := store.UpdateItem(userCtx(), db.UpdateItemParams{
			Guid:  "b",
			Title: sql.NullString{String: "bravo", Valid: true},
		}); err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		if rows := historyFields(userCtx(), t, store, "b"); len(rows) != 0 {
			t.Errorf("Expected no rows but got %+v", rows)
		}
	})

	t.Run("A failed update records nothing", func(t *testing.T) {
		store := newTestStore(t)
		other := userctx.With(context.Background(), 2)

		if _, err := store.UpdateItem(other, db.UpdateItemParams{
			Guid:  "b",
			Title: sql.NullString{String: "stolen", Valid: true},
		}); err == nil {
			t.Fatal("Expected an error")
		}

		if rows := historyFields(userCtx(), t, store, "b"); len(rows) != 0 {
			t.Errorf("Expected no rows but got %+v", rows)
		}
	})
}

func TestItemHistory_BulkUpdateItems(t *testing.T) {
	store := newTestStore(t)

	if _, err := store.BulkUpdateItems(userCtx(), db.BulkUpdateItemsParams{
		Guids:    []string{"a", "b"},
		Status:   str("DONE"),
		Priority: str("LOW"),
	}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	a := historyFields(userCtx(), t, store, "a")
	if len(a) != 1 || a[0].Field != "priority" || a[0].OldValue.String != "HIGH" || a[0].NewValue.String != "LOW" {
		t.Errorf("Unexpected history for a (status and priority were already partly equal): %+v", a)
	}

	b := historyFields(userCtx(), t, store, "b")
	if len(b) != 1 || b[0].Field != "status" {
		t.Errorf("Unexpected history for b: %+v", b)
	}
}

func TestItemHistory_DeleteAndRestore(t *testing.T) {
	store := newTestStore(t)
	seedGroups(t, store)

	if err := store.DeleteItems(userCtx(), []string{"group"}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	for _, guid := range []string{"group", "child-a", "child-b"} {
		rows := historyFields(userCtx(), t, store, guid)
		if rows[0].Field != "deleted" {
			t.Errorf("Expected %s to end with a deleted row but got %+v", guid, rows)
		}
	}

	if _, err := store.RestoreItems(userCtx(), []string{"group"}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	for _, guid := range []string{"group", "child-a", "child-b"} {
		rows := historyFields(userCtx(), t, store, guid)
		if rows[0].Field != "restored" || rows[1].Field != "deleted" {
			t.Errorf("Expected %s to end with restored after deleted but got %+v", guid, rows)
		}
	}
}

func TestItemHistory_Isolation(t *testing.T) {
	store := newTestStore(t)

	if _, err := store.UpdateItem(userCtx(), db.UpdateItemParams{
		Guid:  "b",
		Title: sql.NullString{String: "bravo 2", Valid: true},
	}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	other := userctx.With(context.Background(), 2)
	if rows := historyFields(other, t, store, "b"); len(rows) != 0 {
		t.Errorf("Expected another user to see nothing but got %+v", rows)
	}
}

func TestItemHistory_DeleteUserData(t *testing.T) {
	store, conn := newTestStoreConn(t)

	if _, err := store.UpdateItem(userCtx(), db.UpdateItemParams{
		Guid:  "b",
		Title: sql.NullString{String: "bravo 2", Valid: true},
	}); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}
	if _, err := conn.Exec(`INSERT INTO items (guid, title, type, status, priority, user_id) VALUES ('kept', 'kept', 'TASK', 'TODO', 'NORMAL', 2)`); err != nil {
		t.Fatalf("failed to add the other user's item: %v", err)
	}
	if _, err := conn.Exec(`INSERT INTO item_history (item_id, actor_id, field, new_value) VALUES ((SELECT id FROM items WHERE guid = 'kept'), 1, 'title', 'edited by the leaving user')`); err != nil {
		t.Fatalf("failed to add history on the other user's item: %v", err)
	}

	if err := store.DeleteUserData(context.Background(), 1); err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	var items, ownHistory int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM items WHERE user_id = 1`).Scan(&items); err != nil {
		t.Fatal(err)
	}
	if err := conn.QueryRow(`SELECT COUNT(*) FROM item_history h JOIN items i ON i.id = h.item_id WHERE i.guid = 'b'`).Scan(&ownHistory); err != nil {
		t.Fatal(err)
	}
	if items != 0 || ownHistory != 0 {
		t.Errorf("expected the user's items and their history gone, got %d items and %d history rows", items, ownHistory)
	}

	var actor sql.NullInt64
	if err := conn.QueryRow(`SELECT actor_id FROM item_history WHERE new_value = 'edited by the leaving user'`).Scan(&actor); err != nil {
		t.Fatalf("expected history on another user's item to survive: %v", err)
	}
	if actor.Valid {
		t.Errorf("expected the actor to be cleared, got %v", actor.Int64)
	}
}

func TestItemHistory_RecordsTheAgentAndPages(t *testing.T) {
	store, conn := newTestStoreConn(t)
	if _, err := conn.Exec(`INSERT INTO agents (id, guid, name, token_hash, user_id) VALUES (9, 'ag', 'claude', 'h', 1)`); err != nil {
		t.Fatal(err)
	}

	agentCtx := userctx.WithAgent(context.Background(), userctx.Agent{UserID: 1, ID: 9, Name: "claude"})
	if _, err := store.CreateItem(agentCtx, db.CreateItemParams{Guid: "by-agent", Title: "x", Type: "TASK", Status: "TODO", Priority: "NORMAL"}); err != nil {
		t.Fatal(err)
	}
	for _, title := range []string{"one", "two", "three"} {
		if _, err := store.UpdateItem(userctx.With(context.Background(), 1), db.UpdateItemParams{Guid: "by-agent", Title: sql.NullString{String: title, Valid: true}}); err != nil {
			t.Fatal(err)
		}
	}

	ctx := userctx.With(context.Background(), 1)
	rows, err := store.ListItemHistory(ctx, "by-agent", nil)
	if err != nil || len(rows) != 4 {
		t.Fatalf("expected 4 entries, got %d (%v)", len(rows), err)
	}
	created := rows[len(rows)-1]
	if created.Field != "created" || created.AgentName.String != "claude" {
		t.Errorf("expected the creation to name the agent, got %+v", created)
	}
	if rows[0].AgentName.Valid {
		t.Errorf("expected the user's own edit to have no agent, got %+v", rows[0])
	}

	older, err := store.ListItemHistory(ctx, "by-agent", &rows[1].ID)
	if err != nil || len(older) != 2 || older[0].ID >= rows[1].ID {
		t.Errorf("expected the 2 entries before %d, got %+v (%v)", rows[1].ID, older, err)
	}
}
