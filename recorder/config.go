package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Config is kept in the user's config folder (frl-recorder/config.json).
type Config struct {
	Key     string `json:"key,omitempty"`
	Forward string `json:"forward,omitempty"`
}

type ConfigStore struct {
	mu   sync.Mutex
	path string
	data Config
}

func configDir() string {
	dir, err := os.UserConfigDir()
	if err != nil || dir == "" {
		dir = "."
	}
	return filepath.Join(dir, "frl-recorder")
}

func LoadConfig(dir string) (*ConfigStore, error) {
	store := &ConfigStore{path: filepath.Join(dir, "config.json")}
	raw, err := os.ReadFile(store.path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return store, nil
		}
		return store, err
	}
	if err := json.Unmarshal(raw, &store.data); err != nil {
		return store, err
	}
	return store, nil
}

func (s *ConfigStore) Get() Config {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.data
}

func (s *ConfigStore) Update(change func(*Config)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	change(&s.data)
	s.data.Key = strings.TrimSpace(s.data.Key)
	s.data.Forward = strings.TrimSpace(s.data.Forward)
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	// Only the user may read the key.
	return os.WriteFile(s.path, raw, 0o600)
}
