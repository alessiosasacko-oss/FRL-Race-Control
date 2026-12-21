//go:build !gui

package main

// Command-line build (Linux, Raspberry Pi): the window is the browser.
const hasWindow = false

func showWindow(string) {}
