// Command banking-walkthrough serves the "How Banking Really Works"
// scrollytelling site as a single self-contained binary.
//
// All frontend assets (public/) and content (content/) are embedded with
// go:embed, so the built binary has zero runtime file dependencies.
//
//	go run . -dev   # serve from disk for live editing
//	go build && ./banking-walkthrough
package main

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

// embedded holds the production assets. go:embed patterns are resolved at
// compile time, which is why the paths must be literal.
//
//go:embed public content
var embedded embed.FS

func main() {
	dev := flag.Bool("dev", false, "serve files from disk instead of the embedded FS (live editing)")
	flag.Parse()

	mux := http.NewServeMux()

	// assets is the filesystem for public/ (HTML/CSS/JS). content is the
	// filesystem for content/ (JSON copy). In -dev mode both point at the
	// working directory so edits are visible on refresh without a rebuild.
	var assets, content fs.FS
	if *dev {
		assets = os.DirFS("public")
		content = os.DirFS("content")
		log.Println("dev mode: serving from disk")
	} else {
		var err error
		assets, err = fs.Sub(embedded, "public")
		if err != nil {
			log.Fatalf("embed public: %v", err)
		}
		content, err = fs.Sub(embedded, "content")
		if err != nil {
			log.Fatalf("embed content: %v", err)
		}
	}

	mux.HandleFunc("GET /{$}", indexHandler(assets))
	mux.Handle("GET /static/{path...}", staticHandler(assets, *dev))
	mux.HandleFunc("GET /api/chapters", chaptersHandler(content))
	mux.HandleFunc("GET /healthz", healthzHandler)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	srv := &http.Server{
		Addr:         ":" + port,
		Handler:      mux,
		ReadTimeout:  5 * time.Second,
		WriteTimeout: 10 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Graceful shutdown: SIGINT/SIGTERM -> drain connections for up to 10s.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Printf("listening on http://localhost:%s", port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("shutdown: %v", err)
	}
}

// indexHandler serves the single page.
func indexHandler(assets fs.FS) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		serveFile(w, assets, "index.html", "text/html; charset=utf-8")
	}
}

// staticHandler serves /static/* from the public filesystem. Static assets
// get long-lived immutable caching in production (they are rebuilt each
// release); dev mode disables caching so edits show up immediately.
func staticHandler(assets fs.FS, dev bool) http.Handler {
	fileServer := http.FileServerFS(assets)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if dev {
			w.Header().Set("Cache-Control", "no-store")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		r.URL.Path = "/" + r.PathValue("path") // strip "/static/", keep the rest
		fileServer.ServeHTTP(w, r)
	})
}

// chaptersHandler serves content/chapters.json with a content-hash ETag so
// repeat visits revalidate cheaply. The file is small, so reading it per
// request is fine and keeps -dev parity trivial.
func chaptersHandler(content fs.FS) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		data, err := fs.ReadFile(content, "chapters.json")
		if err != nil {
			http.Error(w, "chapters not found", http.StatusNotFound)
			return
		}

		sum := sha256.Sum256(data)
		etag := `"` + hex.EncodeToString(sum[:8]) + `"`

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache") // revalidate every time
		w.Header().Set("ETag", etag)

		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Write(data)
	}
}

// healthzHandler is a liveness probe for deploys.
func healthzHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

// serveFile reads name from fsys and writes it with the given content type.
// Used for the index page; kept separate from FileServer so a missing file
// reports a clean 404 instead of a directory listing.
func serveFile(w http.ResponseWriter, fsys fs.FS, name, contentType string) {
	data, err := fs.ReadFile(fsys, name)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Write(data)
}
