package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"github.com/luizgustavojunqueira/blink/internal/apperr"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/luizgustavojunqueira/blink/internal/db"
	"github.com/luizgustavojunqueira/blink/internal/models"
	"github.com/luizgustavojunqueira/blink/internal/userctx"
)

const tokenPrefix = "blk_"

var (
	ErrAgentNameTaken = apperr.New("agent_name_taken", "an agent with this name already exists")
	ErrAgentNotFound  = apperr.New("agent_not_found", "agent not found")
)

func init() {
	apperr.Register(http.StatusConflict, ErrAgentNameTaken, ErrUsernameTaken)
	apperr.Register(http.StatusNotFound, ErrAgentNotFound)
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func newToken() (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}

	return tokenPrefix + hex.EncodeToString(raw), nil
}

func toAgentResponse(agent db.Agent) models.GetAgentResponse {
	resp := models.GetAgentResponse{
		GUID:      agent.Guid,
		Name:      agent.Name,
		CreatedAt: agent.CreatedAt.UTC().Format(time.RFC3339),
	}

	if agent.LastUsedAt.Valid {
		lastUsed := agent.LastUsedAt.Time.UTC().Format(time.RFC3339)
		resp.LastUsedAt = &lastUsed
	}

	return resp
}

func (s *Service) CreateAgent(ctx context.Context, req models.CreateAgentRequest) (*models.CreateAgentResponse, error) {
	token, err := newToken()
	if err != nil {
		return nil, err
	}

	agent, err := s.repo.CreateAgent(ctx, db.CreateAgentParams{
		Guid:      uuid.New().String(),
		Name:      strings.TrimSpace(req.Name),
		TokenHash: hashToken(token),
	})
	if err != nil {
		if msg := err.Error(); strings.Contains(msg, "UNIQUE constraint failed") && strings.Contains(msg, "agents.name") {
			return nil, ErrAgentNameTaken
		}
		return nil, err
	}

	return &models.CreateAgentResponse{GetAgentResponse: toAgentResponse(agent), Token: token}, nil
}

func (s *Service) GetAgents(ctx context.Context) ([]models.GetAgentResponse, error) {
	agents, err := s.repo.ListAgents(ctx)
	if err != nil {
		return nil, err
	}

	resp := make([]models.GetAgentResponse, 0, len(agents))
	for _, agent := range agents {
		resp = append(resp, toAgentResponse(agent))
	}

	return resp, nil
}

func (s *Service) DeleteAgent(ctx context.Context, guid string) error {
	removed, err := s.repo.DeleteAgent(ctx, guid)
	if err != nil {
		return err
	}

	if removed == 0 {
		return ErrAgentNotFound
	}

	return nil
}

const touchEvery = time.Minute

func (s *Service) VerifyAgentToken(ctx context.Context, token string) (userctx.Agent, bool, error) {
	if !strings.HasPrefix(token, tokenPrefix) {
		return userctx.Agent{}, false, nil
	}

	row, err := s.repo.GetAgentByTokenHash(ctx, hashToken(token))
	if errors.Is(err, sql.ErrNoRows) {
		return userctx.Agent{}, false, nil
	}
	if err != nil {
		return userctx.Agent{}, false, err
	}
	if !row.UserID.Valid {
		return userctx.Agent{}, false, nil
	}

	if !row.LastUsedAt.Valid || time.Since(row.LastUsedAt.Time) >= touchEvery {
		if err := s.repo.TouchAgent(ctx, row.ID); err != nil {
			return userctx.Agent{}, false, err
		}
	}

	return userctx.Agent{UserID: row.UserID.Int64, ID: row.ID, Name: row.Name}, true, nil
}
