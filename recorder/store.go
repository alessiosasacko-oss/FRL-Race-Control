package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Recording is one finished session on disk (kept so it can be sent again).
type Recording struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Track    string `json:"track"`
	Cars     int    `json:"cars"`
	Complete bool   `json:"complete"`
	At       string `json:"at"`
	// sending | sent | error | key | skipped
	Status  string `json:"status"`
	Message string `json:"message,omitempty"`
	Warning string `json:"warning,omitempty"`
}

type recordingFile struct {
	Meta   Recording `json:"meta"`
	Bundle Bundle    `json:"bundle"`
}

type Store struct {
	mu   sync.Mutex
	dir  string
	list []Recording
}

func OpenStore(dir string) (*Store, error) {
	store := &Store{dir: dir}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return store, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return store, err
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			continue
		}
		var file recordingFile
		if json.Unmarshal(raw, &file) == nil && file.Meta.ID != "" {
			if file.Meta.Status == "sending" {
				file.Meta.Status = "error"
				file.Meta.Message = "Recorder wurde beim Senden beendet."
			}
			store.list = append(store.list, file.Meta)
		}
	}
	store.sortList()
	return store, nil
}

func (s *Store) sortList() {
	sort.Slice(s.list, func(a, b int) bool { return s.list[a].At > s.list[b].At })
}

// Add saves a finished session and returns its entry.
func (s *Store) Add(finished Finished, at time.Time) (Recording, error) {
	recording := Recording{
		ID:       fmt.Sprintf("%s-%d-%d", at.UTC().Format("20060102-150405"), finished.SessionType, finished.UID%100000),
		Label:    finished.Label,
		Track:    finished.Track,
		Cars:     finished.Cars,
		Complete: finished.Complete,
		At:       at.UTC().Format(time.RFC3339),
		Status:   "sending",
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.write(recordingFile{Meta: recording, Bundle: finished.Bundle}); err != nil {
		return recording, err
	}
	s.list = append(s.list, recording)
	s.sortList()
	return recording, nil
}

func (s *Store) path(id string) string {
	return filepath.Join(s.dir, filepath.Base(id)+".json")
}

func (s *Store) write(file recordingFile) error {
	raw, err := json.Marshal(file)
	if err != nil {
		return err
	}
	return os.WriteFile(s.path(file.Meta.ID), raw, 0o600)
}

// SetStatus updates an entry (also on disk).
func (s *Store) SetStatus(id, status, message, warning string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for index := range s.list {
		if s.list[index].ID != id {
			continue
		}
		s.list[index].Status = status
		s.list[index].Message = message
		s.list[index].Warning = warning
		if raw, err := os.ReadFile(s.path(id)); err == nil {
			var file recordingFile
			if json.Unmarshal(raw, &file) == nil {
				file.Meta = s.list[index]
				_ = s.write(file)
			}
		}
	}
}

// Bundle reads the packets of an entry again (for "Erneut senden").
func (s *Store) Bundle(id string) (Bundle, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := os.ReadFile(s.path(id))
	if err != nil {
		return Bundle{}, false
	}
	var file recordingFile
	if json.Unmarshal(raw, &file) != nil {
		return Bundle{}, false
	}
	return file.Bundle, true
}

func (s *Store) List(limit int) []Recording {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.list) < limit {
		limit = len(s.list)
	}
	return append([]Recording(nil), s.list[:limit]...)
}

// Unsent entries (no key yet, or the upload failed).
func (s *Store) Pending() []Recording {
	s.mu.Lock()
	defer s.mu.Unlock()
	var pending []Recording
	for _, recording := range s.list {
		if recording.Status == "key" || recording.Status == "error" {
			pending = append(pending, recording)
		}
	}
	return pending
}
