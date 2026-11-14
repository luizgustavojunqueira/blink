package agent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type fakeService struct {
	created  []models.CreateItemRequest
	updated  []models.UpdateItemRequest
	bulk     []models.BulkUpdateItemRequest
	deleted  [][]string
	restored [][]string
	listed   []models.GetItemRequest
	listedAs []int64
	items    []models.GetItemResponse
}

func (f *fakeService) GetItems(ctx context.Context, req models.GetItemRequest) ([]models.GetItemResponse, error) {
	id, _ := userctx.ID(ctx)
	f.listedAs = append(f.listedAs, id)
	f.listed = append(f.listed, req)
	return f.items, nil
}

func (f *fakeService) BulkUpdateItem(_ context.Context, req models.BulkUpdateItemRequest) ([]models.GetItemResponse, error) {
	f.bulk = append(f.bulk, req)
	return nil, nil
}

func (f *fakeService) DeleteItems(_ context.Context, req models.ItemGuidsRequest) error {
	f.deleted = append(f.deleted, req.GUIDS)
	return nil
}

func (f *fakeService) RestoreItems(_ context.Context, req models.ItemGuidsRequest) ([]models.GetItemResponse, error) {
	f.restored = append(f.restored, req.GUIDS)
	return nil, nil
}

func (f *fakeService) GetItemHistory(_ context.Context, _ string, _ *int64) ([]models.ItemHistoryEntry, error) {
	return []models.ItemHistoryEntry{{ID: 1, Field: "created"}}, nil
}

func (f *fakeService) GetTags(context.Context) (*models.GetTagsResponse, error) {
	return &models.GetTagsResponse{Tags: []string{"a"}}, nil
}

func (f *fakeService) CreateItem(_ context.Context, req models.CreateItemRequest) (*models.GetItemResponse, error) {
	f.created = append(f.created, req)
	return &models.GetItemResponse{GUID: "new", Title: req.Title, Type: req.Type, Status: req.Status, Priority: req.Priority}, nil
}

func (f *fakeService) UpdateItem(_ context.Context, req models.UpdateItemRequest) (*models.GetItemResponse, error) {
	f.updated = append(f.updated, req)
	return &models.GetItemResponse{GUID: req.GUID, Title: "t", Type: models.Task, Status: models.Done, Priority: models.Normal}, nil
}

func call(t *testing.T, svc *fakeService, tool string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	return connect(t, svc)(tool, args)
}

func connect(t *testing.T, svc *fakeService) func(string, map[string]any) *mcp.CallToolResult {
	t.Helper()
	ctx := context.Background()
	serverT, clientT := mcp.NewInMemoryTransports()

	if _, err := newServer(svc).Connect(ctx, serverT, nil); err != nil {
		t.Fatal(err)
	}
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil).Connect(ctx, clientT, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })

	return func(tool string, args map[string]any) *mcp.CallToolResult {
		t.Helper()
		res, err := session.CallTool(ctx, &mcp.CallToolParams{Name: tool, Arguments: args})
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
}

func TestCreateTask_DefaultsToATodoNormalTaskInTheProject(t *testing.T) {
	svc := &fakeService{}

	res := call(t, svc, "create_task", map[string]any{"project_id": "p1", "title": "Write docs"})

	if res.IsError || len(svc.created) != 1 {
		t.Fatalf("expected one created task, got error=%v created=%d", res.IsError, len(svc.created))
	}
	got := svc.created[0]
	if *got.ParentGUID != "p1" || got.Type != models.Task || got.Status != models.ToDo || got.Priority != models.Normal {
		t.Fatalf("unexpected request: %+v", got)
	}
}

func TestCreateTask_RejectsInvalidInputWithoutCreating(t *testing.T) {
	cases := map[string]map[string]any{
		"empty title":      {"project_id": "p1", "title": ""},
		"invalid priority": {"project_id": "p1", "title": "x", "priority": "SOMEDAY"},
		"empty project":    {"project_id": "", "title": "x"},
	}

	for name, args := range cases {
		t.Run(name, func(t *testing.T) {
			svc := &fakeService{}
			if res := call(t, svc, "create_task", args); !res.IsError || len(svc.created) != 0 {
				t.Fatalf("expected an error and nothing created, got error=%v created=%d", res.IsError, len(svc.created))
			}
		})
	}
}

func TestUpdateItem_SendsOnlyTheGivenFields(t *testing.T) {
	svc := &fakeService{}

	res := call(t, svc, "update_item", map[string]any{"guid": "g1", "status": "DONE"})

	if res.IsError || len(svc.updated) != 1 {
		t.Fatalf("expected one update, got error=%v updated=%d", res.IsError, len(svc.updated))
	}
	got := svc.updated[0]
	if got.GUID != "g1" || got.Status == nil || *got.Status != models.Done {
		t.Fatalf("unexpected request: %+v", got)
	}
	if got.Title != nil || got.Description != nil || got.Priority != nil || got.Tags != nil {
		t.Fatalf("expected untouched fields to stay nil: %+v", got)
	}
}

func TestUpdateItem_RejectsInvalidInputWithoutUpdating(t *testing.T) {
	cases := map[string]map[string]any{
		"nothing to update": {"guid": "g1"},
		"invalid status":    {"guid": "g1", "status": "FINISHED"},
		"empty title":       {"guid": "g1", "title": ""},
		"missing guid":      {"guid": "", "status": "DONE"},
	}

	for name, args := range cases {
		t.Run(name, func(t *testing.T) {
			svc := &fakeService{}
			if res := call(t, svc, "update_item", args); !res.IsError || len(svc.updated) != 0 {
				t.Fatalf("expected an error and nothing updated, got error=%v updated=%d", res.IsError, len(svc.updated))
			}
		})
	}
}

type fakeVerifier struct {
	valid string
	err   error
}

func (f fakeVerifier) VerifyAgentToken(_ context.Context, token string) (userctx.Agent, bool, error) {
	return userctx.Agent{UserID: 1, ID: 1, Name: "fake"}, token == f.valid, f.err
}

func TestHandler_RequiresAValidAgentToken(t *testing.T) {
	handler := NewHandler(&fakeService{}, fakeVerifier{valid: "blk_good"})

	cases := []struct {
		name   string
		header string
		want   int
	}{
		{"no token", "", http.StatusUnauthorized},
		{"a revoked or unknown token", "Bearer blk_bad", http.StatusUnauthorized},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader("{}"))
			if tc.header != "" {
				req.Header.Set("Authorization", tc.header)
			}
			rec := httptest.NewRecorder()

			handler.ServeHTTP(rec, req)

			if rec.Code != tc.want {
				t.Errorf("expected %d, got %d", tc.want, rec.Code)
			}
		})
	}

	t.Run("a valid token gets past the auth", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader("{}"))
		req.Header.Set("Authorization", "Bearer blk_good")
		rec := httptest.NewRecorder()

		handler.ServeHTTP(rec, req)

		if rec.Code == http.StatusUnauthorized {
			t.Errorf("expected the valid token to be accepted, got %d", rec.Code)
		}
	})
}

func TestHandler_ToolsRunAsTheTokenOwner(t *testing.T) {
	svc := &fakeService{}
	handler := NewHandler(svc, fakeVerifier{valid: "blk_good"})

	body := `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_projects","arguments":{}}}`
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer blk_good")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if len(svc.listedAs) != 1 || svc.listedAs[0] != 1 {
		t.Fatalf("expected the tool to run as user 1, got %v (status %d: %s)", svc.listedAs, rec.Code, rec.Body.String())
	}
}

func TestInboxIsReachable(t *testing.T) {
	svc := &fakeService{}

	if res := call(t, svc, "list_tasks", map[string]any{}); res.IsError || len(svc.listed) != 1 || svc.listed[0].ParentID != nil {
		t.Fatalf("expected list_tasks without a project to list the Inbox, got error=%v %+v", res.IsError, svc.listed)
	}
	if res := call(t, svc, "create_task", map[string]any{"title": "loose"}); res.IsError || len(svc.created) != 1 || svc.created[0].ParentGUID != nil {
		t.Fatalf("expected create_task without a project to create in the Inbox, got error=%v %+v", res.IsError, svc.created)
	}
}

func TestListTasks_Limit(t *testing.T) {
	svc := &fakeService{}
	for i := range 5 {
		svc.items = append(svc.items, models.GetItemResponse{GUID: strings.Repeat("x", i+1)})
	}

	res := call(t, svc, "list_tasks", map[string]any{"limit": 2})
	out, _ := res.StructuredContent.(map[string]any)
	if res.IsError || len(out["items"].([]any)) != 2 || out["more"] != true {
		t.Fatalf("expected 2 items and more=true, got %+v", out)
	}
}

func TestCreateTask_RetriesWithTheSameRequestIDDontDuplicate(t *testing.T) {
	svc := &fakeService{}
	tool := connect(t, svc)

	args := map[string]any{"project_id": "p1", "title": "once", "request_id": "r-1"}
	tool("create_task", args)
	tool("create_task", args)
	if len(svc.created) != 1 {
		t.Fatalf("expected one task for a retried request, got %d", len(svc.created))
	}

	tool("create_task", map[string]any{"project_id": "p1", "title": "once", "request_id": "r-2"})
	tool("create_task", map[string]any{"project_id": "p1", "title": "no key"})
	tool("create_task", map[string]any{"project_id": "p1", "title": "no key"})
	if len(svc.created) != 4 {
		t.Fatalf("expected other keys and keyless calls to create, got %d", len(svc.created))
	}
}

func TestBulkTools(t *testing.T) {
	svc := &fakeService{}
	tool := connect(t, svc)

	if res := tool("update_items", map[string]any{"guids": []string{"a", "b"}, "status": "DONE"}); res.IsError || len(svc.bulk) != 1 || *svc.bulk[0].Status != models.Done {
		t.Fatalf("update_items: error=%v %+v", res.IsError, svc.bulk)
	}
	if res := tool("update_items", map[string]any{"guids": []string{"a"}}); !res.IsError {
		t.Error("expected update_items with no fields to fail")
	}
	if res := tool("move_items", map[string]any{"guids": []string{"a"}, "project_id": "p2"}); res.IsError || *svc.bulk[1].ParentGUID != "p2" {
		t.Fatalf("move_items: error=%v %+v", res.IsError, svc.bulk)
	}
	if res := tool("move_items", map[string]any{"guids": []string{"a"}, "project_id": ""}); !res.IsError {
		t.Error("expected moving to the Inbox to fail")
	}
	if res := tool("delete_items", map[string]any{"guids": []string{"a"}}); res.IsError || len(svc.deleted) != 1 {
		t.Fatalf("delete_items: error=%v", res.IsError)
	}
	if res := tool("restore_items", map[string]any{"guids": []string{"a"}}); res.IsError || len(svc.restored) != 1 {
		t.Fatalf("restore_items: error=%v", res.IsError)
	}
	if res := tool("delete_items", map[string]any{"guids": []string{}}); !res.IsError {
		t.Error("expected delete_items without guids to fail")
	}
	if res := tool("get_history", map[string]any{"guid": "a"}); res.IsError {
		t.Error("get_history failed")
	}
	if res := tool("list_tags", map[string]any{}); res.IsError {
		t.Error("list_tags failed")
	}
}
