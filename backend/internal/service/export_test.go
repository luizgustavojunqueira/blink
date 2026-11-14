package service

import "time"

func SetClock(s *AuthService, now func() time.Time) { s.now = now }
