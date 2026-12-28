package main

import (
	"bufio"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"math/big"
	"net"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func newCert(t *testing.T, name string, until time.Time) (tls.Certificate, *x509.CertPool) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	c := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "Test CA"}, DNSNames: []string{name}, NotBefore: time.Now().Add(-48 * time.Hour), NotAfter: until, IsCA: true, BasicConstraintsValid: true}
	der, err := x509.CreateCertificate(rand.Reader, c, c, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	leaf, _ := x509.ParseCertificate(der)
	pool := x509.NewCertPool()
	pool.AddCert(leaf)
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, pool
}

// server plays a mail server for one visitor and records what it was told.
func server(t *testing.T, greeting, features, startTLS string, cert *tls.Certificate) (address string, heard chan string) {
	t.Helper()
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	heard = make(chan string, 20)
	go func() {
		defer close(heard)
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		c.Write([]byte(greeting))
		r := bufio.NewReader(c)
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			line = strings.TrimSpace(line)
			heard <- line
			switch {
			case strings.HasPrefix(line, "EHLO"):
				c.Write([]byte(features))
			case line == "STARTTLS":
				c.Write([]byte(startTLS))
				if cert != nil {
					s := tls.Server(c, &tls.Config{Certificates: []tls.Certificate{*cert}})
					if s.Handshake() != nil {
						return
					}
					r = bufio.NewReader(s)
				}
			case line == "QUIT":
				return
			}
		}
	}()
	return l.Addr().String(), heard
}

const (
	hi   = "220-mx.test\r\n220 ESMTP\r\n"
	with = "250-mx.test\r\n250-SIZE 100\r\n250 STARTTLS\r\n"
)

func run(address, host string, pool *x509.CertPool) result {
	return probe(context.Background(), address, host, time.Second, pool)
}

func TestStates(t *testing.T) {
	for name, c := range map[string]struct{ greeting, features, startTLS, want string }{
		"no encryption":     {hi, "250-mx.test\r\n250 SIZE 100\r\n", "", "plain"},
		"offers but fails":  {hi, with, "454 not now\r\n", "broken_tls"},
		"garbage as TLS":    {hi, with, "220 go\r\nnot tls at all, really\r\n", "broken_tls"},
		"refuses us":        {"554 go away\r\n", "", "", "unknown"},
		"silent":            {"", "", "", "unknown"},
		"not a mail server": {"x\r\n", "", "", "unknown"},
		"silent after TLS":  {hi, with, "220 go\r\n", "unknown"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			address, _ := server(t, c.greeting, c.features, c.startTLS, nil)
			if got := run(address, "mx.test", nil).State; got != c.want {
				t.Errorf("got %s, want %s", got, c.want)
			}
		})
	}
	if got := run("127.0.0.1:1", "mx.test", nil).State; got != "unknown" {
		t.Errorf("closed port: %s", got)
	}
}

func TestCertificates(t *testing.T) {
	good, pool := newCert(t, "mx.test", time.Now().Add(time.Hour))
	old, oldPool := newCert(t, "mx.test", time.Now().Add(-time.Hour))
	for name, c := range map[string]struct {
		cert  tls.Certificate
		host  string
		roots *x509.CertPool
		want  string
	}{
		"trusted":     {good, "mx.test", pool, ""},
		"other name":  {good, "mx.other", pool, "ERR_TLS_CERT_ALTNAME_INVALID"},
		"self-signed": {good, "mx.test", x509.NewCertPool(), "DEPTH_ZERO_SELF_SIGNED_CERT"},
		"expired":     {old, "mx.test", oldPool, "CERT_HAS_EXPIRED"},
	} {
		t.Run(name, func(t *testing.T) {
			address, heard := server(t, hi, with, "220 go\r\n", &c.cert)
			got := run(address, c.host, c.roots)
			if got.State != "encrypted" || got.Protocol == nil || *got.Protocol != "TLSv1.3" {
				t.Fatalf("got %+v", got)
			}
			reason := ""
			if got.Certificate.Error != nil {
				reason = *got.Certificate.Error
			}
			if reason != c.want || got.Certificate.Trusted != (c.want == "") {
				t.Errorf("got %q, want %q", reason, c.want)
			}
			var all []string
			for line := range heard {
				all = append(all, line)
			}
			if s := strings.Join(all, "|"); s != "EHLO net.aki.sh|STARTTLS|QUIT" {
				t.Errorf("said %s", s)
			}
		})
	}
}

func TestOnlyPublicAddresses(t *testing.T) {
	for a, want := range map[string]bool{"142.250.1.26": true, "10.0.0.1": false, "127.0.0.1": false, "100.88.66.32": false, "169.254.169.254": false, "192.168.1.1": false, "172.20.0.1": false, "0.0.0.0": false, "224.0.0.1": false, "255.255.255.255": false, "::1": false, "2001:4860::1": false, "::ffff:10.0.0.1": false} {
		if got := isPublic(netip.MustParseAddr(a)); got != want {
			t.Errorf("%s: %v", a, got)
		}
	}
}

func TestRequests(t *testing.T) {
	up := true
	tests := 0
	mail := &health{test: func() bool { tests++; return up }}
	h := handler(0, mail)
	for path, want := range map[string]int{
		"/check?address=127.0.0.1&host=mx.test":        400,
		"/check?address=142.250.1.26&host=a%0d%0aRCPT": 400,
		"/check?address=nonsense&host=mx.test":         400,
		"/check?address=142.250.1.26&host=mx.test":     429, // the hour's allowance (0 here) is used up
		"/health": 200,
		"/other":  404,
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Errorf("%s: %d, want %d", path, w.Code, want)
		}
	}
	now := time.Now()
	up = false
	if !mail.check(now) || mail.check(now.Add(6*time.Minute)) || mail.check(now.Add(6*time.Minute+30*time.Second)) || tests != 2 {
		t.Error("health: yes for five minutes, no for one", tests)
	}
	up = true
	if !mail.check(now.Add(8 * time.Minute)) {
		t.Error("health must recover")
	}
	b := &budget{limit: 2}
	if !b.take(now) || !b.take(now) || b.take(now) || !b.take(now.Add(time.Hour)) {
		t.Error("budget")
	}
}
