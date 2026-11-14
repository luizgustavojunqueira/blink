// Package app
package app

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/api"
	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"github.com/luizgustavojunqueira/blink/internal/events"
	"github.com/luizgustavojunqueira/blink/ui"
)

const (
	maxBodyBytes      = 4 << 20
	readHeaderTimeout = 10 * time.Second
	readTimeout       = 30 * time.Second
	writeTimeout      = 60 * time.Second
	idleTimeout       = 120 * time.Second
	shutdownTimeout   = 10 * time.Second
)

type App struct {
	api    *api.API
	auth   *api.AuthAPI
	mcp    http.Handler
	events *events.Hub
}

func New(api *api.API, auth *api.AuthAPI, mcp http.Handler) *App {
	return &App{api: api, auth: auth, mcp: mcp}
}

func (a *App) WithEvents(hub *events.Hub) *App {
	a.events = hub
	return a
}

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()

	protected := func(h http.HandlerFunc) http.Handler {
		return a.auth.RequireSession(h)
	}

	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("OK"))
	})

	mux.HandleFunc("POST /api/auth/signup", a.auth.Limited(a.auth.Signup))
	mux.HandleFunc("POST /api/auth/login", a.auth.Limited(a.auth.Login))
	mux.HandleFunc("POST /api/auth/logout", a.auth.Logout)

	mux.Handle("GET /api/me", protected(a.auth.Me))
	mux.Handle("POST /api/me/password", protected(a.auth.Limited(a.auth.ChangePassword)))
	mux.Handle("DELETE /api/me", protected(a.auth.Limited(a.auth.DeleteAccount)))
	mux.Handle("GET /api/me/settings", protected(a.auth.GetSettings))
	mux.Handle("PUT /api/me/settings", protected(a.auth.SaveSettings))

	mux.Handle("POST /api/items", protected(a.api.CreateItem))
	mux.Handle("PATCH /api/items", protected(a.api.UpdateItem))
	mux.Handle("POST /api/items/bulk", protected(a.api.BulkUpdateItem))
	mux.Handle("DELETE /api/items", protected(a.api.DeleteItems))
	mux.Handle("POST /api/items/restore", protected(a.api.RestoreItems))
	mux.Handle("GET /api/items", protected(a.api.GetItems))
	mux.Handle("GET /api/items/{guid}/history", protected(a.api.GetItemHistory))
	mux.Handle("GET /api/tags", protected(a.api.GetTags))
	mux.Handle("GET /api/agents", protected(a.api.GetAgents))
	mux.Handle("POST /api/agents", protected(a.api.CreateAgent))
	mux.Handle("DELETE /api/agents/{guid}", protected(a.api.DeleteAgent))

	if a.events != nil {
		mux.Handle("GET /api/events", protected(api.Events(a.events)))
	}

	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		apperr.Respond(w, apperr.ErrNotFound)
	})

	if a.mcp != nil {
		mux.Handle("/mcp", a.mcp)
	}

	mux.Handle("/", ui.SPAHandler())

	return securityHeaders(compress(limitBody(http.NewCrossOriginProtection().Handler(mux))))
}

func (a *App) Start(ctx context.Context, port string) error {
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           a.Handler(),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}

	if a.events != nil {
		srv.RegisterOnShutdown(a.events.Close)
	}

	errs := make(chan error, 1)
	go func() { errs <- srv.ListenAndServe() }()

	select {
	case err := <-errs:
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		return err
	}
	if err := <-errs; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
