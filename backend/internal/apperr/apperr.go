package apperr

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
)

type Error struct {
	Code    string
	Message string
}

func (e *Error) Error() string { return e.Message }

func New(code, message string) *Error {
	return &Error{Code: code, Message: message}
}

var (
	ErrBadRequest   = New("bad_request", "Failed to decode request body")
	ErrUnauthorized = New("unauthorized", "unauthorized")
	ErrInternal     = New("internal", "internal error")
	ErrRateLimited  = New("rate_limited", "too many attempts, try again later")
	ErrNotFound     = New("not_found", "not found")
	ErrTooLarge     = New("too_large", "request body too large")
)

var statusByCode = map[string]int{
	ErrUnauthorized.Code: http.StatusUnauthorized,
	ErrRateLimited.Code:  http.StatusTooManyRequests,
	ErrNotFound.Code:     http.StatusNotFound,
	ErrTooLarge.Code:     http.StatusRequestEntityTooLarge,
	ErrInternal.Code:     http.StatusInternalServerError,
}

func Register(status int, errs ...*Error) {
	for _, e := range errs {
		statusByCode[e.Code] = status
	}
}

type Response struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func CodeOf(err error) string {
	var coded *Error
	if errors.As(err, &coded) {
		return coded.Code
	}
	return ErrInternal.Code
}

func Public(err error) (int, *Error) {
	var tooLarge *http.MaxBytesError
	var coded *Error
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return http.StatusNotFound, ErrNotFound
	case errors.As(err, &tooLarge):
		return http.StatusRequestEntityTooLarge, ErrTooLarge
	case errors.As(err, &coded):
		if status, ok := statusByCode[coded.Code]; ok {
			return status, coded
		}
		return http.StatusBadRequest, coded
	default:
		log.Printf("internal error: %v", err)
		return http.StatusInternalServerError, ErrInternal
	}
}

func Respond(w http.ResponseWriter, err error) {
	status, public := Public(err)
	Write(w, status, public)
}

func Write(w http.ResponseWriter, status int, err error) {
	h := w.Header()
	h.Del("Content-Length")
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(Response{Code: CodeOf(err), Message: err.Error()})
}
