package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Client talks to the FRL app.
type Client struct {
	BaseURL string
	HTTP    *http.Client
}

type AppAnswer struct {
	OK            bool   `json:"ok"`
	Stored        bool   `json:"stored"`
	Message       string `json:"message"`
	Warning       string `json:"warning"`
	Name          string `json:"name"`
	Device        string `json:"device"`
	LatestVersion string `json:"latestVersion"`
}

// ErrKey: the app does not accept the key (no retry).
var ErrKey = errors.New("key")

func (c *Client) do(ctx context.Context, method, path, key string, body []byte) (AppAnswer, int, error) {
	var answer AppAnswer
	request, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(c.BaseURL, "/")+path, bytes.NewReader(body))
	if err != nil {
		return answer, 0, err
	}
	request.Header.Set("Authorization", "Bearer "+key)
	request.Header.Set("User-Agent", "frl-recorder")
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	response, err := c.HTTP.Do(request)
	if err != nil {
		return answer, 0, err
	}
	defer response.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(response.Body, 64<<10))
	_ = json.Unmarshal(raw, &answer)
	if response.StatusCode == http.StatusUnauthorized {
		if answer.Message == "" {
			answer.Message = "Schlüssel ungültig oder gesperrt."
		}
		return answer, response.StatusCode, ErrKey
	}
	if response.StatusCode >= 300 {
		if answer.Message == "" {
			answer.Message = fmt.Sprintf("Die App antwortet mit Fehler %d.", response.StatusCode)
		}
		return answer, response.StatusCode, errors.New(answer.Message)
	}
	return answer, response.StatusCode, nil
}

// Ping checks the key and returns who it belongs to.
func (c *Client) Ping(ctx context.Context, key string) (AppAnswer, error) {
	answer, _, err := c.do(ctx, http.MethodGet, "/api/recorder/ping", key, nil)
	return answer, err
}

// Upload sends a finished session; network errors and 5xx are tried again a few times.
func (c *Client) Upload(ctx context.Context, key string, bundle Bundle) (AppAnswer, error) {
	body, err := json.Marshal(bundle)
	if err != nil {
		return AppAnswer{}, err
	}
	var answer AppAnswer
	for attempt := 0; attempt < 4; attempt++ {
		var status int
		answer, status, err = c.do(ctx, http.MethodPost, "/api/recorder/upload", key, body)
		if err == nil || errors.Is(err, ErrKey) || (status >= 400 && status < 500 && status != http.StatusTooManyRequests) {
			return answer, err
		}
		select {
		case <-ctx.Done():
			return answer, ctx.Err()
		case <-time.After(time.Duration(5*(attempt+1)) * time.Second):
		}
	}
	return answer, err
}
