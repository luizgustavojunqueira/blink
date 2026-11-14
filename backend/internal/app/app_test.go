package app_test

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/agent"
	"github.com/luizgustavojunqueira/blink/internal/api"
	"github.com/luizgustavojunqueira/blink/internal/app"
	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/events"
	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/service"
)

func newServer(t *testing.T) *httptest.Server {
	t.Helper()

	conn, err := db.Open(filepath.Join(t.TempDir(), "app.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if err := db.Migrate(conn); err != nil {
		t.Fatal(err)
	}

	repo := db.NewRepository(conn)
	hub := events.NewHub()
	svc := service.NewService(repo).WithEvents(hub)
	authSvc, err := service.NewAuthService(repo)
	if err != nil {
		t.Fatal(err)
	}

	a := app.New(api.NewAPI(svc), api.NewAuthAPI(authSvc, api.AuthConfig{}), agent.NewHandler(svc, svc)).WithEvents(hub)
	srv := httptest.NewServer(a.Handler())
	t.Cleanup(srv.Close)
	return srv
}

type client struct {
	t      *testing.T
	srv    *httptest.Server
	c      *http.Client
	origin string
}

func newClient(t *testing.T, srv *httptest.Server) *client {
	jar, _ := cookiejar.New(nil)
	return &client{t: t, srv: srv, c: &http.Client{Jar: jar}}
}

func (c *client) do(method, path string, body any, out any) int {
	c.t.Helper()
	var buf io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		buf = bytes.NewReader(raw)
	}
	req, _ := http.NewRequest(method, c.srv.URL+path, buf)
	req.Header.Set("Content-Type", "application/json")
	if c.origin != "" {
		req.Header.Set(api.ClientHeader, c.origin)
	}
	res, err := c.c.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	if out != nil && res.StatusCode < 300 {
		if err := json.NewDecoder(res.Body).Decode(out); err != nil {
			c.t.Fatalf("decode %s %s: %v", method, path, err)
		}
	}
	return res.StatusCode
}

func signup(t *testing.T, srv *httptest.Server, name string) *client {
	t.Helper()
	c := newClient(t, srv)
	if code := c.do(http.MethodPost, "/api/auth/signup", models.Credentials{Username: name, Password: "password123"}, nil); code != http.StatusCreated {
		t.Fatalf("signup %s: %d", name, code)
	}
	return c
}

func TestUsersOnlySeeTheirOwnData(t *testing.T) {
	srv := newServer(t)
	alice := signup(t, srv, "alice")
	bob := signup(t, srv, "bob")

	var group models.GetItemResponse
	if code := alice.do(http.MethodPost, "/api/items", models.CreateItemRequest{Title: "secret", Type: models.Group, Status: models.ToDo, Priority: models.Normal, Tags: []string{"mine"}}, &group); code != http.StatusCreated {
		t.Fatalf("create: %d", code)
	}

	var items []models.GetItemResponse
	bob.do(http.MethodGet, "/api/items", nil, &items)
	if len(items) != 0 {
		t.Errorf("bob sees %d of alice's items", len(items))
	}
	var tags models.GetTagsResponse
	bob.do(http.MethodGet, "/api/tags", nil, &tags)
	if len(tags.Tags) != 0 {
		t.Errorf("bob sees alice's tags: %v", tags.Tags)
	}

	if code := bob.do(http.MethodPatch, "/api/items", models.UpdateItemRequest{GUID: group.GUID, Title: new("mine now")}, nil); code != http.StatusNotFound {
		t.Errorf("bob updating alice's item: %d", code)
	}
	if code := bob.do(http.MethodPost, "/api/items", models.CreateItemRequest{Title: "x", Type: models.Task, Status: models.ToDo, Priority: models.Normal, ParentGUID: &group.GUID}, nil); code != http.StatusNotFound {
		t.Errorf("bob creating under alice's group: %d", code)
	}
	if code := bob.do(http.MethodGet, "/api/items/"+group.GUID+"/history", nil, nil); code != http.StatusNotFound {
		t.Errorf("bob reading alice's history: %d", code)
	}
	bob.do(http.MethodDelete, "/api/items", models.ItemGuidsRequest{GUIDS: []string{group.GUID}}, nil)

	alice.do(http.MethodGet, "/api/items", nil, &items)
	if len(items) != 1 || items[0].Title != "secret" {
		t.Errorf("alice's item changed: %+v", items)
	}
}

func TestEveryDataRouteNeedsASession(t *testing.T) {
	srv := newServer(t)
	anon := newClient(t, srv)

	routes := []struct{ method, path string }{
		{http.MethodGet, "/api/me"},
		{http.MethodPost, "/api/me/password"},
		{http.MethodDelete, "/api/me"},
		{http.MethodGet, "/api/me/settings"},
		{http.MethodPut, "/api/me/settings"},
		{http.MethodGet, "/api/events"},
		{http.MethodGet, "/api/items"},
		{http.MethodPost, "/api/items"},
		{http.MethodPatch, "/api/items"},
		{http.MethodPost, "/api/items/bulk"},
		{http.MethodDelete, "/api/items"},
		{http.MethodPost, "/api/items/restore"},
		{http.MethodGet, "/api/items/x/history"},
		{http.MethodGet, "/api/tags"},
		{http.MethodGet, "/api/agents"},
		{http.MethodPost, "/api/agents"},
		{http.MethodDelete, "/api/agents/x"},
	}
	for _, r := range routes {
		if code := anon.do(r.method, r.path, map[string]string{}, nil); code != http.StatusUnauthorized {
			t.Errorf("%s %s without a session: %d", r.method, r.path, code)
		}
	}

	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/mcp", strings.NewReader(`{}`))
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Errorf("mcp without a token: %d", res.StatusCode)
	}
}

func TestServerPlumbing(t *testing.T) {
	srv := newServer(t)
	user := signup(t, srv, "carol")

	t.Run("unknown api paths answer json 404", func(t *testing.T) {
		res, err := user.c.Get(srv.URL + "/api/nope")
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusNotFound || !strings.HasPrefix(res.Header.Get("Content-Type"), "application/json") {
			t.Errorf("got %d %s", res.StatusCode, res.Header.Get("Content-Type"))
		}
	})

	t.Run("responses are compressed and carry security headers", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, srv.URL+"/api/items", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		res, err := user.c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = res.Body.Close() }()
		if res.Header.Get("Content-Encoding") != "gzip" {
			t.Fatalf("expected gzip, got %q", res.Header.Get("Content-Encoding"))
		}
		gz, err := gzip.NewReader(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(gz)
		if strings.TrimSpace(string(body)) != "[]" {
			t.Errorf("body = %q", body)
		}
		for _, h := range []string{"X-Content-Type-Options", "X-Frame-Options", "Content-Security-Policy", "Referrer-Policy"} {
			if res.Header.Get(h) == "" {
				t.Errorf("missing %s", h)
			}
		}
	})

	t.Run("cross-site writes are refused", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/api/auth/login", strings.NewReader(`{"username":"carol","password":"password123"}`))
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		req.Header.Set("Origin", "https://evil.example")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusForbidden {
			t.Errorf("cross-site login: %d", res.StatusCode)
		}
	})

	t.Run("bodies over the limit are refused", func(t *testing.T) {
		huge := models.ItemGuidsRequest{GUIDS: []string{strings.Repeat("x", 5<<20)}}
		if code := user.do(http.MethodDelete, "/api/items", huge, nil); code != http.StatusRequestEntityTooLarge {
			t.Errorf("huge body: %d", code)
		}
	})

	t.Run("the spa answers unknown pages and hides directories", func(t *testing.T) {
		for _, path := range []string{"/some/deep/link", "/assets/"} {
			res, err := http.Get(srv.URL + path)
			if err != nil {
				t.Fatal(err)
			}
			body, _ := io.ReadAll(res.Body)
			_ = res.Body.Close()
			if res.StatusCode != http.StatusOK || !strings.Contains(string(body), "<html") {
				t.Errorf("%s: %d %q", path, res.StatusCode, body)
			}
		}
	})
}

func TestEventsReachTheUsersOtherTabs(t *testing.T) {
	srv := newServer(t)
	alice := signup(t, srv, "alice")
	bob := signup(t, srv, "bob")
	alice.origin = "tab-1"

	req, _ := http.NewRequest(http.MethodGet, srv.URL+"/api/events", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	res, err := http.DefaultTransport.RoundTrip(withJar(req, alice))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Encoding") != "" || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		t.Fatalf("unexpected stream response %d %v", res.StatusCode, res.Header)
	}

	lines := make(chan string, 16)
	go func() {
		scanner := bufio.NewScanner(res.Body)
		for scanner.Scan() {
			if data, ok := strings.CutPrefix(scanner.Text(), "data: "); ok {
				lines <- data
			}
		}
		close(lines)
	}()

	bob.do(http.MethodPost, "/api/items", models.CreateItemRequest{Title: "bob's", Type: models.Task, Status: models.ToDo, Priority: models.Normal}, nil)
	var created models.GetItemResponse
	alice.do(http.MethodPost, "/api/items", models.CreateItemRequest{Title: "alice's", Type: models.Task, Status: models.ToDo, Priority: models.Normal}, &created)

	select {
	case line := <-lines:
		var e events.Event
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			t.Fatal(err)
		}
		if e.Origin != "tab-1" || len(e.Guids) != 1 || e.Guids[0] != created.GUID || len(e.Parents) != 1 || e.Parents[0] != "" {
			t.Errorf("unexpected event %+v", e)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("no event arrived")
	}
}

func withJar(req *http.Request, c *client) *http.Request {
	for _, cookie := range c.c.Jar.Cookies(req.URL) {
		req.AddCookie(cookie)
	}
	return req
}

func TestSettingsFollowTheAccount(t *testing.T) {
	srv := newServer(t)
	laptop := signup(t, srv, "dana")
	phone := newClient(t, srv)
	if code := phone.do(http.MethodPost, "/api/auth/login", models.Credentials{Username: "dana", Password: "password123"}, nil); code != http.StatusOK {
		t.Fatalf("login: %d", code)
	}
	other := signup(t, srv, "erin")

	var got models.SettingsResponse
	laptop.do(http.MethodGet, "/api/me/settings", nil, &got)
	if string(got.Settings) != "null" && len(got.Settings) != 0 {
		t.Errorf("expected no settings yet, got %s", got.Settings)
	}

	saved := json.RawMessage(`{"theme":"nord","keymap":{"item:down":["n"]}}`)
	if code := laptop.do(http.MethodPut, "/api/me/settings", models.SettingsRequest{Settings: saved}, nil); code != http.StatusNoContent {
		t.Fatalf("save: %d", code)
	}

	phone.do(http.MethodGet, "/api/me/settings", nil, &got)
	if string(got.Settings) != string(saved) {
		t.Errorf("expected the other device to see %s, got %s", saved, got.Settings)
	}
	other.do(http.MethodGet, "/api/me/settings", nil, &got)
	if len(got.Settings) != 0 && string(got.Settings) != "null" {
		t.Errorf("another user sees %s", got.Settings)
	}

	for _, bad := range []string{`[]`, `"x"`, `null`, `{"a":"` + strings.Repeat("x", models.SettingsMax) + `"}`} {
		if code := laptop.do(http.MethodPut, "/api/me/settings", models.SettingsRequest{Settings: json.RawMessage(bad)}, nil); code != http.StatusBadRequest {
			t.Errorf("expected %.20s to be refused, got %d", bad, code)
		}
	}
}
