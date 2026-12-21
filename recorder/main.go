// FRL Recorder: receives the F1 game's UDP telemetry and sends every finished qualifying and
// race to the FRL Race Control app. A small window opens in the browser (http://127.0.0.1:20780).
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

var version = "dev"

type App struct {
	capture *Capture
	store   *Store
	config  *ConfigStore
	client  *Client
	port    int

	ctx    context.Context
	appURL string

	mu          sync.Mutex
	account     AppAnswer
	accountErr  string
	listening   bool
	listenError string
	forward     *net.UDPConn
	forwardTo   string
}

func main() {
	port := flag.Int("port", 20777, "UDP-Port, den das Spiel nutzt")
	ui := flag.String("ui", "127.0.0.1:20780", "Adresse der Oberfläche (0.0.0.0:20780 = im ganzen Netz, z. B. Raspberry Pi)")
	noBrowser := flag.Bool("no-browser", false, "Oberfläche nicht automatisch öffnen (ohne Fenster)")
	appURL := flag.String("app", "https://frl-race-control.vercel.app", "Adresse der FRL-App")
	dataDir := flag.String("data", configDir(), "Ordner für Einstellungen und Aufnahmen")
	key := flag.String("key", "", "Schlüssel aus der FRL-App setzen (sonst in der Oberfläche)")
	showVersion := flag.Bool("version", false, "Version anzeigen")
	flag.Parse()
	if *showVersion {
		fmt.Println("frl-recorder", version)
		return
	}

	log.SetFlags(log.Ltime)
	window := hasWindow && !*noBrowser
	if window {
		// The app has no console: the log goes to a file next to the settings.
		if err := os.MkdirAll(*dataDir, 0o700); err == nil {
			if file, err := os.OpenFile(filepath.Join(*dataDir, "recorder.log"), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600); err == nil {
				log.SetOutput(file)
				defer file.Close()
			}
		}
	}
	config, err := LoadConfig(*dataDir)
	if err != nil {
		log.Printf("Einstellungen nicht lesbar (%v) – starte ohne.", err)
	}
	if *key != "" {
		if err := config.Update(func(c *Config) { c.Key = *key }); err != nil {
			log.Printf("Schlüssel nicht gespeichert: %v", err)
		}
	}
	store, err := OpenStore(filepath.Join(*dataDir, "sessions"))
	if err != nil {
		log.Printf("Aufnahmen-Ordner nicht verfügbar: %v", err)
	}
	app := &App{
		capture: NewCapture(version),
		store:   store,
		config:  config,
		client:  &Client{BaseURL: *appURL, HTTP: &http.Client{Timeout: 30 * time.Second}},
		port:    *port,
		appURL:  *appURL,
	}
	app.setForward(config.Get().Forward)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	app.ctx = ctx

	go app.listenUDP(ctx)
	go app.finishLoop(ctx)
	go app.checkAccount(ctx)

	server := &http.Server{Addr: *ui, Handler: app.routes(*ui), ReadHeaderTimeout: 10 * time.Second}
	listener, err := net.Listen("tcp", *ui)
	if err != nil {
		if window {
			// Already running: show the running recorder instead of a second one.
			showWindow("http://" + strings.Replace(*ui, "0.0.0.0", "127.0.0.1", 1))
			return
		}
		log.Fatalf("Oberfläche kann %s nicht öffnen: %v (läuft der Recorder schon?)", *ui, err)
	}
	address := "http://" + strings.Replace(listener.Addr().String(), "0.0.0.0", "127.0.0.1", 1)
	fmt.Printf("\nFRL Recorder %s\n", version)
	fmt.Printf("Oberfläche: %s\n", address)
	fmt.Printf("Im Spiel: am selben PC nichts ändern; PS5/Xbox: „UDP Broadcast Mode“ auf On (oder IP %s, Port %d).\n", strings.Join(localIPs(), " / "), *port)
	fmt.Println("Fenster offen lassen, solange du fährst. Beenden mit Strg+C.")
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}()
	if window {
		// The window runs on the main thread; closing it ends the recorder.
		go func() {
			if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Print(err)
			}
		}()
		showWindow(address)
		stop()
		return
	}
	if !*noBrowser {
		openBrowser(address)
	}
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func (a *App) listenUDP(ctx context.Context) {
	for {
		conn, err := net.ListenUDP("udp", &net.UDPAddr{Port: a.port})
		if err != nil {
			a.mu.Lock()
			a.listening = false
			a.listenError = fmt.Sprintf("Port %d ist belegt – läuft noch ein anderes Telemetrie-Programm (z. B. RLT)? %v", a.port, err)
			a.mu.Unlock()
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
				continue
			}
		}
		a.mu.Lock()
		a.listening = true
		a.listenError = ""
		a.mu.Unlock()
		log.Printf("Wartet auf das Spiel (UDP-Port %d) …", a.port)
		go func() {
			<-ctx.Done()
			conn.Close()
		}()
		buffer := make([]byte, 4096)
		lastSource := ""
		for {
			n, from, err := conn.ReadFromUDP(buffer)
			if err != nil {
				if ctx.Err() != nil {
					return
				}
				continue
			}
			packet := buffer[:n]
			a.capture.Handle(packet)
			if from != nil && from.IP.String() != lastSource {
				lastSource = from.IP.String()
				a.capture.SetSource(lastSource)
			}
			a.mu.Lock()
			forward := a.forward
			a.mu.Unlock()
			if forward != nil {
				_, _ = forward.Write(packet)
			}
		}
	}
}

// setForward sends every packet on to another program as well (e.g. 127.0.0.1:20778 for RLT).
func (a *App) setForward(target string) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.forward != nil {
		a.forward.Close()
		a.forward = nil
	}
	a.forwardTo = ""
	target = strings.TrimSpace(target)
	if target == "" {
		return ""
	}
	address, err := net.ResolveUDPAddr("udp", target)
	if err != nil || address.Port == 0 || address.Port == a.port && (address.IP == nil || address.IP.IsLoopback() || address.IP.IsUnspecified()) {
		return "Weiterleitung ungültig – Format IP:Port, z. B. 127.0.0.1:20778."
	}
	conn, err := net.DialUDP("udp", nil, address)
	if err != nil {
		return "Weiterleitung nicht möglich: " + err.Error()
	}
	a.forward = conn
	a.forwardTo = target
	return ""
}

func (a *App) finishLoop(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		for _, finished := range a.capture.Due() {
			if !wanted(finished.SessionType) {
				log.Printf("%s beendet – wird nicht gesendet (nur Qualifying und Rennen).", finished.Label)
				continue
			}
			recording, err := a.store.Add(finished, time.Now())
			if err != nil {
				log.Printf("Aufnahme nicht gespeichert: %v", err)
			}
			log.Printf("%s %s beendet (%d Fahrer) – wird gesendet …", finished.Label, finished.Track, finished.Cars)
			go a.send(ctx, recording.ID, finished.Bundle)
		}
	}
}

func (a *App) send(ctx context.Context, id string, bundle Bundle) {
	key := a.config.Get().Key
	if key == "" {
		a.store.SetStatus(id, "key", "Noch kein Schlüssel – in der Oberfläche einfügen, dann wird gesendet.", "")
		log.Printf("Kein Schlüssel eingetragen – Aufnahme wartet.")
		return
	}
	a.store.SetStatus(id, "sending", "", "")
	answer, err := a.client.Upload(ctx, key, bundle)
	switch {
	case errors.Is(err, ErrKey):
		a.store.SetStatus(id, "key", answer.Message, "")
		a.setAccount(AppAnswer{}, answer.Message)
	case err != nil:
		a.store.SetStatus(id, "error", err.Error(), "")
		log.Printf("Senden fehlgeschlagen: %v", err)
	case !answer.Stored:
		a.store.SetStatus(id, "skipped", answer.Message, "")
	default:
		a.store.SetStatus(id, "sent", answer.Message, answer.Warning)
		log.Printf("Gesendet: %s", answer.Message)
		if answer.Warning != "" {
			log.Printf("Hinweis: %s", answer.Warning)
		}
	}
}

func (a *App) setAccount(answer AppAnswer, problem string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.account = answer
	a.accountErr = problem
}

func (a *App) checkAccount(ctx context.Context) {
	key := a.config.Get().Key
	if key == "" {
		return
	}
	answer, err := a.client.Ping(ctx, key)
	if err != nil {
		message := answer.Message
		if message == "" {
			message = "FRL-App nicht erreichbar: " + err.Error()
		}
		a.setAccount(AppAnswer{}, message)
		return
	}
	a.setAccount(answer, "")
	log.Printf("Verbunden als %s (%s).", answer.Name, answer.Device)
	// Recordings made while no key was set (or the app was offline) go out now.
	for _, recording := range a.store.Pending() {
		if bundle, ok := a.store.Bundle(recording.ID); ok {
			go a.send(ctx, recording.ID, bundle)
		}
	}
}

// localIPs: the addresses to enter in the game (consoles / other PCs in the same network).
func localIPs() []string {
	var ips []string
	interfaces, _ := net.Interfaces()
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addresses, _ := iface.Addrs()
		for _, address := range addresses {
			network, ok := address.(*net.IPNet)
			if !ok || network.IP.To4() == nil || !network.IP.IsPrivate() {
				continue
			}
			ips = append(ips, network.IP.String())
		}
	}
	if len(ips) == 0 {
		ips = append(ips, "127.0.0.1")
	}
	return ips
}

func openBrowser(url string) {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		command = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		command = exec.Command("open", url)
	default:
		command = exec.Command("xdg-open", url)
	}
	_ = command.Start()
}
