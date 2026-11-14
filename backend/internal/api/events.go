package api

import (
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"github.com/luizgustavojunqueira/blink/internal/events"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

const (
	ClientHeader   = "X-Blink-Client"
	eventHeartbeat = 25 * time.Second
)

func Events(hub *events.Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, err := userctx.ID(r.Context())
		if err != nil {
			apperr.Respond(w, apperr.ErrUnauthorized)
			return
		}

		rc := http.NewResponseController(w)
		if err := rc.SetWriteDeadline(time.Time{}); err != nil {
			log.Printf("events: clear write deadline: %v", err)
		}

		stream, stop := hub.Subscribe(userID)
		defer stop()

		h := w.Header()
		h.Set("Content-Type", "text/event-stream")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Accel-Buffering", "no")
		w.WriteHeader(http.StatusOK)
		if _, err := w.Write([]byte(": ready\n\n")); err != nil || rc.Flush() != nil {
			return
		}

		heartbeat := time.NewTicker(eventHeartbeat)
		defer heartbeat.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-heartbeat.C:
				if _, err := w.Write([]byte(": ping\n\n")); err != nil || rc.Flush() != nil {
					return
				}
			case e, ok := <-stream:
				if !ok {
					return
				}
				raw, err := json.Marshal(e)
				if err != nil {
					log.Printf("events: encode: %v", err)
					continue
				}
				if _, err := w.Write(append(append([]byte("data: "), raw...), '\n', '\n')); err != nil || rc.Flush() != nil {
					return
				}
			}
		}
	}
}
