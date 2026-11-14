package api

import (
	"net/http"

	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"github.com/luizgustavojunqueira/blink/internal/models"
)

func (a *API) GetAgents(w http.ResponseWriter, r *http.Request) {
	agents, err := a.agentService.GetAgents(r.Context())
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusOK, agents)
}

func (a *API) CreateAgent(w http.ResponseWriter, r *http.Request) {
	var req models.CreateAgentRequest
	if !decode(w, r, &req) {
		return
	}

	agent, err := a.agentService.CreateAgent(r.Context(), req)
	if err != nil {
		apperr.Respond(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, agent)
}

func (a *API) DeleteAgent(w http.ResponseWriter, r *http.Request) {
	if err := a.agentService.DeleteAgent(r.Context(), r.PathValue("guid")); err != nil {
		apperr.Respond(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
