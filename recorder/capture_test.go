package main

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func packet(format uint16, id byte, uid uint64, size int) []byte {
	p := make([]byte, size)
	binary.LittleEndian.PutUint16(p[0:2], format)
	p[2] = 25
	p[6] = id
	binary.LittleEndian.PutUint64(p[7:15], uid)
	p[27] = 0
	return p
}

func participants(format uint16, uid uint64, cars int, showOnline byte) []byte {
	layout := participantLayouts[int(format)]
	p := packet(format, packetParticipants, uid, headerSize+1+layout.maxCars*layout.size)
	p[headerSize] = byte(cars)
	for car := 0; car < cars; car++ {
		base := headerSize + 1 + car*layout.size
		p[base+layout.telemetry] = 1
		p[base+layout.showOnlineNames] = showOnline
	}
	return p
}

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time      { return c.t }
func (c *fakeClock) add(d time.Duration) { c.t = c.t.Add(d) }

func TestRaceIsSentAfterTheResult(t *testing.T) {
	clock := &fakeClock{t: time.Date(2026, 12, 21, 20, 0, 0, 0, time.UTC)}
	capture := NewCapture("test")
	capture.now = clock.now
	const uid = 987654321
	session := packet(2026, packetSession, uid, 926)
	session[headerSize+6] = 15
	session[headerSize+7] = 14
	capture.Handle(session)
	capture.Handle(participants(2026, uid, 20, 1))
	capture.Handle(packet(2026, packetLapData, uid, 1399))
	for car := 0; car < 20; car++ {
		history := packet(2026, packetHistory, uid, 1460)
		history[headerSize] = byte(car)
		capture.Handle(history)
	}
	if due := capture.Due(); len(due) != 0 {
		t.Fatalf("nothing is due before the result, got %d", len(due))
	}
	state := capture.State()
	if state.Session != "Rennen" || state.Track != "Abu Dhabi" || state.Cars != 20 || state.ShowOnlineNames != 1 || state.Restricted != 0 {
		t.Fatalf("unexpected live state %+v", state)
	}
	capture.Handle(packet(2026, packetClassification, uid, 1134))
	clock.add(2 * time.Second)
	if due := capture.Due(); len(due) != 0 {
		t.Fatal("waits a moment for late packets")
	}
	clock.add(2 * time.Second)
	due := capture.Due()
	if len(due) != 1 || !due[0].Complete || due[0].Label != "Rennen" || len(due[0].Bundle.Packets.History) != 20 {
		t.Fatalf("unexpected finished session %+v", due)
	}
	raw, _ := base64.StdEncoding.DecodeString(due[0].Bundle.Packets.FinalClassification)
	if len(raw) != 1134 {
		t.Fatalf("classification packet size %d", len(raw))
	}
	if len(capture.Due()) != 0 {
		t.Fatal("a session is sent only once")
	}
}

func TestSessionEndWithoutResultSendsLastPositions(t *testing.T) {
	clock := &fakeClock{t: time.Now()}
	capture := NewCapture("test")
	capture.now = clock.now
	const uid = 42
	session := packet(2025, packetSession, uid, 753)
	session[headerSize+6] = 9
	capture.Handle(session)
	capture.Handle(participants(2025, uid, 18, 0))
	capture.Handle(packet(2025, packetLapData, uid, 1285))
	end := packet(2025, packetEvent, uid, 45)
	copy(end[headerSize:], "SEND")
	capture.Handle(end)
	clock.add(9 * time.Second)
	due := capture.Due()
	if len(due) != 1 || due[0].Complete || due[0].Label != "One-Shot-Qualifying" {
		t.Fatalf("unexpected %+v", due)
	}
	if capture.State().ShowOnlineNames != 0 {
		t.Fatal("online names off must show")
	}
}

func TestUnsupportedFormatIsReported(t *testing.T) {
	capture := NewCapture("test")
	capture.Handle(packet(2024, packetParticipants, 1, 1350))
	if capture.State().Unsupported != 2024 {
		t.Fatal("format 2024 must be reported")
	}
	if !wanted(15) || wanted(1) || wanted(18) {
		t.Fatal("only qualifying and races are sent")
	}
}

func TestUploadSendsKeyAndRetriesServerErrors(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("Authorization") != "Bearer frlr_test" || r.URL.Path != "/api/recorder/upload" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		body, _ := io.ReadAll(r.Body)
		var bundle Bundle
		if json.Unmarshal(body, &bundle) != nil || bundle.Recorder != "frl-recorder/test" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if calls == 1 {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		_, _ = w.Write([]byte(`{"ok":true,"stored":true,"message":"Rennen Abu Dhabi gespeichert (20 Fahrer)."}`))
	}))
	defer server.Close()
	client := &Client{BaseURL: server.URL, HTTP: server.Client()}
	answer, err := client.Upload(context.Background(), "frlr_test", Bundle{Recorder: "frl-recorder/test"})
	if err != nil || !answer.Stored || calls != 2 {
		t.Fatalf("answer %+v err %v calls %d", answer, err, calls)
	}
	if _, err := client.Upload(context.Background(), "frlr_wrong", Bundle{Recorder: "frl-recorder/test"}); err != ErrKey {
		t.Fatalf("wrong key must give ErrKey, got %v", err)
	}
}
