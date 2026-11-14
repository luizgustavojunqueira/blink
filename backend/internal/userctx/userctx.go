// Package userctx
package userctx

import (
	"context"
	"errors"
)

var ErrNoUser = errors.New("no authenticated user")

type key struct{}

type agentKey struct{}

type originKey struct{}

type Agent struct {
	UserID int64
	ID     int64
	Name   string
}

func With(ctx context.Context, userID int64) context.Context {
	return context.WithValue(ctx, key{}, userID)
}

func WithAgent(ctx context.Context, agent Agent) context.Context {
	return context.WithValue(With(ctx, agent.UserID), agentKey{}, agent)
}

func ID(ctx context.Context) (int64, error) {
	id, ok := ctx.Value(key{}).(int64)
	if !ok {
		return 0, ErrNoUser
	}
	return id, nil
}

func WithOrigin(ctx context.Context, origin string) context.Context {
	return context.WithValue(ctx, originKey{}, origin)
}

func Origin(ctx context.Context) string {
	if origin, ok := ctx.Value(originKey{}).(string); ok {
		return origin
	}
	if agent, ok := AgentOf(ctx); ok {
		return "agent:" + agent.Name
	}
	return ""
}

func AgentOf(ctx context.Context) (Agent, bool) {
	agent, ok := ctx.Value(agentKey{}).(Agent)
	return agent, ok
}
