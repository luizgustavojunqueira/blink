package api_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/luizgustavojunqueira/blink/internal/api"
	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/service"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
	_ "modernc.org/sqlite"
)

const benchUserID = 1

var benchSizes = []int{1_000, 10_000, 20_000}

var (
	benchStatuses   = []string{"TODO", "IN_PROGRESS", "DONE", "CANCELED"}
	benchPriorities = []string{"LOW", "NORMAL", "HIGH", "URGENT"}
	benchTags       = []any{nil, "work", "work,urgent", nil, "home"}
)

type benchEnv struct {
	api   *api.API
	conn  *sql.DB
	guids []string
}

func newBenchEnv(b *testing.B, n int) *benchEnv {
	b.Helper()

	conn, err := db.Open(filepath.Join(b.TempDir(), "bench.db"))
	if err != nil {
		b.Fatalf("open db: %v", err)
	}
	b.Cleanup(func() { _ = conn.Close() })

	if err := db.Migrate(conn); err != nil {
		b.Fatalf("migrate: %v", err)
	}

	if _, err := conn.Exec(`INSERT INTO users (id, guid, username, password_hash) VALUES (?, 'bench-user', 'bench', 'x')`, benchUserID); err != nil {
		b.Fatalf("insert user: %v", err)
	}

	tx, err := conn.Begin()
	if err != nil {
		b.Fatalf("begin: %v", err)
	}
	stmt, err := tx.Prepare(`INSERT INTO items (guid, title, description, type, status, priority, tags, user_id) VALUES (?, ?, ?, 'TASK', ?, ?, ?, ?)`)
	if err != nil {
		b.Fatalf("prepare: %v", err)
	}

	guids := make([]string, n)
	for i := range n {
		guids[i] = fmt.Sprintf("bench-%d", i)
		var description any
		if i%3 == 0 {
			description = fmt.Sprintf("notes for task %d", i)
		}
		if _, err := stmt.Exec(guids[i], fmt.Sprintf("task number %d", i), description,
			benchStatuses[i%len(benchStatuses)], benchPriorities[i%len(benchPriorities)], benchTags[i%len(benchTags)], benchUserID); err != nil {
			b.Fatalf("insert item: %v", err)
		}
	}
	if err := tx.Commit(); err != nil {
		b.Fatalf("commit: %v", err)
	}

	return &benchEnv{api: api.NewAPI(service.NewService(db.NewRepository(conn))), conn: conn, guids: guids}
}

func (e *benchEnv) call(b *testing.B, handler http.HandlerFunc, method, target string, body any) {
	b.Helper()

	var reader *bytes.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			b.Fatalf("marshal: %v", err)
		}
		reader = bytes.NewReader(raw)
	} else {
		reader = bytes.NewReader(nil)
	}

	req := httptest.NewRequestWithContext(userctx.With(context.Background(), benchUserID), method, target, reader)
	rec := httptest.NewRecorder()
	handler(rec, req)

	if rec.Code >= 300 {
		b.Fatalf("%s %s: status %d: %s", method, target, rec.Code, rec.Body.String())
	}
}

func forSizes(b *testing.B, run func(b *testing.B, env *benchEnv)) {
	for _, n := range benchSizes {
		b.Run(fmt.Sprintf("items=%d", n), func(b *testing.B) {
			run(b, newBenchEnv(b, n))
		})
	}
}

func BenchmarkGetItems(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		for b.Loop() {
			env.call(b, env.api.GetItems, http.MethodGet, "/api/items", nil)
		}
	})
}

func BenchmarkGetItemsFiltered(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		for b.Loop() {
			env.call(b, env.api.GetItems, http.MethodGet, "/api/items?status=TODO&status=IN_PROGRESS&tags=work&title=number&order=-priority", nil)
		}
	})
}

func BenchmarkGetTags(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		for b.Loop() {
			env.call(b, env.api.GetTags, http.MethodGet, "/api/tags", nil)
		}
	})
}

func BenchmarkCreateItem(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		for b.Loop() {
			env.call(b, env.api.CreateItem, http.MethodPost, "/api/items", map[string]any{
				"title": "new task", "type": "TASK", "status": "TODO", "priority": "NORMAL",
			})
		}
	})
}

func BenchmarkUpdateItem(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		i := 0
		for b.Loop() {
			env.call(b, env.api.UpdateItem, http.MethodPatch, "/api/items", map[string]any{
				"guid": env.guids[len(env.guids)/2], "status": benchStatuses[i%2],
			})
			i++
		}
	})
}

func BenchmarkBulkUpdateAll(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		i := 0
		for b.Loop() {
			env.call(b, env.api.BulkUpdateItem, http.MethodPost, "/api/items/bulk", map[string]any{
				"guids": env.guids, "status": benchStatuses[i%2],
			})
			i++
		}
	})
}

func BenchmarkDeleteAndRestoreAll(b *testing.B) {
	forSizes(b, func(b *testing.B, env *benchEnv) {
		body := map[string]any{"guids": env.guids}
		for b.Loop() {
			env.call(b, env.api.DeleteItems, http.MethodDelete, "/api/items", body)
			env.call(b, env.api.RestoreItems, http.MethodPost, "/api/items/restore", body)
		}
	})
}

func BenchmarkSessionLookup(b *testing.B) {
	env := newBenchEnv(b, 1_000)

	auth, err := service.NewAuthService(db.NewRepository(env.conn))
	if err != nil {
		b.Fatalf("auth service: %v", err)
	}
	if _, err := env.conn.Exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
		INSERT INTO sessions (user_id, token_hash, expires_at) SELECT 1, 'other-' || i, '2999-01-01 00:00:00' FROM n`); err != nil {
		b.Fatalf("seed sessions: %v", err)
	}
	_, session, err := auth.Signup(context.Background(), models.Credentials{Username: "session-bench", Password: "password123"})
	if err != nil {
		b.Fatalf("signup: %v", err)
	}

	protected := api.NewAuthAPI(auth, api.AuthConfig{}).RequireSession(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	for b.Loop() {
		req := httptest.NewRequest(http.MethodGet, "/api/me", nil)
		req.AddCookie(&http.Cookie{Name: api.SessionCookie, Value: session.Token})
		rec := httptest.NewRecorder()
		protected.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent {
			b.Fatalf("status %d", rec.Code)
		}
	}
}
