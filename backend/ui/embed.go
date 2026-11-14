// Package ui embeds the frontend build output into the Go binary.
package ui

import (
	"embed"
	"io/fs"
	"net/http"
	"os"
	"strings"
)

//go:embed dist/*
var Assets embed.FS

func SPAHandler() http.Handler {
	dist, _ := fs.Sub(Assets, "dist")
	files := http.FileServer(&spaFileSystem{root: http.FS(dist)})

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

type spaFileSystem struct {
	root http.FileSystem
}

func (s *spaFileSystem) Open(name string) (http.File, error) {
	f, err := s.root.Open(name)
	if os.IsNotExist(err) {
		return s.root.Open("index.html")
	}
	if err != nil || name == "/" {
		return f, err
	}

	if info, statErr := f.Stat(); statErr == nil && info.IsDir() {
		_ = f.Close()
		return s.root.Open("index.html")
	}
	return f, nil
}
