package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"github.com/luizgustavojunqueira/blink/internal/models"
)

func (a *API) GetTags(w http.ResponseWriter, r *http.Request) {
	tags, err := a.itemService.GetTags(r.Context())
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, tags)
}

func (a *API) BulkUpdateItem(w http.ResponseWriter, r *http.Request) {
	var req models.BulkUpdateItemRequest
	if !decode(w, r, &req) {
		return
	}

	items, err := a.itemService.BulkUpdateItem(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, items)
}

func (a *API) DeleteItems(w http.ResponseWriter, r *http.Request) {
	var req models.ItemGuidsRequest
	if !decode(w, r, &req) {
		return
	}

	if err := a.itemService.DeleteItems(r.Context(), req); err != nil {
		apperr.Respond(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (a *API) RestoreItems(w http.ResponseWriter, r *http.Request) {
	var req models.ItemGuidsRequest
	if !decode(w, r, &req) {
		return
	}

	restored, err := a.itemService.RestoreItems(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, restored)
}

func (a *API) UpdateItem(w http.ResponseWriter, r *http.Request) {
	var req models.UpdateItemRequest
	if !decode(w, r, &req) {
		return
	}

	item, err := a.itemService.UpdateItem(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, item)
}

func (a *API) CreateItem(w http.ResponseWriter, r *http.Request) {
	var req models.CreateItemRequest
	if !decode(w, r, &req) {
		return
	}

	item, err := a.itemService.CreateItem(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, item)
}

func (a *API) GetItems(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()

	req := models.GetItemRequest{
		Title:       parseQueryValue[string](query.Get("title")),
		Description: parseQueryValue[string](query.Get("description")),
		Status:      toUpperCase(parseQueryList[models.ItemStatus](query["status"])),
		Priority:    toUpperCase(parseQueryList[models.ItemPriority](query["priority"])),
		Type:        toUpperCase(parseQueryList[models.ItemType](query["type"])),
		Tags:        parseQueryList[string](query["tags"]),
		Order:       parseQueryList[string](query["order"]),
		ParentID:    parseQueryValue[string](query.Get("parent_id")),
		Recursive:   query.Get("recursive") == "true",
		DueFrom:     parseQueryValue[string](query.Get("due_from")),
		DueTo:       parseQueryValue[string](query.Get("due_to")),
	}

	if err := req.Validate(); err != nil {
		apperr.Write(w, http.StatusBadRequest, err)
		return
	}

	items, err := a.itemService.GetItems(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, items)
}

func toUpperCase[T ~string](s []T) []T {
	res := make([]T, len(s))
	for i, v := range s {
		res[i] = T(strings.ToUpper(string(v)))
	}

	return res
}

func parseQueryList[T ~string](values []string) []T {
	if len(values) == 0 {
		return nil
	}
	result := make([]T, 0, len(values))
	for _, v := range values {
		result = append(result, T(v))
	}
	return result
}

func parseQueryValue[T ~string](val string) *T {
	if val == "" {
		return nil
	}
	v := T(val)
	return &v
}

func (a *API) GetItemHistory(w http.ResponseWriter, r *http.Request) {
	var before *int64
	if raw := r.URL.Query().Get("before"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			apperr.Respond(w, models.ErrInvalidCursor)
			return
		}
		before = &id
	}

	history, err := a.itemService.GetItemHistory(r.Context(), r.PathValue("guid"), before)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, history)
}
