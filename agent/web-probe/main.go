// The caller validates all DNS answers. Both transports use the selected literal
// address only. No system proxy, redirects, credentials or arbitrary ports.
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptrace"
	"net/netip"
	"os"
	"sync/atomic"
	"time"

	"github.com/quic-go/quic-go/http3"
)

type result struct {
	Version string `json:"version"`
	Status  int    `json:"status"`
	First   int64  `json:"ttfb"`
	TLS     string `json:"tls"`
	Wire    int    `json:"gzip,omitempty"`
	Plain   int    `json:"plain,omitempty"`
}

func sizes(body io.Reader) (int, int) {
	const capBytes = 256 * 1024
	raw, err := io.ReadAll(io.LimitReader(body, capBytes+1))
	if err != nil || len(raw) > capBytes {
		return 0, 0
	}
	z, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return 0, 0
	}
	defer z.Close()
	n, err := io.Copy(io.Discard, io.LimitReader(z, 8*capBytes+1))
	if err != nil || n > 8*capBytes {
		return 0, 0
	}
	return len(raw), int(n)
}

func measure(host, ip string, h3 bool) *result {
	ctx, cancel := context.WithTimeout(context.Background(), 7*time.Second)
	defer cancel()
	method := "GET"
	if h3 {
		method = "HEAD"
	}
	req, err := http.NewRequestWithContext(ctx, method, "https://"+net.JoinHostPort(ip, "443")+"/", nil)
	if err != nil {
		return nil
	}
	req.Host = host
	if addr, err := netip.ParseAddr(host); err == nil && addr.Is6() {
		req.Host = "[" + host + "]"
	}
	req.Header.Set("User-Agent", "net.aki.sh/1.0")
	req.Header.Set("Accept-Encoding", "gzip")
	config := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	start := time.Now()
	var first atomic.Int64
	first.Store(-1)
	req = req.WithContext(httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{GotFirstResponseByte: func() { first.CompareAndSwap(-1, time.Since(start).Milliseconds()) }}))
	var rt http.RoundTripper
	if h3 {
		transport := &http3.Transport{TLSClientConfig: config, MaxResponseHeaderBytes: 65536}
		defer transport.Close()
		rt = transport
	} else {
		transport := &http.Transport{TLSClientConfig: config, ForceAttemptHTTP2: true, MaxResponseHeaderBytes: 65536}
		defer transport.CloseIdleConnections()
		rt = transport
	}
	resp, err := rt.RoundTrip(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	r := &result{Version: resp.Proto, Status: resp.StatusCode, First: first.Load(), TLS: tls.VersionName(resp.TLS.Version)}
	if !h3 && resp.Header.Get("Content-Encoding") == "gzip" {
		r.Wire, r.Plain = sizes(resp.Body)
	}
	return r
}
func main() {
	if len(os.Args) != 3 {
		os.Exit(2)
	}
	host, ip := os.Args[1], os.Args[2]
	addr, err := netip.ParseAddr(ip)
	if err != nil || !addr.IsGlobalUnicast() || addr.Unmap().IsPrivate() || addr.Is4In6() || netip.MustParsePrefix("100.64.0.0/10").Contains(addr) {
		os.Exit(2)
	}
	h3 := make(chan *result, 1)
	go func() { h3 <- measure(host, ip, true) }()
	json.NewEncoder(os.Stdout).Encode(map[string]*result{"tcp": measure(host, ip, false), "quic": <-h3})
}
