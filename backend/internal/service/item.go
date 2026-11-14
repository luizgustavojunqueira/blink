package service

import (
	"context"
	"database/sql"
	"strings"

	"github.com/google/uuid"
	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/models"
)

var (
	ErrParentNotGroup = db.ErrParentNotGroup
	ErrMoveIntoItself = db.ErrMoveIntoItself
)

func (s *Service) UpdateItem(ctx context.Context, req models.UpdateItemRequest) (*models.GetItemResponse, error) {
	var tagsStr *string
	if req.Tags != nil {
		joined := strings.Join(*req.Tags, ",")
		tagsStr = &joined
	}

	item, err := s.repo.UpdateItem(ctx, db.UpdateItemParams{
		Guid:        req.GUID,
		Title:       pointerToNullString(req.Title),
		Description: pointerToNullString(req.Description),
		Status:      pointerToNullString(req.Status),
		Priority:    pointerToNullString(req.Priority),
		Tags:        pointerToNullString(tagsStr),
		DueDate:     optionalString(req.DueDate),
	})
	if err != nil {
		return nil, err
	}

	var parentGuid *string
	if item.ParentID.Valid {
		parent, err := s.repo.GetItem(ctx, item.ParentID.Int64)
		if err != nil {
			return nil, err
		}
		parentGuid = &parent.Guid
	}

	resp := toResponse(item, parentGuid)
	s.publishItems(ctx, []models.GetItemResponse{resp})
	return &resp, nil
}

func (s *Service) CreateItem(ctx context.Context, req models.CreateItemRequest) (*models.GetItemResponse, error) {
	var tagsStr *string
	if len(req.Tags) > 0 {
		joined := strings.Join(req.Tags, ",")
		tagsStr = &joined
	}

	parentId := sql.NullInt64{Valid: false}
	var parentGuid *string

	if req.ParentGUID != nil {
		parentItem, err := s.repo.GetItemByGuid(ctx, *req.ParentGUID)
		if err != nil {
			return nil, err
		}

		if parentItem.Type != string(models.Group) {
			return nil, ErrParentNotGroup
		}

		parentId.Int64 = parentItem.ID
		parentId.Valid = true
		parentGuid = &parentItem.Guid
	}

	item, err := s.repo.CreateItem(ctx, db.CreateItemParams{
		Guid:        uuid.New().String(),
		Title:       req.Title,
		Description: pointerToNullString(req.Description),
		Type:        string(req.Type),
		Status:      string(req.Status),
		Priority:    string(req.Priority),
		Tags:        pointerToNullString(tagsStr),
		ParentID:    parentId,
		DueDate:     pointerToNullString(req.DueDate),
	})
	if err != nil {
		return nil, err
	}

	resp := toResponse(item, parentGuid)
	s.publishItems(ctx, []models.GetItemResponse{resp})
	return &resp, nil
}

func (s *Service) GetItems(ctx context.Context, req models.GetItemRequest) ([]models.GetItemResponse, error) {
	var tags []string
	for _, tag := range req.Tags {
		tag := strings.Trim(tag, " ")
		tags = append(tags, tag)
	}

	filter := db.GetItemsFilter{
		Title:       req.Title,
		Description: req.Description,
		Priority:    toStringSlice(req.Priority),
		Status:      toStringSlice(req.Status),
		Type:        toStringSlice(req.Type),
		Tags:        tags,
		Order:       toDBOrders(models.ParseOrders(req.Order)),
		ParentID:    req.ParentID,
		Recursive:   req.Recursive,
		DueFrom:     req.DueFrom,
		DueTo:       req.DueTo,
	}

	if filter.Title != nil {
		title := strings.TrimSpace(*filter.Title)
		filter.Title = &title
	}

	if filter.Description != nil {
		desc := strings.TrimSpace(*filter.Description)
		filter.Description = &desc
	}

	items, err := s.repo.GetItemsDynamic(ctx, filter)
	if err != nil {
		return nil, err
	}

	return toResponses(items), nil
}

func (s *Service) GetTags(ctx context.Context) (*models.GetTagsResponse, error) {
	tags, err := s.repo.GetTags(ctx)
	if err != nil {
		return nil, err
	}

	result := &models.GetTagsResponse{
		Tags: tags,
	}

	return result, nil
}

func (s *Service) BulkUpdateItem(ctx context.Context, req models.BulkUpdateItemRequest) ([]models.GetItemResponse, error) {
	var tagsStr *string
	if req.Tags != nil {
		joined := strings.Join(*req.Tags, ",")
		tagsStr = &joined
	}

	updateItems, err := s.repo.BulkUpdateItems(ctx, db.BulkUpdateItemsParams{
		Guids:       req.GUIDS,
		Title:       req.Title,
		Description: req.Description,
		Status:      pointerToString(req.Status),
		Priority:    pointerToString(req.Priority),
		Tags:        tagsStr,
		ParentGuid:  req.ParentGUID,
		DueDate:     req.DueDate,
	})
	if err != nil {
		return nil, err
	}

	resp := toResponses(updateItems)
	s.publishItems(ctx, resp)
	return resp, nil
}

func (s *Service) DeleteItems(ctx context.Context, req models.ItemGuidsRequest) error {
	if err := s.repo.DeleteItems(ctx, req.GUIDS); err != nil {
		return err
	}
	s.publish(ctx, req.GUIDS, nil)
	return nil
}

func (s *Service) RestoreItems(ctx context.Context, req models.ItemGuidsRequest) ([]models.GetItemResponse, error) {
	items, err := s.repo.RestoreItems(ctx, req.GUIDS)
	if err != nil {
		return nil, err
	}

	resp := toResponses(items)
	s.publishItems(ctx, resp)
	return resp, nil
}

func (s *Service) GetItemHistory(ctx context.Context, guid string, before *int64) ([]models.ItemHistoryEntry, error) {
	if _, err := s.repo.GetItemByGuid(ctx, guid); err != nil {
		return nil, err
	}

	rows, err := s.repo.ListItemHistory(ctx, guid, before)
	if err != nil {
		return nil, err
	}

	entries := make([]models.ItemHistoryEntry, 0, len(rows))

	for _, row := range rows {
		entries = append(entries, models.ItemHistoryEntry{
			ID:       row.ID,
			At:       row.At,
			Actor:    nullStringToPointer(row.Actor),
			Agent:    nullStringToPointer(row.AgentName),
			Field:    row.Field,
			OldValue: nullStringToPointer(row.OldValue),
			NewValue: nullStringToPointer(row.NewValue),
		})
	}

	return entries, nil
}

func optionalString(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}

func toResponse(item db.Item, parentGuid *string) models.GetItemResponse {
	return models.GetItemResponse{
		GUID:        item.Guid,
		Title:       item.Title,
		Description: nullStringToPointer(item.Description),
		Type:        models.ItemType(item.Type),
		Status:      models.ItemStatus(item.Status),
		Priority:    models.ItemPriority(item.Priority),
		Tags:        tagsToStringSlice(item.Tags),
		DueDate:     nullStringToPointer(item.DueDate),
		ParentGUID:  parentGuid,
	}
}

func toResponses(items []db.ItemWithParent) []models.GetItemResponse {
	resp := make([]models.GetItemResponse, 0, len(items))
	for _, item := range items {
		resp = append(resp, toResponse(item.Item, nullStringToPointer(item.ParentGuid)))
	}
	return resp
}
