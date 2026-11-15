// Package service
package service

import (
	"context"
	"database/sql"
	"strings"

	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/events"
	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

type Repository interface {
	CreateItem(ctx context.Context, arg db.CreateItemParams) (db.Item, error)
	UpdateItem(ctx context.Context, arg db.UpdateItemParams) (db.ItemWithParent, error)
	GetItemsDynamic(ctx context.Context, filter db.GetItemsFilter) ([]db.ItemWithParent, error)
	GetTags(ctx context.Context) ([]string, error)
	GetItemByGuid(ctx context.Context, guid string) (db.Item, error)
	GetItem(ctx context.Context, id int64) (db.Item, error)
	BulkUpdateItems(ctx context.Context, arg db.BulkUpdateItemsParams) ([]db.ItemWithParent, error)
	CreateAgent(ctx context.Context, arg db.CreateAgentParams) (db.Agent, error)
	ListAgents(ctx context.Context) ([]db.Agent, error)
	DeleteAgent(ctx context.Context, guid string) (int64, error)
	GetAgentByTokenHash(ctx context.Context, tokenHash string) (db.GetAgentByTokenHashRow, error)
	TouchAgent(ctx context.Context, id int64) error
	DeleteItems(ctx context.Context, guids []string) error
	RestoreItems(ctx context.Context, guids []string) ([]db.ItemWithParent, error)
	ListItemHistory(ctx context.Context, guid string, before *int64) ([]db.ListItemHistoryRow, error)
}

type Service struct {
	repo   Repository
	events *events.Hub
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) WithEvents(hub *events.Hub) *Service {
	s.events = hub
	return s
}

func (s *Service) publish(ctx context.Context, guids, parents []string) {
	if s.events == nil || len(guids) == 0 {
		return
	}
	userID, err := userctx.ID(ctx)
	if err != nil {
		return
	}
	s.events.Publish(userID, events.Event{Origin: userctx.Origin(ctx), Guids: guids, Parents: parents})
}

func (s *Service) publishItems(ctx context.Context, items []models.GetItemResponse) {
	guids := make([]string, 0, len(items))
	parents := make([]string, 0, len(items))
	seen := make(map[string]struct{}, len(items))
	for _, item := range items {
		guids = append(guids, item.GUID)
		parent := ""
		if item.ParentGUID != nil {
			parent = *item.ParentGUID
		}
		if _, ok := seen[parent]; !ok {
			seen[parent] = struct{}{}
			parents = append(parents, parent)
		}
	}
	s.publish(ctx, guids, parents)
}

func nullStringToPointer(ns sql.NullString) *string {
	if !ns.Valid {
		return nil
	}
	return &ns.String
}

func pointerToNullString[T ~string](s *T) sql.NullString {
	if s != nil {
		return sql.NullString{String: string(*s), Valid: true}
	}
	return sql.NullString{}
}

func pointerToString[T ~string](s *T) *string {
	if s == nil {
		return nil
	}
	str := string(*s)
	return &str
}

func toStringSlice[T ~string](items []T) []string {
	if items == nil {
		return nil
	}
	result := make([]string, len(items))
	for i, v := range items {
		result[i] = string(v)
	}
	return result
}

func toDBOrders(orders []models.OrderBy) []db.OrderBy {
	if orders == nil {
		return nil
	}
	result := make([]db.OrderBy, 0, len(orders))
	for _, o := range orders {
		result = append(result, db.OrderBy{Field: string(o.Field), Desc: o.Desc})
	}
	return result
}

func tagsToStringSlice(csvTags sql.NullString) []string {
	var tags []string
	if csvTags.Valid && csvTags.String != "" {
		tags = strings.Split(csvTags.String, ",")
	} else {
		tags = []string{}
	}
	return tags
}
