package main

import (
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"sort"
	"sync"
	"time"
)

// Packet ids of the F1 game's UDP telemetry that a result needs.
const (
	headerSize           = 29
	packetSession        = 1
	packetLapData        = 2
	packetEvent          = 3
	packetParticipants   = 4
	packetClassification = 8
	packetHistory        = 11
)

// How long to keep collecting after the result arrived (late history packets), and how long
// to wait for a result after "session ended" before sending the last positions instead.
var (
	settleAfterResult   = 3 * time.Second
	waitAfterSessionEnd = 8 * time.Second
)

var sessionLabels = map[int]string{
	1: "Training 1", 2: "Training 2", 3: "Training 3", 4: "Kurzes Training",
	5: "Qualifying 1", 6: "Qualifying 2", 7: "Qualifying 3", 8: "Kurzes Qualifying", 9: "One-Shot-Qualifying",
	10: "Sprint-Shootout 1", 11: "Sprint-Shootout 2", 12: "Sprint-Shootout 3", 13: "Kurzer Sprint-Shootout", 14: "One-Shot-Sprint-Shootout",
	15: "Rennen", 16: "Rennen 2", 17: "Rennen 3", 18: "Zeitfahren",
}

var trackNames = map[int]string{
	0: "Melbourne", 2: "Shanghai", 3: "Bahrain", 4: "Barcelona", 5: "Monaco", 6: "Montreal", 7: "Silverstone",
	9: "Hungaroring", 10: "Spa", 11: "Monza", 12: "Singapur", 13: "Suzuka", 14: "Abu Dhabi", 15: "Austin",
	16: "São Paulo", 17: "Spielberg", 19: "Mexiko-Stadt", 20: "Baku", 26: "Zandvoort", 27: "Imola", 29: "Jeddah",
	30: "Miami", 31: "Las Vegas", 32: "Losail", 39: "Silverstone (rückwärts)", 40: "Spielberg (rückwärts)",
	41: "Zandvoort (rückwärts)", 42: "Madrid",
}

// Participant layout per UDP format: entry size and offsets of the flags the UI shows.
type participantLayout struct {
	size, showOnlineNames, telemetry, maxCars int
}

var participantLayouts = map[int]participantLayout{
	2025: {size: 57, telemetry: 39, showOnlineNames: 40, maxCars: 22},
	2026: {size: 60, telemetry: 42, showOnlineNames: 43, maxCars: 24},
}

// Bundle is what the app receives: the last packet of each kind, base64.
type Bundle struct {
	Recorder   string        `json:"recorder"`
	CapturedAt string        `json:"capturedAt"`
	Packets    BundlePackets `json:"packets"`
}

type BundlePackets struct {
	Session             string   `json:"session,omitempty"`
	Participants        string   `json:"participants,omitempty"`
	LapData             string   `json:"lapData,omitempty"`
	FinalClassification string   `json:"finalClassification,omitempty"`
	History             []string `json:"history,omitempty"`
}

type session struct {
	uid            uint64
	format         int
	latest         map[int][]byte
	history        map[int][]byte
	sessionType    int
	trackID        int
	cars           int
	firstSeen      time.Time
	lastSeen       time.Time
	resultAt       time.Time
	endedAt        time.Time
	done           bool
	showOnlineName int // -1 unknown, 0 off, 1 on (the recording player's setting)
	restricted     int // cars with restricted telemetry
}

// Finished is a session ready to send.
type Finished struct {
	UID         uint64
	SessionType int
	TrackID     int
	Label       string
	Track       string
	Cars        int
	Complete    bool
	Bundle      Bundle
}

// Live state for the window.
type LiveState struct {
	Packets         int64  `json:"packets"`
	LastPacketAt    string `json:"lastPacketAt,omitempty"`
	Format          int    `json:"format"`
	Unsupported     int    `json:"unsupportedFormat,omitempty"`
	Session         string `json:"session,omitempty"`
	Track           string `json:"track,omitempty"`
	Cars            int    `json:"cars"`
	ShowOnlineNames int    `json:"showOnlineNames"`
	Restricted      int    `json:"restricted"`
	// Address the game sends from (this PC or a console in the network).
	Source string `json:"source,omitempty"`
}

// Capture keeps the packets of the running sessions and decides when one is finished.
type Capture struct {
	mu          sync.Mutex
	sessions    map[uint64]*session
	version     string
	packets     int64
	lastPacket  time.Time
	lastFormat  int
	unsupported int
	current     uint64
	source      string
	now         func() time.Time
}

func NewCapture(version string) *Capture {
	return &Capture{sessions: map[uint64]*session{}, version: version, now: time.Now}
}

// Handle takes one UDP datagram from the game.
func (c *Capture) Handle(packet []byte) {
	if len(packet) < headerSize {
		return
	}
	format := int(binary.LittleEndian.Uint16(packet[0:2]))
	packetID := int(packet[6])
	uid := binary.LittleEndian.Uint64(packet[7:15])
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	c.packets++
	c.lastPacket = now
	c.lastFormat = format
	layout, supported := participantLayouts[format]
	if !supported {
		c.unsupported = format
		return
	}
	c.unsupported = 0
	if uid == 0 {
		return
	}
	s := c.sessions[uid]
	if s == nil {
		s = &session{uid: uid, format: format, latest: map[int][]byte{}, history: map[int][]byte{}, sessionType: -1, trackID: -1, firstSeen: now, showOnlineName: -1}
		c.sessions[uid] = s
	}
	s.lastSeen = now
	c.current = uid
	copyOf := func() []byte { return append([]byte(nil), packet...) }
	switch packetID {
	case packetSession:
		s.latest[packetID] = copyOf()
		if len(packet) > headerSize+7 {
			s.sessionType = int(packet[headerSize+6])
			s.trackID = int(int8(packet[headerSize+7]))
		}
	case packetLapData:
		s.latest[packetID] = copyOf()
	case packetParticipants:
		s.latest[packetID] = copyOf()
		if len(packet) > headerSize {
			s.cars = int(packet[headerSize])
			player := int(packet[27])
			restricted := 0
			for car := 0; car < s.cars && car < layout.maxCars; car++ {
				base := headerSize + 1 + car*layout.size
				if base+layout.size > len(packet) {
					break
				}
				if packet[base+layout.telemetry] == 0 && packet[base] == 0 {
					restricted++
				}
				if car == player {
					s.showOnlineName = int(packet[base+layout.showOnlineNames])
				}
			}
			s.restricted = restricted
		}
	case packetClassification:
		s.latest[packetID] = copyOf()
		if s.resultAt.IsZero() {
			s.resultAt = now
		}
	case packetHistory:
		if len(packet) > headerSize {
			s.history[int(packet[headerSize])] = copyOf()
		}
	case packetEvent:
		if len(packet) >= headerSize+4 && string(packet[headerSize:headerSize+4]) == "SEND" && s.endedAt.IsZero() {
			s.endedAt = now
		}
	}
}

// SetSource remembers where the game's packets come from (shown in the window).
func (c *Capture) SetSource(address string) {
	c.mu.Lock()
	c.source = address
	c.mu.Unlock()
}

// Due returns the sessions that are finished now (each only once).
func (c *Capture) Due() []Finished {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	var due []Finished
	for uid, s := range c.sessions {
		if s.done {
			// Forget sessions after an hour without packets.
			if now.Sub(s.lastSeen) > time.Hour {
				delete(c.sessions, uid)
			}
			continue
		}
		withResult := !s.resultAt.IsZero() && now.Sub(s.resultAt) >= settleAfterResult
		endedWithout := s.resultAt.IsZero() && !s.endedAt.IsZero() && now.Sub(s.endedAt) >= waitAfterSessionEnd && s.latest[packetLapData] != nil
		// A newer session started while this one had its result: send right away.
		replaced := !s.resultAt.IsZero() && c.current != uid
		if !withResult && !endedWithout && !replaced {
			if now.Sub(s.lastSeen) > 2*time.Hour {
				delete(c.sessions, uid)
			}
			continue
		}
		s.done = true
		if s.latest[packetParticipants] == nil {
			continue
		}
		due = append(due, c.finish(s))
	}
	sort.Slice(due, func(a, b int) bool { return due[a].UID < due[b].UID })
	return due
}

func (c *Capture) finish(s *session) Finished {
	encode := func(packet []byte) string {
		if packet == nil {
			return ""
		}
		return base64.StdEncoding.EncodeToString(packet)
	}
	cars := make([]int, 0, len(s.history))
	for car := range s.history {
		cars = append(cars, car)
	}
	sort.Ints(cars)
	history := make([]string, 0, len(cars))
	for _, car := range cars {
		history = append(history, encode(s.history[car]))
	}
	return Finished{
		UID:         s.uid,
		SessionType: s.sessionType,
		TrackID:     s.trackID,
		Label:       labelOf(s.sessionType),
		Track:       trackOf(s.trackID),
		Cars:        s.cars,
		Complete:    s.latest[packetClassification] != nil,
		Bundle: Bundle{
			Recorder:   "frl-recorder/" + c.version,
			CapturedAt: c.now().UTC().Format(time.RFC3339),
			Packets: BundlePackets{
				Session:             encode(s.latest[packetSession]),
				Participants:        encode(s.latest[packetParticipants]),
				LapData:             encode(s.latest[packetLapData]),
				FinalClassification: encode(s.latest[packetClassification]),
				History:             history,
			},
		},
	}
}

func (c *Capture) State() LiveState {
	c.mu.Lock()
	defer c.mu.Unlock()
	state := LiveState{Packets: c.packets, Format: c.lastFormat, Unsupported: c.unsupported, ShowOnlineNames: -1, Source: c.source}
	if !c.lastPacket.IsZero() {
		state.LastPacketAt = c.lastPacket.UTC().Format(time.RFC3339)
	}
	if s := c.sessions[c.current]; s != nil {
		state.Session = labelOf(s.sessionType)
		state.Track = trackOf(s.trackID)
		state.Cars = s.cars
		state.ShowOnlineNames = s.showOnlineName
		state.Restricted = s.restricted
	}
	return state
}

func labelOf(sessionType int) string {
	if label, ok := sessionLabels[sessionType]; ok {
		return label
	}
	return "Session"
}

func trackOf(trackID int) string {
	if name, ok := trackNames[trackID]; ok {
		return name
	}
	if trackID < 0 {
		return "Unbekannte Strecke"
	}
	return fmt.Sprintf("Strecke %d", trackID)
}

// Worth sending: qualifying, sprint shootout and races (no practice / time trial).
func wanted(sessionType int) bool {
	return sessionType >= 5 && sessionType <= 17
}
