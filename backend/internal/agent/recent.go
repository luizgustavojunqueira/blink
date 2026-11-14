package agent

import (
	"context"
	"strconv"
	"sync"
	"time"

	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

const (
	recentTTL  = 10 * time.Minute
	recentKeys = 4096
)

type recentEntry struct {
	item models.GetItemResponse
	at   time.Time
}

type recent struct {
	mu      sync.Mutex
	entries map[string]recentEntry
	now     func() time.Time
}

func newRecent() *recent {
	return &recent{entries: map[string]recentEntry{}, now: time.Now}
}

func requestKey(ctx context.Context, requestID *string) string {
	if requestID == nil || *requestID == "" {
		return ""
	}
	owner := ""
	if agent, ok := userctx.AgentOf(ctx); ok {
		owner = strconv.FormatInt(agent.ID, 10)
	} else if id, err := userctx.ID(ctx); err == nil {
		owner = "u" + strconv.FormatInt(id, 10)
	}
	return owner + ":" + *requestID
}

func (r *recent) get(key string) (models.GetItemResponse, bool) {
	if key == "" {
		return models.GetItemResponse{}, false
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	e, ok := r.entries[key]
	if !ok || r.now().Sub(e.at) > recentTTL {
		return models.GetItemResponse{}, false
	}
	return e.item, true
}

func (r *recent) put(key string, item models.GetItemResponse) {
	if key == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	now := r.now()
	if len(r.entries) >= recentKeys {
		for k, e := range r.entries {
			if now.Sub(e.at) > recentTTL {
				delete(r.entries, k)
			}
		}
	}
	if len(r.entries) >= recentKeys {
		var oldest string
		for k, e := range r.entries {
			if oldest == "" || e.at.Before(r.entries[oldest].at) {
				oldest = k
			}
		}
		delete(r.entries, oldest)
	}
	r.entries[key] = recentEntry{item: item, at: now}
}
