// Soundscape Lab portable browser host. All web assets are embedded at build time.
package main

import (
    "context"
    "crypto/rand"
    "embed"
    "encoding/hex"
    "flag"
    "fmt"
    "io/fs"
    "log"
    "net"
    "net/http"
    "os"
    "os/exec"
    "os/signal"
    "runtime"
    "time"
)

//go:embed web/*
var assets embed.FS

func main() {
    noOpen := flag.Bool("no-open", false, "do not open the browser")
    flag.Parse()
    listener, err := net.Listen("tcp", "127.0.0.1:18766")
    if err != nil { listener, err = net.Listen("tcp", "127.0.0.1:0") }
    if err != nil { log.Fatal(err) }
    host := listener.Addr().String()
    url := "http://" + host + "/"
    tokenBytes := make([]byte, 32)
    if _, err = rand.Read(tokenBytes); err != nil { log.Fatal(err) }
    token := hex.EncodeToString(tokenBytes)
    web, err := fs.Sub(assets, "web")
    if err != nil { log.Fatal(err) }
    mux := http.NewServeMux()
    server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        if r.Host != host || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+host) {
            http.Error(w, "Local access only", http.StatusForbidden); return
        }
        w.Header().Set("X-Content-Type-Options", "nosniff")
        mux.ServeHTTP(w, r)
    }), ReadHeaderTimeout: 5*time.Second}
    mux.HandleFunc("/_portable/status", func(w http.ResponseWriter, r *http.Request) {
        if r.Method != "GET" { http.Error(w,"Method not allowed",405); return }
        w.Header().Set("Cache-Control","no-store")
        fmt.Fprint(w, token)
    })
    mux.HandleFunc("/_portable/quit", func(w http.ResponseWriter, r *http.Request) {
        if r.Method != "POST" || r.Header.Get("X-Session-Token") != token {
            http.Error(w,"Forbidden",403); return
        }
        fmt.Fprint(w,"Stopping")
        go func(){ ctx,cancel:=context.WithTimeout(context.Background(),3*time.Second); defer cancel(); server.Shutdown(ctx) }()
    })
    mux.Handle("/api/", http.NotFoundHandler())
    mux.Handle("/", http.FileServer(http.FS(web)))
    fmt.Println("Soundscape Lab:", url)
    if !*noOpen {
        var cmd *exec.Cmd
        if runtime.GOOS == "darwin" { cmd = exec.Command("open",url) }
        if runtime.GOOS == "linux" { cmd = exec.Command("xdg-open",url) }
        if cmd != nil { if err=cmd.Start(); err!=nil { log.Print("Open the URL in your browser: ",err) } else { go cmd.Wait() } }
    }
    signals := make(chan os.Signal,1)
    signal.Notify(signals,os.Interrupt)
    go func(){ <-signals; server.Close() }()
    if err=server.Serve(listener); err!=nil && err!=http.ErrServerClosed { log.Fatal(err) }
}
