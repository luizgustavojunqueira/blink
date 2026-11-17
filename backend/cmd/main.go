package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/luizgustavojunqueira/blink/internal/agent"
	"github.com/luizgustavojunqueira/blink/internal/api"
	"github.com/luizgustavojunqueira/blink/internal/app"
	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/events"
	"github.com/luizgustavojunqueira/blink/internal/service"
)

func main() {
	if err := run(); err != nil {
		log.Fatalf("fatal error: %v", err)
	}
}

func run() error {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}
	dbPath := os.Getenv("DB_PATH")
	if dbPath == "" {
		dbPath = "data/blink.db"
	}

	conn, err := db.Open(dbPath)
	if err != nil {
		return err
	}
	defer func() {
		if cerr := conn.Close(); cerr != nil {
			log.Printf("failed to close DB connection: %v", cerr)
		}
	}()

	if err := db.Migrate(conn); err != nil {
		return err
	}
	log.Println("Migrations applied successfully!")

	repo := db.NewRepository(conn)
	hub := events.NewHub()
	svc := service.NewService(repo).WithEvents(hub)
	myAPI := api.NewAPI(svc)

	authSvc, err := service.NewAuthService(repo)
	if err != nil {
		return err
	}
	authAPI := api.NewAuthAPI(authSvc, api.AuthConfig{
		TrustProxy:    os.Getenv("TRUST_PROXY") == "true",
		SecureCookies: os.Getenv("COOKIE_SECURE") == "true",
	})

	application := app.New(myAPI, authAPI, agent.NewHandler(svc, svc)).WithEvents(hub)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	return application.Start(ctx, port)
}
