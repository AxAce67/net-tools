// smtp-probe: does a mail server offer encryption, and with which certificate?
//
// jp, us and sg cannot open port 25 to the Internet (the provider closes it), so
// the mail server check of net.aki.sh asks this program, which runs on two
// machines that can. It listens on localhost; the tailnet relay on the same
// machine lets only jp through (LISTEN is therefore never a public address).
//
//	GET /check?address=192.0.2.1&host=mx.example.org&wait=20
//	GET /health   200 while mail servers can be reached from here, else 503
//
// It can greet, ask for encryption and leave. There is no code here that names a
// sender or a recipient, so it cannot be used to send mail, and only port 25 of
// public IPv4 addresses is ever opened.
package main

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"regexp"
	"strconv"
	"sync"
	"time"
)

const (
	hourlyLimit = 400 // connections to mail servers, all visitors together
	atOnce      = 12
	longestWait = 20 * time.Second
)

var hostName = regexp.MustCompile(`^[a-z0-9_]([a-z0-9_.-]{0,251}[a-z0-9])?$`)

// budget: at most `limit` in any hour.
type budget struct {
	mu    sync.Mutex
	limit int
	times []time.Time
}

func (b *budget) take(now time.Time) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	for len(b.times) > 0 && now.Sub(b.times[0]) >= time.Hour {
		b.times = b.times[1:]
	}
	if len(b.times) >= b.limit {
		return false
	}
	b.times = append(b.times, now)
	return true
}

// Large mail servers that always answer at once: if none does, port 25 is closed on our side.
var knownGood = []string{"gmail-smtp-in.l.google.com", "mx1.mail.yahoo.co.jp"}

// health remembers whether mail servers can be reached: five minutes for yes, one for no.
type health struct {
	mu    sync.Mutex
	ok    bool
	until time.Time
	test  func() bool
}

func (h *health) check(now time.Time) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if now.Before(h.until) {
		return h.ok
	}
	h.ok = h.test()
	h.until = now.Add(time.Minute)
	if h.ok {
		h.until = now.Add(5 * time.Minute)
	}
	return h.ok
}

func reachesMail() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	found := make(chan bool, len(knownGood))
	for _, host := range knownGood {
		go func() {
			addresses, err := net.DefaultResolver.LookupNetIP(ctx, "ip4", host)
			found <- err == nil && len(addresses) > 0 && probe(ctx, netip.AddrPortFrom(addresses[0].Unmap(), 25).String(), host, 5*time.Second, nil).State != "unknown"
		}()
	}
	for range knownGood {
		if <-found {
			return true
		}
	}
	return false
}

func handler(limit int, mail *health) http.Handler {
	hour := &budget{limit: limit}
	slots := make(chan struct{}, atOnce)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		if mail.check(time.Now()) {
			answer(w, http.StatusOK, map[string]bool{"ok": true})
		} else {
			answer(w, http.StatusServiceUnavailable, map[string]bool{"ok": false})
		}
	})
	mux.HandleFunc("GET /check", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		address, err := netip.ParseAddr(q.Get("address"))
		host := q.Get("host")
		if err != nil || !isPublic(address) || !hostName.MatchString(host) {
			answer(w, http.StatusBadRequest, map[string]string{"error": "invalid"})
			return
		}
		wait := longestWait
		if s, err := strconv.Atoi(q.Get("wait")); err == nil && s > 0 && time.Duration(s)*time.Second < wait {
			wait = time.Duration(s) * time.Second
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			answer(w, http.StatusTooManyRequests, map[string]string{"error": "busy"})
			return
		}
		if !hour.take(time.Now()) {
			answer(w, http.StatusTooManyRequests, map[string]string{"error": "busy"})
			return
		}
		answer(w, http.StatusOK, probe(r.Context(), netip.AddrPortFrom(address, 25).String(), host, wait, nil))
	})
	return mux
}

func answer(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}

func main() {
	listen := os.Getenv("LISTEN")
	if listen == "" {
		listen = "127.0.0.1:8091"
	}
	// Without the list of authorities every certificate would look untrusted.
	if roots, err := x509.SystemCertPool(); err != nil || roots.Equal(x509.NewCertPool()) {
		log.Fatal("no certificate authorities found (SSL_CERT_FILE)")
	}
	server := &http.Server{Addr: listen, Handler: handler(hourlyLimit, &health{test: reachesMail}), ReadHeaderTimeout: 5 * time.Second, WriteTimeout: longestWait + 10*time.Second}
	log.Printf("listening on %s", listen)
	log.Fatal(server.ListenAndServe())
}
