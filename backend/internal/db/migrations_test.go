package db_test

import (
	"testing"

	"github.com/luizgustavojunqueira/blink/internal/db"
)

func TestMigrationsGoDownAndBackUp(t *testing.T) {
	conn := openMigrated(t)

	seed := []string{
		`INSERT INTO users (id, guid, username, password_hash) VALUES (1, 'u1', 'one', 'x'), (2, 'u2', 'two', 'x')`,
		`INSERT INTO items (guid, title, type, status, priority, user_id) VALUES ('g', 'group', 'GROUP', 'TODO', 'NORMAL', 1)`,
		`INSERT INTO items (guid, title, type, status, priority, user_id, parent_id) VALUES ('t', 'task', 'TASK', 'DONE', 'NORMAL', 1, 1)`,
		`INSERT INTO agents (guid, name, token_hash, user_id) VALUES ('a1', 'claude', 'h1', 1), ('a2', 'claude', 'h2', 2)`,
	}
	for _, q := range seed {
		if _, err := conn.Exec(q); err != nil {
			t.Fatalf("seed %q: %v", q, err)
		}
	}

	m, err := db.NewMigrator(conn)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Steps(-8); err != nil {
		t.Fatalf("down: %v", err)
	}

	var items, agents int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM items`).Scan(&items); err != nil || items != 2 {
		t.Errorf("expected both items to survive going down, got %d (%v)", items, err)
	}
	if err := conn.QueryRow(`SELECT COUNT(*) FROM agents`).Scan(&agents); err != nil || agents != 2 {
		t.Errorf("expected agents with the same name to survive going down, got %d (%v)", agents, err)
	}

	if err := m.Up(); err != nil {
		t.Fatalf("up again: %v", err)
	}
	if err := m.Down(); err != nil {
		t.Fatalf("all the way down: %v", err)
	}
	if err := m.Up(); err != nil {
		t.Fatalf("all the way up: %v", err)
	}
}
