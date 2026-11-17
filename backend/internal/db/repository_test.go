package db_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
	_ "modernc.org/sqlite"
)

func userCtx() context.Context {
	return userctx.With(context.Background(), 1)
}

func newTestStore(t *testing.T) *db.SQLStore {
	t.Helper()

	store, _ := newTestStoreConn(t)
	return store
}

func openMigrated(t testing.TB) *sql.DB {
	t.Helper()

	conn, err := db.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("failed to open database: %v", err)
	}
	t.Cleanup(func() {
		if err := conn.Close(); err != nil {
			t.Errorf("failed to close database: %v", err)
		}
	})

	if err := db.Migrate(conn); err != nil {
		t.Fatalf("failed to migrate: %v", err)
	}
	return conn
}

func newTestStoreConn(t *testing.T) (*db.SQLStore, *sql.DB) {
	t.Helper()

	conn := openMigrated(t)

	if _, err := conn.Exec(`INSERT INTO users (id, guid, username, password_hash) VALUES (1, 'u1', 'tester', 'x'), (2, 'u2', 'other', 'x')`); err != nil {
		t.Fatalf("failed to insert users: %v", err)
	}

	items := []struct {
		guid      string
		title     string
		status    string
		priority  string
		createdAt string
	}{
		{"a", "alpha", "DONE", "HIGH", "2026-01-01"},
		{"b", "bravo", "TODO", "LOW", "2026-01-02"},
		{"c", "charlie", "TODO", "URGENT", "2026-01-03"},
		{"d", "delta", "ARCHIVED", "NORMAL", "2026-01-04"},
	}

	for _, i := range items {
		_, err := conn.Exec(
			`INSERT INTO items (guid, title, type, status, priority, created_at, user_id) VALUES (?, ?, 'TASK', ?, ?, ?, 1)`,
			i.guid, i.title, i.status, i.priority, i.createdAt,
		)
		if err != nil {
			t.Fatalf("failed to insert %s: %v", i.guid, err)
		}
	}

	return db.NewRepository(conn), conn
}

func seedGroups(t *testing.T, store *db.SQLStore) {
	t.Helper()

	ctx := userCtx()

	group, err := store.CreateItem(ctx, db.CreateItemParams{
		Guid: "group", Title: "with children", Type: "GROUP", Status: "TODO", Priority: "NORMAL",
	})
	if err != nil {
		t.Fatalf("failed to insert the group: %v", err)
	}

	if _, err := store.CreateItem(ctx, db.CreateItemParams{
		Guid: "empty", Title: "without children", Type: "GROUP", Status: "TODO", Priority: "NORMAL",
	}); err != nil {
		t.Fatalf("failed to insert the empty group: %v", err)
	}

	for _, child := range []struct{ guid, title string }{
		{"child-a", "first child"},
		{"child-b", "second child"},
	} {
		if _, err := store.CreateItem(ctx, db.CreateItemParams{
			Guid:     child.guid,
			Title:    child.title,
			Type:     "TASK",
			Status:   "TODO",
			Priority: "NORMAL",
			ParentID: sql.NullInt64{Int64: group.ID, Valid: true},
		}); err != nil {
			t.Fatalf("failed to insert %s: %v", child.guid, err)
		}
	}
}

func guidsOf(items []db.ItemWithParent) []string {
	guids := make([]string, 0, len(items))
	for _, i := range items {
		guids = append(guids, i.Guid)
	}
	return guids
}

func TestGetItemsDynamic_Parent(t *testing.T) {
	byTitle := []db.OrderBy{{Field: "title"}}

	t.Run("No parent id lists the roots and leaves the children out", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{})
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		got := guidsOf(items)
		for _, child := range []string{"child-a", "child-b"} {
			if slices.Contains(got, child) {
				t.Errorf("Expected %v to leave %s out", got, child)
			}
		}
		for _, root := range []string{"a", "b", "c", "d", "group", "empty"} {
			if !slices.Contains(got, root) {
				t.Errorf("Expected %v to contain %s", got, root)
			}
		}
	})

	t.Run("A parent id lists only that group's children", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		parent := "group"
		items, err := store.GetItemsDynamic(
			userCtx(),
			db.GetItemsFilter{ParentID: &parent, Order: byTitle},
		)
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		expected := []string{"child-a", "child-b"}
		if got := guidsOf(items); !slices.Equal(got, expected) {
			t.Errorf("Expected %v but got %v", expected, got)
		}
	})

	t.Run("A group without children lists nothing", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		parent := "empty"
		items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{ParentID: &parent})
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		if len(items) != 0 {
			t.Errorf("Expected no items but got %v", guidsOf(items))
		}
	})

	t.Run("An unknown parent guid lists nothing instead of everything", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		parent := "does-not-exist"
		items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{ParentID: &parent})
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		if len(items) != 0 {
			t.Errorf("Expected no items but got %v", guidsOf(items))
		}
	})

	t.Run("Children carry the parent guid, roots carry none", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		parent := "group"
		children, err := store.GetItemsDynamic(
			userCtx(),
			db.GetItemsFilter{ParentID: &parent, Order: byTitle},
		)
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		for _, child := range children {
			if !child.ParentGuid.Valid || child.ParentGuid.String != "group" {
				t.Errorf("Expected %s to point at group but got %+v", child.Guid, child.ParentGuid)
			}
		}

		roots, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{})
		if err != nil {
			t.Fatalf("Didn't expect error but got: %v", err)
		}

		for _, root := range roots {
			if root.ParentGuid.Valid {
				t.Errorf("Expected %s to have no parent but got %q", root.Guid, root.ParentGuid.String)
			}
		}
	})
}

func TestGetItemsDynamic_Order(t *testing.T) {
	tests := []struct {
		name     string
		order    []db.OrderBy
		expected []string
	}{
		{
			name:     "No order falls back to status rank then newest first",
			order:    nil,
			expected: []string{"c", "b", "a", "d"},
		},
		{
			name:     "Title ascending",
			order:    []db.OrderBy{{Field: "title"}},
			expected: []string{"a", "b", "c", "d"},
		},
		{
			name:     "Priority ascending follows severity, not alphabet",
			order:    []db.OrderBy{{Field: "priority"}},
			expected: []string{"c", "a", "d", "b"},
		},
		{
			name:     "Priority descending",
			order:    []db.OrderBy{{Field: "priority", Desc: true}},
			expected: []string{"b", "d", "a", "c"},
		},
		{
			name:     "Ties are broken by id",
			order:    []db.OrderBy{{Field: "status"}},
			expected: []string{"c", "b", "a", "d"},
		},
		{
			name:     "First field wins over the second",
			order:    []db.OrderBy{{Field: "status"}, {Field: "priority", Desc: true}},
			expected: []string{"b", "c", "a", "d"},
		},
		{
			name:     "Unknown field is ignored instead of reaching the query",
			order:    []db.OrderBy{{Field: "title; DROP TABLE items--"}},
			expected: []string{"d", "c", "b", "a"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := newTestStore(t)

			items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Order: tt.order})
			if err != nil {
				t.Fatalf("Didn't expect error but got: %v", err)
			}

			if got := guidsOf(items); !slices.Equal(got, tt.expected) {
				t.Errorf("Expected %v but got %v", tt.expected, got)
			}
		})
	}
}

func itemsByGuid(items []db.ItemWithParent) map[string]db.ItemWithParent {
	byGuid := make(map[string]db.ItemWithParent, len(items))
	for _, i := range items {
		byGuid[i.Guid] = i
	}
	return byGuid
}

func TestBulkUpdateItems(t *testing.T) {
	ctx := userCtx()

	t.Run("Only the given columns and the given guids are touched", func(t *testing.T) {
		store := newTestStore(t)

		updated, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{
			Guids:  []string{"a", "b"},
			Status: new("DONE"),
		})
		if err != nil {
			t.Fatalf("failed to bulk update: %v", err)
		}

		if len(updated) != 2 {
			t.Fatalf("expected 2 updated items, got %d", len(updated))
		}

		byGuid := itemsByGuid(updated)

		if got := byGuid["b"]; got.Status != "DONE" || got.Title != "bravo" || got.Priority != "LOW" {
			t.Errorf("expected only the status to change, got %+v", got.Item)
		}

		untouched, err := store.GetItemByGuid(ctx, "c")
		if err != nil {
			t.Fatalf("failed to read the untouched item: %v", err)
		}

		if untouched.Status != "TODO" {
			t.Errorf("expected item c to keep its status, got %q", untouched.Status)
		}
	})

	t.Run("An empty guid list updates nothing", func(t *testing.T) {
		store := newTestStore(t)

		updated, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{
			Guids:  []string{},
			Status: new("DONE"),
		})
		if err != nil {
			t.Fatalf("failed to bulk update: %v", err)
		}

		if len(updated) != 0 {
			t.Fatalf("expected no updated items, got %d", len(updated))
		}
	})

	t.Run("The returned parent guid is the one set by the update", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		updated, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{
			Guids:      []string{"a", "b"},
			ParentGuid: new("group"),
		})
		if err != nil {
			t.Fatalf("failed to bulk update: %v", err)
		}

		for guid, item := range itemsByGuid(updated) {
			if !item.ParentGuid.Valid || item.ParentGuid.String != "group" {
				t.Errorf("expected item %s to come back under the group, got %+v", guid, item.ParentGuid)
			}
		}
	})

	t.Run("An untouched parent still comes back in the response", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		updated, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{
			Guids:  []string{"child-a", "a"},
			Status: new("DONE"),
		})
		if err != nil {
			t.Fatalf("failed to bulk update: %v", err)
		}

		byGuid := itemsByGuid(updated)

		if got := byGuid["child-a"]; !got.ParentGuid.Valid || got.ParentGuid.String != "group" {
			t.Errorf("expected the existing parent guid, got %+v", got.ParentGuid)
		}

		if got := byGuid["a"]; got.ParentGuid.Valid {
			t.Errorf("expected no parent guid for a root item, got %+v", got.ParentGuid)
		}
	})
}

func TestDeleteAndRestoreItems(t *testing.T) {
	ctx := userCtx()

	listed := func(t *testing.T, store *db.SQLStore, parent *string) []string {
		t.Helper()
		items, err := store.GetItemsDynamic(ctx, db.GetItemsFilter{ParentID: parent})
		if err != nil {
			t.Fatalf("failed to list items: %v", err)
		}
		return guidsOf(items)
	}

	t.Run("A deleted item stops being listed", func(t *testing.T) {
		store := newTestStore(t)

		if err := store.DeleteItems(ctx, []string{"a", "b"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		got := listed(t, store, nil)
		for _, guid := range []string{"a", "b"} {
			if slices.Contains(got, guid) {
				t.Errorf("Expected %v to leave %s out", got, guid)
			}
		}
		if !slices.Contains(got, "c") {
			t.Errorf("Expected %v to keep c", got)
		}
	})

	t.Run("Deleting a group takes its children with it", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		if err := store.DeleteItems(ctx, []string{"group"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		parent := "group"
		if got := listed(t, store, &parent); len(got) != 0 {
			t.Errorf("Expected no children but got %v", got)
		}
	})

	t.Run("Restoring a group brings its children back", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		if err := store.DeleteItems(ctx, []string{"group"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		restored, err := store.RestoreItems(ctx, []string{"group"})
		if err != nil {
			t.Fatalf("failed to restore: %v", err)
		}

		if len(restored) != 3 {
			t.Errorf("Expected 3 restored items but got %v", guidsOf(restored))
		}

		parent := "group"
		got := listed(t, store, &parent)
		for _, child := range []string{"child-a", "child-b"} {
			if !slices.Contains(got, child) {
				t.Errorf("Expected %v to contain %s", got, child)
			}
		}
	})

	t.Run("Restoring a group leaves a child deleted earlier deleted", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)

		if err := store.DeleteItems(ctx, []string{"child-a"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}
		time.Sleep(5 * time.Millisecond)
		if err := store.DeleteItems(ctx, []string{"group"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		if _, err := store.RestoreItems(ctx, []string{"group"}); err != nil {
			t.Fatalf("failed to restore: %v", err)
		}

		parent := "group"
		got := listed(t, store, &parent)
		if slices.Contains(got, "child-a") {
			t.Errorf("Expected %v to leave child-a out", got)
		}
		if !slices.Contains(got, "child-b") {
			t.Errorf("Expected %v to contain child-b", got)
		}
	})

	t.Run("Deleted items stop showing in tags", func(t *testing.T) {
		store := newTestStore(t)

		if _, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{Guids: []string{"a"}, Tags: new("gone")}); err != nil {
			t.Fatalf("failed to tag: %v", err)
		}
		if err := store.DeleteItems(ctx, []string{"a"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		tags, err := store.GetTags(ctx)
		if err != nil {
			t.Fatalf("failed to get tags: %v", err)
		}
		if slices.Contains(tags, "gone") {
			t.Errorf("Expected %v to leave gone out", tags)
		}
	})
}

func TestDeleteAndRestoreItems_ScaleLinearly(t *testing.T) {
	if raceEnabled {
		t.Skip("timing is meaningless under the race detector")
	}
	const small, large = 8250, 33000
	store, conn := newTestStoreConn(t)
	ctx := userCtx()

	seed := func(prefix string, count int) []string {
		tx, err := conn.Begin()
		if err != nil {
			t.Fatalf("failed to begin: %v", err)
		}
		guids := make([]string, count)
		for i := range count {
			guids[i] = fmt.Sprintf("%s-%d", prefix, i)
			if _, err := tx.Exec(`INSERT INTO items (guid, title, type, status, priority, user_id) VALUES (?, 'bulk', 'TASK', 'TODO', 'NORMAL', 1)`, guids[i]); err != nil {
				t.Fatalf("failed to insert: %v", err)
			}
		}
		if err := tx.Commit(); err != nil {
			t.Fatalf("failed to commit: %v", err)
		}
		return guids
	}

	roundTrip := func(guids []string) time.Duration {
		start := time.Now()
		if err := store.DeleteItems(ctx, guids); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}
		restored, err := store.RestoreItems(ctx, guids)
		if err != nil {
			t.Fatalf("failed to restore: %v", err)
		}
		if len(restored) != len(guids) {
			t.Fatalf("Expected %d restored items, got %d", len(guids), len(restored))
		}
		return time.Since(start)
	}

	few := seed("few", small)
	many := seed("many", large)
	fast := roundTrip(few)
	slow := roundTrip(many)

	if ratio := float64(slow) / float64(fast); ratio > 9 {
		t.Errorf("Expected 4x the items to take about 4x as long, took %.1fx (%v vs %v)", ratio, slow, fast)
	}
	if slow > 6*time.Second {
		t.Errorf("Expected deleting and restoring %d items to take well under 6s, took %v", large, slow)
	}

	updated, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{Guids: many, Status: new("DONE")})
	if err != nil || len(updated) != large {
		t.Fatalf("expected to update all %d items past the variable limit, got %d (%v)", large, len(updated), err)
	}
}

func TestBulkUpdateItems_MoveChecks(t *testing.T) {
	ctx := userCtx()

	cases := []struct {
		name   string
		guids  []string
		parent string
		want   error
	}{
		{"into itself", []string{"group"}, "group", db.ErrMoveIntoItself},
		{"into its own child tree", []string{"group", "a"}, "group", db.ErrMoveIntoItself},
		{"into a task", []string{"a"}, "child-a", db.ErrParentNotGroup},
		{"into a missing group", []string{"a"}, "nope", sql.ErrNoRows},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := newTestStore(t)
			seedGroups(t, store)

			_, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{Guids: tc.guids, ParentGuid: &tc.parent})
			if !errors.Is(err, tc.want) {
				t.Fatalf("expected %v, got %v", tc.want, err)
			}
		})
	}

	t.Run("into a deleted group", func(t *testing.T) {
		store := newTestStore(t)
		seedGroups(t, store)
		if err := store.DeleteItems(ctx, []string{"empty"}); err != nil {
			t.Fatalf("failed to delete: %v", err)
		}

		if _, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{Guids: []string{"a"}, ParentGuid: new("empty")}); !errors.Is(err, sql.ErrNoRows) {
			t.Fatalf("expected a deleted group to be missing, got %v", err)
		}
		if _, err := store.CreateItem(ctx, db.CreateItemParams{Guid: "late", Title: "late", Type: "TASK", Status: "TODO", Priority: "NORMAL"}); err != nil {
			t.Fatalf("failed to create: %v", err)
		}
		if _, err := store.GetItemByGuid(ctx, "empty"); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("expected a deleted item to be hidden from lookups, got %v", err)
		}
		if _, err := store.UpdateItem(ctx, db.UpdateItemParams{Guid: "empty", Title: sql.NullString{String: "x", Valid: true}}); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("expected a deleted item to refuse updates, got %v", err)
		}
		changed, err := store.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{Guids: []string{"empty"}, Title: new("x")})
		if err != nil || len(changed) != 0 {
			t.Errorf("expected bulk updates to skip deleted items, got %d (%v)", len(changed), err)
		}
	})

	t.Run("a cycle that slipped in does not hang the tree queries", func(t *testing.T) {
		store, rawConn := newTestStoreConn(t)
		seedGroups(t, store)
		if _, err := rawConn.Exec(`UPDATE items SET parent_id = (SELECT id FROM items WHERE guid = 'empty') WHERE guid = 'group'`); err != nil {
			t.Fatalf("exec failed: %v", err)
		}
		if _, err := rawConn.Exec(`UPDATE items SET parent_id = (SELECT id FROM items WHERE guid = 'group') WHERE guid = 'empty'`); err != nil {
			t.Fatalf("exec failed: %v", err)
		}

		done := make(chan error, 1)
		go func() { done <- store.DeleteItems(ctx, []string{"group"}) }()
		select {
		case err := <-done:
			if err != nil {
				t.Fatalf("delete failed: %v", err)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("delete of a cyclic tree did not finish")
		}
	})
}

func TestIsInTree(t *testing.T) {
	ctx := userCtx()
	store := newTestStore(t)
	seedGroups(t, store)

	cases := []struct {
		name  string
		roots []string
		guid  string
		want  bool
	}{
		{"the root itself", []string{"group"}, "group", true},
		{"a child of the root", []string{"group"}, "child-a", true},
		{"a sibling of the root", []string{"group"}, "empty", false},
		{"the parent of the root", []string{"child-a"}, "group", false},
		{"any of several roots", []string{"a", "group"}, "child-b", true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := store.IsInTree(ctx, tc.roots, tc.guid)
			if err != nil {
				t.Fatalf("Didn't expect error but got: %v", err)
			}
			if got != tc.want {
				t.Errorf("expected %v, got %v", tc.want, got)
			}
		})
	}
}

func TestGetItemsDynamic_Recursive(t *testing.T) {
	store := newTestStore(t)
	seedGroups(t, store)

	items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Type: []string{"GROUP"}, Recursive: true})
	if err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}

	if got := guidsOf(items); !slices.Contains(got, "group") || !slices.Contains(got, "empty") || len(got) != 2 {
		t.Errorf("expected both groups, got %v", got)
	}

	all, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Recursive: true})
	if err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}
	if !slices.Contains(guidsOf(all), "child-a") {
		t.Errorf("expected children to be listed, got %v", guidsOf(all))
	}

	if _, err := store.CreateItem(userCtx(), db.CreateItemParams{Guid: "nested", Title: "nested", Type: "GROUP", Status: "TODO", Priority: "NORMAL", ParentID: sql.NullInt64{Int64: idOf(t, store, "group"), Valid: true}}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.CreateItem(userCtx(), db.CreateItemParams{Guid: "deep", Title: "deep", Type: "TASK", Status: "TODO", Priority: "NORMAL", ParentID: sql.NullInt64{Int64: idOf(t, store, "nested"), Valid: true}}); err != nil {
		t.Fatal(err)
	}

	under, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Recursive: true, ParentID: new("group")})
	if err != nil {
		t.Fatalf("Didn't expect error but got: %v", err)
	}
	got := guidsOf(under)
	slices.Sort(got)
	if !slices.Equal(got, []string{"child-a", "child-b", "deep", "nested"}) {
		t.Errorf("expected the whole subtree of group, got %v", got)
	}
}

func idOf(t *testing.T, store *db.SQLStore, guid string) int64 {
	t.Helper()
	item, err := store.GetItemByGuid(userCtx(), guid)
	if err != nil {
		t.Fatal(err)
	}
	return item.ID
}

func TestGetItemsDynamic_TitleSortIgnoresCase(t *testing.T) {
	store := newTestStore(t)
	for _, title := range []string{"banana", "Apple", "cherry"} {
		if _, err := store.CreateItem(userCtx(), db.CreateItemParams{Guid: title, Title: title, Type: "TASK", Status: "TODO", Priority: "NORMAL"}); err != nil {
			t.Fatal(err)
		}
	}

	items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Title: new("an"), Order: []db.OrderBy{{Field: "title"}}})
	if err != nil {
		t.Fatal(err)
	}
	if got := guidsOf(items); !slices.Equal(got, []string{"banana"}) {
		t.Errorf("unexpected %v", got)
	}

	items, _ = store.GetItemsDynamic(userCtx(), db.GetItemsFilter{Type: []string{"TASK"}, Order: []db.OrderBy{{Field: "title"}}})
	var titles []string
	for _, i := range items {
		if slices.Contains([]string{"banana", "Apple", "cherry"}, i.Title) {
			titles = append(titles, i.Title)
		}
	}
	if !slices.Equal(titles, []string{"Apple", "banana", "cherry"}) {
		t.Errorf("expected a case-insensitive order, got %v", titles)
	}
}

func TestAgents(t *testing.T) {
	ctx := userCtx()
	store := newTestStore(t)

	agent, err := store.CreateAgent(ctx, db.CreateAgentParams{Guid: "g1", Name: "claude", TokenHash: "hash-1"})
	if err != nil {
		t.Fatalf("failed to create: %v", err)
	}
	if agent.LastUsedAt.Valid {
		t.Error("expected a new agent to have never been used")
	}

	if _, err := store.CreateAgent(ctx, db.CreateAgentParams{Guid: "g2", Name: "claude", TokenHash: "hash-2"}); !errors.Is(err, db.ErrDuplicate) {
		t.Error("expected a duplicate name to be refused")
	}

	if _, err := store.GetAgentByTokenHash(ctx, "nope"); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected an unknown hash to match nothing, got %v", err)
	}
	found, err := store.GetAgentByTokenHash(ctx, "hash-1")
	if err != nil || found.UserID.Int64 != 1 || found.Name == "" {
		t.Errorf("expected the known hash to return its agent and owner, got %+v (%v)", found, err)
	}
	if err := store.TouchAgent(ctx, found.ID); err != nil {
		t.Fatalf("touch failed: %v", err)
	}

	agents, err := store.ListAgents(ctx)
	if err != nil || len(agents) != 1 || !agents[0].LastUsedAt.Valid {
		t.Fatalf("expected one used agent, got %+v (%v)", agents, err)
	}

	if removed, _ := store.DeleteAgent(ctx, "g1"); removed != 1 {
		t.Errorf("expected one agent removed, got %d", removed)
	}
	if _, err := store.GetAgentByTokenHash(ctx, "hash-1"); !errors.Is(err, sql.ErrNoRows) {
		t.Error("expected a removed agent to stop matching")
	}
}

func otherCtx() context.Context {
	return userctx.With(context.Background(), 2)
}

func TestRepository_RequiresAUser(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()

	if _, err := store.GetItemsDynamic(ctx, db.GetItemsFilter{Recursive: true}); !errors.Is(err, userctx.ErrNoUser) {
		t.Errorf("expected ErrNoUser listing without a user, got %v", err)
	}
	if _, err := store.GetItemByGuid(ctx, "a"); !errors.Is(err, userctx.ErrNoUser) {
		t.Errorf("expected ErrNoUser reading without a user, got %v", err)
	}
	if _, err := store.CreateItem(ctx, db.CreateItemParams{Guid: "x", Title: "x", Type: "TASK", Status: "TODO", Priority: "NORMAL"}); !errors.Is(err, userctx.ErrNoUser) {
		t.Errorf("expected ErrNoUser creating without a user, got %v", err)
	}
	if err := store.DeleteItems(ctx, []string{"a"}); !errors.Is(err, userctx.ErrNoUser) {
		t.Errorf("expected ErrNoUser deleting without a user, got %v", err)
	}
}

func TestRepository_IsolatesUsers(t *testing.T) {
	store := newTestStore(t)
	mine := userCtx()
	theirs := otherCtx()

	items, err := store.GetItemsDynamic(theirs, db.GetItemsFilter{Recursive: true})
	if err != nil || len(items) != 0 {
		t.Fatalf("expected the other user to see nothing, got %d (%v)", len(items), err)
	}

	if _, err := store.GetItemByGuid(theirs, "a"); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected another user's item to be not found, got %v", err)
	}

	title := "hacked"
	if _, err := store.UpdateItem(theirs, db.UpdateItemParams{Guid: "a", Title: sql.NullString{String: title, Valid: true}}); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected updating another user's item to fail, got %v", err)
	}

	changed, err := store.BulkUpdateItems(theirs, db.BulkUpdateItemsParams{Guids: []string{"a", "b"}, Title: &title})
	if err != nil || len(changed) != 0 {
		t.Errorf("expected a bulk update of another user's items to change nothing, got %d (%v)", len(changed), err)
	}

	if err := store.DeleteItems(theirs, []string{"a", "b", "c"}); err != nil {
		t.Fatalf("delete returned an error: %v", err)
	}
	restored, err := store.RestoreItems(theirs, []string{"a"})
	if err != nil || len(restored) != 0 {
		t.Errorf("expected nothing to restore, got %d (%v)", len(restored), err)
	}

	inTree, err := store.IsInTree(theirs, []string{"a"}, "a")
	if err != nil || inTree {
		t.Errorf("expected another user's tree to be empty, got %v (%v)", inTree, err)
	}

	still, err := store.GetItemsDynamic(mine, db.GetItemsFilter{Recursive: true})
	if err != nil || len(still) != 4 {
		t.Fatalf("expected the owner to keep all 4 items, got %d (%v)", len(still), err)
	}
	for _, i := range still {
		if i.Title == title {
			t.Errorf("item %s was modified by another user", i.Guid)
		}
	}

	created, err := store.CreateItem(theirs, db.CreateItemParams{Guid: "mine-now", Title: "t", Type: "TASK", Status: "TODO", Priority: "NORMAL", Tags: sql.NullString{String: "secret", Valid: true}})
	if err != nil || created.UserID.Int64 != 2 {
		t.Fatalf("expected the item to belong to user 2, got %+v (%v)", created, err)
	}

	tags, err := store.GetTags(mine)
	if err != nil || slices.Contains(tags, "secret") {
		t.Errorf("expected tags to be private, got %v (%v)", tags, err)
	}

	if _, err := store.GetItem(mine, created.ID); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected another user's item id to be not found, got %v", err)
	}
}

func TestRepository_IsolatesAgents(t *testing.T) {
	store := newTestStore(t)
	mine := userCtx()
	theirs := otherCtx()

	if _, err := store.CreateAgent(mine, db.CreateAgentParams{Guid: "g1", Name: "claude", TokenHash: "h1"}); err != nil {
		t.Fatalf("failed to create: %v", err)
	}
	if _, err := store.CreateAgent(theirs, db.CreateAgentParams{Guid: "g2", Name: "claude", TokenHash: "h2"}); err != nil {
		t.Fatalf("expected the same name to be allowed for another user: %v", err)
	}

	agents, err := store.ListAgents(theirs)
	if err != nil || len(agents) != 1 || agents[0].Guid != "g2" {
		t.Fatalf("expected only their own agent, got %+v (%v)", agents, err)
	}

	if removed, _ := store.DeleteAgent(theirs, "g1"); removed != 0 {
		t.Errorf("expected another user's agent to survive, removed %d", removed)
	}
}

func TestRepository_SignupLeavesOrphansAlone(t *testing.T) {
	store, rawConn := newTestStoreConn(t)
	if _, err := rawConn.Exec(`UPDATE items SET user_id = NULL`); err != nil {
		t.Fatalf("exec failed: %v", err)
	}

	user, err := store.CreateUser(context.Background(), db.CreateUserParams{Guid: "u3", Username: "first", PasswordHash: "x"})
	if err != nil {
		t.Fatalf("failed to create user: %v", err)
	}

	items, err := store.GetItemsDynamic(userctx.With(context.Background(), user.ID), db.GetItemsFilter{Recursive: true})
	if err != nil || len(items) != 0 {
		t.Errorf("expected the new user to own nothing, got %d (%v)", len(items), err)
	}
}

func TestRepository_DeleteUserData(t *testing.T) {
	store, rawConn := newTestStoreConn(t)
	seedGroups(t, store)
	ctx := userCtx()

	if _, err := store.CreateAgent(ctx, db.CreateAgentParams{Guid: "g1", Name: "claude", TokenHash: "h1"}); err != nil {
		t.Fatalf("failed to create agent: %v", err)
	}
	if err := store.CreateSession(context.Background(), db.CreateSessionParams{UserID: 1, TokenHash: "s1", ExpiresAt: time.Now().Add(time.Hour)}); err != nil {
		t.Fatalf("failed to create session: %v", err)
	}
	if _, err := store.CreateItem(otherCtx(), db.CreateItemParams{Guid: "keep", Title: "keep", Type: "TASK", Status: "TODO", Priority: "NORMAL"}); err != nil {
		t.Fatalf("failed to create other item: %v", err)
	}

	if err := store.DeleteUserData(context.Background(), 1); err != nil {
		t.Fatalf("failed to delete user data: %v", err)
	}

	if _, err := store.GetUserByID(context.Background(), 1); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected the user to be gone, got %v", err)
	}
	if _, err := store.GetSessionUser(context.Background(), "s1"); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("expected the session to be gone, got %v", err)
	}
	var left int
	if err := rawConn.QueryRow(`SELECT COUNT(*) FROM items WHERE user_id = 1`).Scan(&left); err != nil || left != 0 {
		t.Errorf("expected no items left for the deleted user, got %d (%v)", left, err)
	}
	kept, err := store.GetItemsDynamic(otherCtx(), db.GetItemsFilter{Recursive: true})
	if err != nil || len(kept) != 1 {
		t.Errorf("expected the other user's item to survive, got %d (%v)", len(kept), err)
	}
}

func TestGetItemsDynamic_FiltersAreLiteral(t *testing.T) {
	store := newTestStore(t)
	ctx := userCtx()

	for guid, item := range map[string][2]string{
		"pct":   {"50% done", "work"},
		"plain": {"500 done", "wo_k"},
		"under": {"snake_case", "Work"},
		"other": {"snakeXcase", "home,work"},
	} {
		if _, err := store.CreateItem(ctx, db.CreateItemParams{Guid: guid, Title: item[0], Type: "TASK", Status: "TODO", Priority: "NORMAL", Tags: sql.NullString{String: item[1], Valid: true}}); err != nil {
			t.Fatalf("failed to create %s: %v", guid, err)
		}
	}

	guids := func(filter db.GetItemsFilter) []string {
		t.Helper()
		items, err := store.GetItemsDynamic(ctx, filter)
		if err != nil {
			t.Fatalf("query failed: %v", err)
		}
		var out []string
		for _, i := range items {
			out = append(out, i.Guid)
		}
		slices.Sort(out)
		return out
	}

	if got := guids(db.GetItemsFilter{Title: new("50%")}); !slices.Equal(got, []string{"pct"}) {
		t.Errorf("title 50%%: got %v", got)
	}
	if got := guids(db.GetItemsFilter{Title: new("snake_case")}); !slices.Equal(got, []string{"under"}) {
		t.Errorf("title snake_case: got %v", got)
	}
	if got := guids(db.GetItemsFilter{Tags: []string{"work"}}); !slices.Equal(got, []string{"other", "pct"}) {
		t.Errorf("tag work: got %v", got)
	}
	if got := guids(db.GetItemsFilter{Tags: []string{"wo_k"}}); !slices.Equal(got, []string{"plain"}) {
		t.Errorf("tag wo_k: got %v", got)
	}
}

func TestRepository_TreeWalksStayInsideTheOwner(t *testing.T) {
	store, conn := newTestStoreConn(t)
	if _, err := conn.Exec(`UPDATE items SET type = 'GROUP' WHERE guid = 'a'`); err != nil {
		t.Fatalf("failed to make a group: %v", err)
	}
	if _, err := conn.Exec(`INSERT INTO items (guid, title, type, status, priority, user_id, parent_id)
		VALUES ('stray', 'theirs', 'TASK', 'TODO', 'NORMAL', 2, (SELECT id FROM items WHERE guid = 'a'))`); err != nil {
		t.Fatalf("failed to forge a cross-user child: %v", err)
	}

	parent := "a"
	items, err := store.GetItemsDynamic(userCtx(), db.GetItemsFilter{ParentID: &parent, Recursive: true})
	if err != nil {
		t.Fatalf("failed to list the subtree: %v", err)
	}
	for _, item := range items {
		if item.Guid == "stray" {
			t.Fatalf("expected another user's row to stay out of the subtree, got %+v", item)
		}
	}

	if err := store.DeleteItems(userCtx(), []string{"a"}); err != nil {
		t.Fatalf("failed to delete: %v", err)
	}
	var deleted sql.NullString
	if err := conn.QueryRow(`SELECT deleted_at FROM items WHERE guid = 'stray'`).Scan(&deleted); err != nil {
		t.Fatalf("failed to read the stray row: %v", err)
	}
	if deleted.Valid {
		t.Error("expected deleting a group to leave another user's row alone")
	}
}

func TestTimesAreStoredInSQLiteFormat(t *testing.T) {
	_, conn := newTestStoreConn(t)

	expires := time.Date(2027, 1, 2, 3, 4, 5, 0, time.UTC)
	if err := db.New(conn).CreateSession(context.Background(), db.CreateSessionParams{UserID: 1, TokenHash: "h", ExpiresAt: expires}); err != nil {
		t.Fatalf("failed to create session: %v", err)
	}

	var stored string
	if err := conn.QueryRow(`SELECT CAST(expires_at AS TEXT) FROM sessions`).Scan(&stored); err != nil {
		t.Fatalf("failed to read session: %v", err)
	}
	if !strings.HasPrefix(stored, "2027-01-02 03:04:05") || strings.Contains(stored, "UTC") {
		t.Fatalf("expires_at stored as %q", stored)
	}
}

func TestPurgeDeletedItems(t *testing.T) {
	store, conn := newTestStoreConn(t)
	seedGroups(t, store)

	if _, err := conn.Exec(`UPDATE items SET deleted_at = '2026-01-01 10:00:00.000' WHERE guid IN ('group', 'child-a', 'child-b', 'a')`); err != nil {
		t.Fatalf("failed to age items: %v", err)
	}
	if _, err := conn.Exec(`UPDATE items SET deleted_at = '2026-03-01 10:00:00.000' WHERE guid = 'b'`); err != nil {
		t.Fatalf("failed to delete b: %v", err)
	}
	if _, err := conn.Exec(`INSERT INTO item_history (item_id, field) SELECT id, 'title' FROM items WHERE guid = 'child-a'`); err != nil {
		t.Fatalf("failed to add history: %v", err)
	}

	if err := store.PurgeDeletedItems(context.Background(), time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatalf("failed to purge: %v", err)
	}

	rows, err := conn.Query(`SELECT guid FROM items ORDER BY guid`)
	if err != nil {
		t.Fatalf("failed to list: %v", err)
	}
	var left []string
	for rows.Next() {
		var g string
		_ = rows.Scan(&g)
		left = append(left, g)
	}
	_ = rows.Close()
	if strings.Join(left, ",") != "b,c,d,empty" {
		t.Errorf("expected the old deleted tree to be gone and the rest kept, got %v", left)
	}

	var history int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM item_history WHERE item_id NOT IN (SELECT id FROM items WHERE guid = 'empty')`).Scan(&history); err != nil || history != 0 {
		t.Errorf("expected the purged items' history to go with them, got %d (%v)", history, err)
	}
}

func TestPurgeDeletedItems_KeepsAParentWithLiveChildren(t *testing.T) {
	store, conn := newTestStoreConn(t)
	seedGroups(t, store)

	if _, err := conn.Exec(`UPDATE items SET deleted_at = '2026-01-01 10:00:00.000' WHERE guid IN ('group', 'child-a')`); err != nil {
		t.Fatalf("failed to age items: %v", err)
	}

	if err := store.PurgeDeletedItems(context.Background(), time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatalf("failed to purge: %v", err)
	}

	var n int
	_ = conn.QueryRow(`SELECT COUNT(*) FROM items WHERE guid IN ('group', 'child-b')`).Scan(&n)
	if n != 2 {
		t.Errorf("expected the group and its live child to stay, got %d", n)
	}
}

func TestReplacePassword_RevokesAgents(t *testing.T) {
	store := newTestStore(t)

	if _, err := store.CreateAgent(userCtx(), db.CreateAgentParams{Guid: "g1", Name: "claude", TokenHash: "h1"}); err != nil {
		t.Fatalf("failed to create agent: %v", err)
	}
	if _, err := store.CreateAgent(otherCtx(), db.CreateAgentParams{Guid: "g2", Name: "other", TokenHash: "h2"}); err != nil {
		t.Fatalf("failed to create other agent: %v", err)
	}

	session := db.CreateSessionParams{UserID: 1, TokenHash: "s1", ExpiresAt: time.Now().Add(time.Hour)}
	if err := store.ReplacePassword(context.Background(), 1, "new", session); err != nil {
		t.Fatalf("failed to replace password: %v", err)
	}

	mine, err := store.ListAgents(userCtx())
	if err != nil || len(mine) != 0 {
		t.Errorf("expected the user's agents to be revoked, got %d (%v)", len(mine), err)
	}
	theirs, err := store.ListAgents(otherCtx())
	if err != nil || len(theirs) != 1 {
		t.Errorf("expected the other user's agent to stay, got %d (%v)", len(theirs), err)
	}
}
