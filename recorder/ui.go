package main

import (
	_ "embed"
	"encoding/json"
	"net"
	"net/http"
	"strings"
)

//go:embed index.html
var indexHTML []byte

//go:embed logo.png
var logoPNG []byte

type uiState struct {
	Version       string      `json:"version"`
	LatestVersion string      `json:"latestVersion,omitempty"`
	AppURL        string      `json:"appUrl"`
	Port          int         `json:"port"`
	IPs           []string    `json:"ips"`
	Listening     bool        `json:"listening"`
	ListenError   string      `json:"listenError,omitempty"`
	KeySet        bool        `json:"keySet"`
	Account       string      `json:"account,omitempty"`
	Device        string      `json:"device,omitempty"`
	AccountError  string      `json:"accountError,omitempty"`
	Forward       string      `json:"forward,omitempty"`
	Live          LiveState   `json:"live"`
	Recordings    []Recording `json:"recordings"`
}

// routes: the small window. Changes need the X-FRL-Recorder header (a web page elsewhere
// cannot send it without permission) and a local Host (no DNS rebinding).
func (a *App) routes(listen string) http.Handler {
	loopbackOnly := strings.HasPrefix(listen, "127.") || strings.HasPrefix(listen, "localhost")
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:")
		w.Header().Set("X-Frame-Options", "DENY")
		_, _ = w.Write(indexHTML)
	})
	mux.HandleFunc("/logo.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "max-age=86400")
		_, _ = w.Write(logoPNG)
	})
	// Opens the app's recorder page in the normal browser (links do not leave the app window).
	mux.HandleFunc("/api/open", a.guard(func(w http.ResponseWriter, r *http.Request) {
		openBrowser(strings.TrimRight(a.appURL, "/") + "/recorder")
		writeJSON(w, http.StatusOK, a.state())
	}))
	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, a.state())
	})
	mux.HandleFunc("/api/key", a.guard(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Key string `json:"key"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Ungültige Eingabe."})
			return
		}
		key := strings.TrimSpace(body.Key)
		if key != "" && !strings.HasPrefix(key, "frlr_") {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Das ist kein Recorder-Schlüssel (beginnt mit frlr_)."})
			return
		}
		if err := a.config.Update(func(c *Config) { c.Key = key }); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Konnte nicht gespeichert werden: " + err.Error()})
			return
		}
		a.setAccount(AppAnswer{}, "")
		a.checkAccount(a.ctx)
		writeJSON(w, http.StatusOK, a.state())
	}))
	mux.HandleFunc("/api/forward", a.guard(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Forward string `json:"forward"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Ungültige Eingabe."})
			return
		}
		if problem := a.setForward(body.Forward); problem != "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": problem})
			return
		}
		_ = a.config.Update(func(c *Config) { c.Forward = body.Forward })
		writeJSON(w, http.StatusOK, a.state())
	}))
	mux.HandleFunc("/api/send", a.guard(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Ungültige Eingabe."})
			return
		}
		bundle, ok := a.store.Bundle(body.ID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"message": "Aufnahme nicht gefunden."})
			return
		}
		a.store.SetStatus(body.ID, "sending", "", "")
		go a.send(a.ctx, body.ID, bundle)
		writeJSON(w, http.StatusOK, a.state())
	}))
	return hostCheck(mux, loopbackOnly)
}

func (a *App) guard(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("X-FRL-Recorder") != "1" {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Nicht erlaubt."})
			return
		}
		next(w, r)
	}
}

func hostCheck(next http.Handler, loopbackOnly bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if loopbackOnly && host != "127.0.0.1" && host != "localhost" && host != "[::1]" && host != "::1" {
			http.Error(w, "Nicht erlaubt.", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) state() uiState {
	config := a.config.Get()
	a.mu.Lock()
	state := uiState{
		Version:       version,
		LatestVersion: a.account.LatestVersion,
		AppURL:        a.appURL,
		Port:          a.port,
		Listening:     a.listening,
		ListenError:   a.listenError,
		KeySet:        config.Key != "",
		Account:       a.account.Name,
		Device:        a.account.Device,
		AccountError:  a.accountErr,
		Forward:       a.forwardTo,
	}
	a.mu.Unlock()
	state.IPs = localIPs()
	state.Live = a.capture.State()
	state.Recordings = a.store.List(30)
	if state.Recordings == nil {
		state.Recordings = []Recording{}
	}
	return state
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
