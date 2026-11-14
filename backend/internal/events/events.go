// Package events
package events

import "sync"

const buffer = 64

type Event struct {
	Origin  string   `json:"origin"`
	Guids   []string `json:"guids"`
	Parents []string `json:"parents"`
}

type Hub struct {
	mu     sync.Mutex
	subs   map[int64]map[chan Event]struct{}
	closed bool
}

func NewHub() *Hub {
	return &Hub{subs: map[int64]map[chan Event]struct{}{}}
}

func (h *Hub) Subscribe(userID int64) (<-chan Event, func()) {
	h.mu.Lock()
	defer h.mu.Unlock()

	ch := make(chan Event, buffer)
	if h.closed {
		close(ch)
		return ch, func() {}
	}
	if h.subs[userID] == nil {
		h.subs[userID] = map[chan Event]struct{}{}
	}
	h.subs[userID][ch] = struct{}{}

	return ch, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.drop(userID, ch)
	}
}

func (h *Hub) Publish(userID int64, e Event) {
	h.mu.Lock()
	defer h.mu.Unlock()

	for ch := range h.subs[userID] {
		select {
		case ch <- e:
		default:
			h.drop(userID, ch)
		}
	}
}

func (h *Hub) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()

	h.closed = true
	for userID, chans := range h.subs {
		for ch := range chans {
			h.drop(userID, ch)
		}
	}
}

func (h *Hub) drop(userID int64, ch chan Event) {
	chans := h.subs[userID]
	if _, ok := chans[ch]; !ok {
		return
	}
	delete(chans, ch)
	close(ch)
	if len(chans) == 0 {
		delete(h.subs, userID)
	}
}
