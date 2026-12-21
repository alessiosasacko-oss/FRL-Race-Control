//go:build gui

package main

import webview "github.com/webview/webview_go"

// The app build (Windows / macOS) shows the recorder in its own window.
const hasWindow = true

// showWindow blocks until the window is closed.
func showWindow(url string) {
	w := webview.New(false)
	defer w.Destroy()
	w.SetTitle("FRL Recorder")
	w.SetSize(820, 860, webview.HintNone)
	w.Navigate(url)
	w.Run()
}
