// Handler smoke tests. These exercise the production (embedded) handlers
// against the real filesystem layout, mirroring what the binary serves.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// testServer wires the routes exactly like main, but serving from disk so
// tests run without a build step.
func testServer(t *testing.T) *httptest.Server {
	t.Helper()

	if _, err := os.Stat("public/index.html"); err != nil {
		t.Skip("run tests from the repository root")
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", indexHandler(os.DirFS("public")))
	mux.Handle("GET /static/{path...}", staticHandler(os.DirFS("public"), true))
	mux.HandleFunc("GET /api/chapters", chaptersHandler(os.DirFS("content")))
	mux.HandleFunc("GET /healthz", healthzHandler)

	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

func get(t *testing.T, srv *httptest.Server, path string) *http.Response {
	t.Helper()
	res, err := http.Get(srv.URL + path)
	if err != nil {
		t.Fatalf("GET %s: %v", path, err)
	}
	t.Cleanup(func() { res.Body.Close() })
	return res
}

func TestIndexServesHTML(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.StatusCode)
	}
	if ct := res.Header.Get("Content-Type"); !strings.Contains(ct, "text/html") {
		t.Errorf("Content-Type = %q, want text/html", ct)
	}
}

func TestChaptersServesValidJSON(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/api/chapters")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.StatusCode)
	}
	if res.Header.Get("ETag") == "" {
		t.Error("missing ETag header")
	}

	var payload struct {
		Chapters []struct {
			ID     string `json:"id"`
			Title  string `json:"title"`
			Blocks []struct {
				Type string `json:"type"`
			} `json:"blocks"`
		} `json:"chapters"`
	}
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(payload.Chapters) != 8 {
		t.Errorf("got %d chapters, want 8", len(payload.Chapters))
	}
	for _, ch := range payload.Chapters {
		if ch.ID == "" || ch.Title == "" || len(ch.Blocks) == 0 {
			t.Errorf("chapter %+v is missing id, title, or blocks", ch)
		}
	}
}

func TestChaptersETagRevalidation(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/api/chapters")
	etag := res.Header.Get("ETag")

	req, _ := http.NewRequest("GET", srv.URL+"/api/chapters", nil)
	req.Header.Set("If-None-Match", etag)
	res2, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res2.Body.Close()
	if res2.StatusCode != http.StatusNotModified {
		t.Errorf("revalidation status = %d, want 304", res2.StatusCode)
	}
}

func TestStaticAssets(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/static/css/app.css")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.StatusCode)
	}
}

func TestHealthz(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/healthz")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.StatusCode)
	}
}

func TestUnknownPathIs404(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/nope")
	if res.StatusCode != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", res.StatusCode)
	}
}

func TestBinarySIGTERMGracefulShutdown(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping binary SIGTERM test in -short mode")
	}

	bin := filepath.Join(t.TempDir(), "banking-walkthrough")
	buildCtx, cancelBuild := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancelBuild()
	if out, err := exec.CommandContext(buildCtx, "go", "build", "-o", bin, ".").CombinedOutput(); err != nil {
		t.Fatalf("go build failed: %v\n%s", err, out)
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("pick free port: %v", err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	ln.Close()

	var logs bytes.Buffer
	cmd := exec.Command(bin)
	cmd.Dir = t.TempDir() // run outside the repo to prove embedded FS usage
	cmd.Env = append(os.Environ(), fmt.Sprintf("PORT=%d", port))
	cmd.Stdout = &logs
	cmd.Stderr = &logs
	if err := cmd.Start(); err != nil {
		t.Fatalf("start binary: %v", err)
	}
	waitDone := make(chan error, 1)
	t.Cleanup(func() {
		_ = cmd.Process.Kill()
		select {
		case <-waitDone:
		case <-time.After(2 * time.Second):
		}
	})

	healthURL := fmt.Sprintf("http://127.0.0.1:%d/healthz", port)
	ready := false
	for i := 0; i < 60; i++ {
		res, err := http.Get(healthURL)
		if err == nil {
			res.Body.Close()
			if res.StatusCode == http.StatusOK {
				ready = true
				break
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !ready {
		t.Fatalf("binary did not become healthy; logs:\n%s", logs.String())
	}

	if err := cmd.Process.Signal(syscall.SIGTERM); err != nil {
		t.Fatalf("send SIGTERM: %v", err)
	}
	go func() { waitDone <- cmd.Wait() }()
	select {
	case err := <-waitDone:
		if err != nil {
			t.Fatalf("process exited non-zero on SIGTERM: %v\nlogs:\n%s", err, logs.String())
		}
	case <-time.After(8 * time.Second):
		t.Fatalf("process did not exit within 8s of SIGTERM; logs:\n%s", logs.String())
	}

	if !strings.Contains(logs.String(), "shutting down") {
		t.Fatalf("missing graceful shutdown log after SIGTERM:\n%s", logs.String())
	}
}
