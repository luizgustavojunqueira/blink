package api

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"github.com/luizgustavojunqueira/blink/internal/apperr"
)

type validator interface {
	Validate() error
}

func decode(w http.ResponseWriter, r *http.Request, v validator) bool {
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			apperr.Respond(w, err)
		} else {
			apperr.Write(w, http.StatusBadRequest, apperr.ErrBadRequest)
		}
		return false
	}

	if err := v.Validate(); err != nil {
		apperr.Write(w, http.StatusBadRequest, err)
		return false
	}

	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("failed to encode response: %v", err)
	}
}
