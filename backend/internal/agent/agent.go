// Package agent
package agent

import (
	"context"
	"errors"
	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"net/http"
	"strconv"

	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
	"github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type ItemService interface {
	GetItems(ctx context.Context, req models.GetItemRequest) ([]models.GetItemResponse, error)
	CreateItem(ctx context.Context, req models.CreateItemRequest) (*models.GetItemResponse, error)
	UpdateItem(ctx context.Context, req models.UpdateItemRequest) (*models.GetItemResponse, error)
	BulkUpdateItem(ctx context.Context, req models.BulkUpdateItemRequest) ([]models.GetItemResponse, error)
	DeleteItems(ctx context.Context, req models.ItemGuidsRequest) error
	RestoreItems(ctx context.Context, req models.ItemGuidsRequest) ([]models.GetItemResponse, error)
	GetItemHistory(ctx context.Context, guid string, before *int64) ([]models.ItemHistoryEntry, error)
	GetTags(ctx context.Context) (*models.GetTagsResponse, error)
}

const (
	defaultListLimit = 200
	maxListLimit     = 2000
)

type listProjectsInput struct {
	ProjectID *string `json:"project_id,omitempty" jsonschema:"guid of a project to list the projects inside it; omit for top-level projects"`
}

type listTasksInput struct {
	ProjectID *string               `json:"project_id,omitempty" jsonschema:"guid of the project; only its direct tasks are returned; omit for the Inbox (tasks outside any project)"`
	Limit     *int                  `json:"limit,omitempty" jsonschema:"most tasks to return; defaults to 200, at most 2000"`
	Status    []models.ItemStatus   `json:"status,omitempty" jsonschema:"TODO, IN_PROGRESS, DONE, CANCELED or ARCHIVED; defaults to TODO"`
	Priority  []models.ItemPriority `json:"priority,omitempty" jsonschema:"LOW, NORMAL, HIGH or URGENT"`
	Tags      []string              `json:"tags,omitempty" jsonschema:"only tasks having these tags"`
	Order     []string              `json:"order,omitempty" jsonschema:"title, created, updated, status, priority or due; prefix with - for descending; defaults to priority"`
}

type createTaskInput struct {
	ProjectID   *string              `json:"project_id,omitempty" jsonschema:"guid of the project the task belongs to; omit to create it in the Inbox"`
	RequestID   *string              `json:"request_id,omitempty" jsonschema:"any unique string; retrying with the same request_id returns the task created the first time instead of a duplicate"`
	Title       string               `json:"title" jsonschema:"title of the task"`
	Description *string              `json:"description,omitempty" jsonschema:"markdown notes"`
	Priority    *models.ItemPriority `json:"priority,omitempty" jsonschema:"LOW, NORMAL, HIGH or URGENT; defaults to NORMAL"`
	Status      *models.ItemStatus   `json:"status,omitempty" jsonschema:"TODO, IN_PROGRESS, DONE, CANCELED or ARCHIVED; defaults to TODO"`
	Tags        []string             `json:"tags,omitempty"`
	DueDate     *string              `json:"due_date,omitempty" jsonschema:"YYYY-MM-DD"`
}

type updateItemInput struct {
	GUID        string               `json:"guid" jsonschema:"guid of the task or project to update"`
	Status      *models.ItemStatus   `json:"status,omitempty" jsonschema:"TODO, IN_PROGRESS, DONE, CANCELED or ARCHIVED"`
	Priority    *models.ItemPriority `json:"priority,omitempty" jsonschema:"LOW, NORMAL, HIGH or URGENT"`
	Title       *string              `json:"title,omitempty"`
	Description *string              `json:"description,omitempty" jsonschema:"markdown notes; replaces the current description"`
	Tags        *[]string            `json:"tags,omitempty" jsonschema:"replaces the current tags; an empty list clears them"`
	DueDate     *string              `json:"due_date,omitempty" jsonschema:"YYYY-MM-DD; an empty string clears it"`
}

type itemsOutput struct {
	Items []models.GetItemResponse `json:"items"`
	More  bool                     `json:"more,omitempty"`
}

type updateItemsInput struct {
	GUIDs    []string             `json:"guids" jsonschema:"guids of the tasks or projects to update"`
	Status   *models.ItemStatus   `json:"status,omitempty" jsonschema:"TODO, IN_PROGRESS, DONE, CANCELED or ARCHIVED"`
	Priority *models.ItemPriority `json:"priority,omitempty" jsonschema:"LOW, NORMAL, HIGH or URGENT"`
	Tags     *[]string            `json:"tags,omitempty" jsonschema:"replaces the tags of every item; an empty list clears them"`
	DueDate  *string              `json:"due_date,omitempty" jsonschema:"YYYY-MM-DD; an empty string clears it"`
}

type moveItemsInput struct {
	GUIDs     []string `json:"guids" jsonschema:"guids of the tasks or projects to move"`
	ProjectID string   `json:"project_id" jsonschema:"guid of the project to move them into"`
}

type guidsInput struct {
	GUIDs []string `json:"guids" jsonschema:"guids of the tasks or projects"`
}

type historyInput struct {
	GUID   string `json:"guid" jsonschema:"guid of the task or project"`
	Before *int64 `json:"before,omitempty" jsonschema:"only entries older than this entry id, to page back"`
}

type historyOutput struct {
	Entries []models.ItemHistoryEntry `json:"entries"`
}

type tagsOutput struct {
	Tags []string `json:"tags"`
}

type emptyInput struct{}

type doneOutput struct {
	Count int `json:"count"`
}

type itemOutput struct {
	Item models.GetItemResponse `json:"item"`
}

const agentInfoKey = "agent"

type TokenVerifier interface {
	VerifyAgentToken(ctx context.Context, token string) (userctx.Agent, bool, error)
}

func NewHandler(svc ItemService, tokens TokenVerifier) http.Handler {
	server := newServer(svc)

	handler := mcp.NewStreamableHTTPHandler(
		func(*http.Request) *mcp.Server { return server },
		&mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true},
	)

	verify := func(ctx context.Context, got string, _ *http.Request) (*auth.TokenInfo, error) {
		agent, valid, err := tokens.VerifyAgentToken(ctx, got)
		if err != nil {
			return nil, err
		}
		if !valid {
			return nil, auth.ErrInvalidToken
		}
		return &auth.TokenInfo{UserID: strconv.FormatInt(agent.UserID, 10), Extra: map[string]any{agentInfoKey: agent}}, nil
	}

	withUser := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		info := auth.TokenInfoFromContext(r.Context())
		if info == nil {
			apperr.Write(w, http.StatusUnauthorized, apperr.ErrUnauthorized)
			return
		}
		agent, ok := info.Extra[agentInfoKey].(userctx.Agent)
		if !ok {
			apperr.Write(w, http.StatusUnauthorized, apperr.ErrUnauthorized)
			return
		}
		handler.ServeHTTP(w, r.WithContext(userctx.WithAgent(r.Context(), agent)))
	})

	return auth.RequireBearerToken(verify, &auth.RequireBearerTokenOptions{AllowMissingExpiration: true})(withUser)
}

func newServer(svc ItemService) *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "blink"}, nil)
	created := newRecent()

	mcp.AddTool(server, &mcp.Tool{
		Name:        "list_projects",
		Description: "List projects (groups). Returns top-level projects, or the projects inside project_id.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in listProjectsInput) (*mcp.CallToolResult, itemsOutput, error) {
		return list(ctx, svc, models.GetItemRequest{
			ParentID: in.ProjectID,
			Type:     []models.ItemType{models.Group},
		})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "list_tasks",
		Description: "List the tasks of a project, most urgent first. Defaults to tasks with status TODO.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in listTasksInput) (*mcp.CallToolResult, itemsOutput, error) {
		status := in.Status
		if len(status) == 0 {
			status = []models.ItemStatus{models.ToDo}
		}
		order := in.Order
		if len(order) == 0 {
			order = []string{"priority"}
		}
		limit := defaultListLimit
		if in.Limit != nil {
			limit = min(max(*in.Limit, 1), maxListLimit)
		}
		res, out, err := list(ctx, svc, models.GetItemRequest{
			ParentID: project(in.ProjectID),
			Type:     []models.ItemType{models.Task},
			Status:   status,
			Priority: in.Priority,
			Tags:     in.Tags,
			Order:    order,
		})
		if len(out.Items) > limit {
			out.Items, out.More = out.Items[:limit], true
		}
		return res, out, err
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "create_task",
		Description: "Create a task inside a project, or in the Inbox when project_id is omitted.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in createTaskInput) (*mcp.CallToolResult, itemOutput, error) {
		key := requestKey(ctx, in.RequestID)
		if item, ok := created.get(key); ok {
			return nil, itemOutput{Item: item}, nil
		}

		req := models.CreateItemRequest{
			ParentGUID:  in.ProjectID,
			Title:       in.Title,
			Description: in.Description,
			Type:        models.Task,
			Status:      models.ToDo,
			Priority:    models.Normal,
			Tags:        in.Tags,
			DueDate:     in.DueDate,
		}
		if in.Status != nil {
			req.Status = *in.Status
		}
		if in.Priority != nil {
			req.Priority = *in.Priority
		}
		if err := req.Validate(); err != nil {
			return nil, itemOutput{}, err
		}

		item, err := svc.CreateItem(ctx, req)
		if err != nil {
			return nil, itemOutput{}, public(err)
		}
		created.put(key, *item)
		return nil, itemOutput{Item: *item}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "update_item",
		Description: "Update a task or project, e.g. set its status to IN_PROGRESS when starting it and DONE when finished. Only the given fields change.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in updateItemInput) (*mcp.CallToolResult, itemOutput, error) {
		if in.Status == nil && in.Priority == nil && in.Title == nil && in.Description == nil && in.Tags == nil && in.DueDate == nil {
			return nil, itemOutput{}, errors.New("nothing to update")
		}

		req := models.UpdateItemRequest{
			GUID:        in.GUID,
			Title:       in.Title,
			Description: in.Description,
			Status:      in.Status,
			Priority:    in.Priority,
			Tags:        in.Tags,
			DueDate:     in.DueDate,
		}
		if err := req.Validate(); err != nil {
			return nil, itemOutput{}, err
		}

		item, err := svc.UpdateItem(ctx, req)
		if err != nil {
			return nil, itemOutput{}, public(err)
		}
		return nil, itemOutput{Item: *item}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "update_items",
		Description: "Set the same fields on many tasks or projects at once. Only the given fields change.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in updateItemsInput) (*mcp.CallToolResult, itemsOutput, error) {
		if in.Status == nil && in.Priority == nil && in.Tags == nil && in.DueDate == nil {
			return nil, itemsOutput{}, errors.New("nothing to update")
		}
		return bulk(ctx, svc, models.BulkUpdateItemRequest{GUIDS: in.GUIDs, Status: in.Status, Priority: in.Priority, Tags: in.Tags, DueDate: in.DueDate})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "move_items",
		Description: "Move tasks or projects into a project.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in moveItemsInput) (*mcp.CallToolResult, itemsOutput, error) {
		if in.ProjectID == "" {
			return nil, itemsOutput{}, models.ErrParentIDEmpty
		}
		return bulk(ctx, svc, models.BulkUpdateItemRequest{GUIDS: in.GUIDs, ParentGUID: &in.ProjectID})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "delete_items",
		Description: "Move tasks or projects to the trash, projects with everything inside them. restore_items undoes it.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in guidsInput) (*mcp.CallToolResult, doneOutput, error) {
		req := models.ItemGuidsRequest{GUIDS: in.GUIDs}
		if err := req.Validate(); err != nil {
			return nil, doneOutput{}, err
		}
		if err := svc.DeleteItems(ctx, req); err != nil {
			return nil, doneOutput{}, public(err)
		}
		return nil, doneOutput{Count: len(in.GUIDs)}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "restore_items",
		Description: "Bring deleted tasks or projects back from the trash.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in guidsInput) (*mcp.CallToolResult, itemsOutput, error) {
		req := models.ItemGuidsRequest{GUIDS: in.GUIDs}
		if err := req.Validate(); err != nil {
			return nil, itemsOutput{}, err
		}
		items, err := svc.RestoreItems(ctx, req)
		if err != nil {
			return nil, itemsOutput{}, public(err)
		}
		return nil, itemsOutput{Items: items}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_history",
		Description: "List the changes made to a task or project, newest first, with who made each one.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in historyInput) (*mcp.CallToolResult, historyOutput, error) {
		entries, err := svc.GetItemHistory(ctx, in.GUID, in.Before)
		if err != nil {
			return nil, historyOutput{}, public(err)
		}
		return nil, historyOutput{Entries: entries}, nil
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "list_tags",
		Description: "List every tag in use.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ emptyInput) (*mcp.CallToolResult, tagsOutput, error) {
		tags, err := svc.GetTags(ctx)
		if err != nil {
			return nil, tagsOutput{}, public(err)
		}
		return nil, tagsOutput{Tags: tags.Tags}, nil
	})

	return server
}

func project(id *string) *string {
	if id == nil || *id == "" {
		return nil
	}
	return id
}

func bulk(ctx context.Context, svc ItemService, req models.BulkUpdateItemRequest) (*mcp.CallToolResult, itemsOutput, error) {
	if err := req.Validate(); err != nil {
		return nil, itemsOutput{}, err
	}
	items, err := svc.BulkUpdateItem(ctx, req)
	if err != nil {
		return nil, itemsOutput{}, public(err)
	}
	return nil, itemsOutput{Items: items}, nil
}

func list(ctx context.Context, svc ItemService, req models.GetItemRequest) (*mcp.CallToolResult, itemsOutput, error) {
	if err := req.Validate(); err != nil {
		return nil, itemsOutput{}, err
	}

	items, err := svc.GetItems(ctx, req)
	if err != nil {
		return nil, itemsOutput{}, public(err)
	}

	return nil, itemsOutput{Items: items}, nil
}

func public(err error) error {
	_, coded := apperr.Public(err)
	return coded
}
