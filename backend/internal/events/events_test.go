package events_test

import (
	"testing"

	"github.com/luizgustavojunqueira/blink/internal/events"
)

func TestHub_DeliversOnlyToTheSameUser(t *testing.T) {
	hub := events.NewHub()
	mine, stopMine := hub.Subscribe(1)
	defer stopMine()
	theirs, stopTheirs := hub.Subscribe(2)
	defer stopTheirs()

	hub.Publish(1, events.Event{Guids: []string{"a"}})

	if got := <-mine; got.Guids[0] != "a" {
		t.Errorf("unexpected %+v", got)
	}
	select {
	case e := <-theirs:
		t.Errorf("another user got %+v", e)
	default:
	}
}

func TestHub_SlowSubscribersAreDropped(t *testing.T) {
	hub := events.NewHub()
	ch, stop := hub.Subscribe(1)
	defer stop()

	for range 100 {
		hub.Publish(1, events.Event{})
	}

	n := 0
	for range ch {
		n++
	}
	if n == 0 || n >= 100 {
		t.Errorf("expected the buffer to fill and the stream to close, read %d", n)
	}
}

func TestHub_CloseEndsEveryStream(t *testing.T) {
	hub := events.NewHub()
	ch, stop := hub.Subscribe(1)
	hub.Close()
	stop()

	if _, ok := <-ch; ok {
		t.Error("expected the stream to be closed")
	}
	late, _ := hub.Subscribe(1)
	if _, ok := <-late; ok {
		t.Error("expected subscribing after close to give a closed stream")
	}
}
