// Package api
package api

import (
	"context"

	"github.com/luizgustavojunqueira/blink/internal/models"
)

type ItemService interface {
	CreateItem(ctx context.Context, req models.CreateItemRequest) (*models.GetItemResponse, error)
	GetItems(ctx context.Context, req models.GetItemRequest) ([]models.GetItemResponse, error)
	UpdateItem(ctx context.Context, req models.UpdateItemRequest) (*models.GetItemResponse, error)
	GetTags(ctx context.Context) (*models.GetTagsResponse, error)
	BulkUpdateItem(ctx context.Context, req models.BulkUpdateItemRequest) ([]models.GetItemResponse, error)
	DeleteItems(ctx context.Context, req models.ItemGuidsRequest) error
	RestoreItems(ctx context.Context, req models.ItemGuidsRequest) ([]models.GetItemResponse, error)
	GetItemHistory(ctx context.Context, guid string, before *int64) ([]models.ItemHistoryEntry, error)
}

type AgentService interface {
	CreateAgent(ctx context.Context, req models.CreateAgentRequest) (*models.CreateAgentResponse, error)
	GetAgents(ctx context.Context) ([]models.GetAgentResponse, error)
	DeleteAgent(ctx context.Context, guid string) error
}

type Services interface {
	ItemService
	AgentService
}

type API struct {
	itemService  ItemService
	agentService AgentService
}

func NewAPI(svc Services) *API {
	return &API{itemService: svc, agentService: svc}
}
