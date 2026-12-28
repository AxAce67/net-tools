package main

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net"
	"net/netip"
	"strings"
	"time"
)

const (
	ourName  = "net.aki.sh"
	replyMax = 16 << 10
)

type certificate struct {
	Trusted bool `json:"trusted"`
	// The reason in OpenSSL's words, which the site already translates.
	Error   *string `json:"error"`
	Issuer  string  `json:"issuer"`
	ValidTo string  `json:"validTo"`
}

type result struct {
	// encrypted, plain, broken_tls, or unknown: it did not answer us, which does not prove that it is down.
	State       string       `json:"state"`
	Protocol    *string      `json:"protocol"`
	Certificate *certificate `json:"certificate"`
}

// Not covered by netip's own IsPrivate, IsLoopback and so on.
var reserved = func() (list []netip.Prefix) {
	for _, p := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4"} {
		list = append(list, netip.MustParsePrefix(p))
	}
	return list
}()

// isPublic: an IPv4 address on the open Internet (these machines have no IPv6).
func isPublic(a netip.Addr) bool {
	if !a.Is4() || !a.IsGlobalUnicast() || a.IsPrivate() {
		return false
	}
	for _, p := range reserved {
		if p.Contains(a) {
			return false
		}
	}
	return true
}

// reply reads one whole answer ("250-…" goes on, "250 …" is the last line).
func reply(r *bufio.Reader) (code string, lines []string, err error) {
	for size := 0; ; {
		raw, err := r.ReadSlice('\n')
		if err != nil {
			return "", nil, err
		}
		if size += len(raw); size > replyMax {
			return "", nil, errors.New("reply too long")
		}
		line := strings.TrimRight(string(raw), "\r\n")
		if len(line) < 3 {
			return "", nil, errors.New("not smtp")
		}
		if len(line) == 3 {
			return line, append(lines, ""), nil
		}
		lines = append(lines, line[4:])
		if line[3] != '-' {
			return line[:3], lines, nil
		}
	}
}

// probe greets the server and starts encryption. `roots` is nil outside tests (the system's authorities).
func probe(ctx context.Context, address, host string, wait time.Duration, roots *x509.CertPool) result {
	unknown, broken := result{State: "unknown"}, result{State: "broken_tls"}
	deadline := time.Now().Add(wait)
	dialer := net.Dialer{Deadline: deadline}
	conn, err := dialer.DialContext(ctx, "tcp4", address)
	if err != nil {
		return unknown
	}
	defer conn.Close()
	conn.SetDeadline(deadline)
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()

	r := bufio.NewReaderSize(conn, replyMax)
	say := func(line string) (string, []string, error) {
		if _, err := conn.Write([]byte(line + "\r\n")); err != nil {
			return "", nil, err
		}
		return reply(r)
	}
	if code, _, err := reply(r); err != nil || code != "220" {
		return unknown
	}
	code, features, err := say("EHLO " + ourName)
	if err != nil || code != "250" {
		return unknown
	}
	offered := false
	for _, f := range features {
		offered = offered || strings.EqualFold(strings.TrimSpace(f), "STARTTLS")
	}
	if !offered {
		say("QUIT")
		return result{State: "plain"}
	}
	if code, _, err = say("STARTTLS"); err != nil {
		return unknown
	}
	// Nothing may follow the go-ahead before encryption starts (RFC 3207).
	if code != "220" || r.Buffered() > 0 {
		return broken
	}

	// Any certificate and any old cipher is let through here: what is wrong with
	// them is the finding, not a reason to stop.
	var suites []uint16
	for _, s := range append(tls.CipherSuites(), tls.InsecureCipherSuites()...) {
		suites = append(suites, s.ID)
	}
	secure := tls.Client(conn, &tls.Config{ServerName: host, InsecureSkipVerify: true, MinVersion: tls.VersionTLS10, CipherSuites: suites})
	if err := secure.HandshakeContext(ctx); err != nil {
		var timeout net.Error
		if ctx.Err() != nil || errors.As(err, &timeout) && timeout.Timeout() {
			return unknown
		}
		return broken
	}
	state := secure.ConnectionState()
	chain := state.PeerCertificates
	if len(chain) == 0 {
		return broken
	}
	protocol := strings.Replace(tls.VersionName(state.Version), "TLS ", "TLSv", 1)
	reason := judge(chain, host, roots)
	issuer := chain[0].Issuer.CommonName
	if issuer == "" && len(chain[0].Issuer.Organization) > 0 {
		issuer = chain[0].Issuer.Organization[0]
	}
	secure.Write([]byte("QUIT\r\n"))
	return result{State: "encrypted", Protocol: &protocol, Certificate: &certificate{
		Trusted: reason == nil,
		Error:   reason,
		Issuer:  issuer,
		ValidTo: chain[0].NotAfter.UTC().Format(time.RFC3339),
	}}
}

// judge returns what is wrong with a certificate, or nil.
func judge(chain []*x509.Certificate, host string, roots *x509.CertPool) *string {
	is := func(s string) *string { return &s }
	leaf := chain[0]
	now := time.Now()
	if now.After(leaf.NotAfter) {
		return is("CERT_HAS_EXPIRED")
	}
	if now.Before(leaf.NotBefore) {
		return is("CERT_NOT_YET_VALID")
	}
	between := x509.NewCertPool()
	for _, c := range chain[1:] {
		between.AddCert(c)
	}
	if _, err := leaf.Verify(x509.VerifyOptions{Roots: roots, Intermediates: between}); err != nil {
		var expired x509.CertificateInvalidError
		switch {
		case errors.As(err, &expired) && expired.Reason == x509.Expired:
			return is("CERT_HAS_EXPIRED")
		case string(leaf.RawIssuer) == string(leaf.RawSubject):
			return is("DEPTH_ZERO_SELF_SIGNED_CERT")
		case len(chain) > 1 && string(chain[len(chain)-1].RawIssuer) == string(chain[len(chain)-1].RawSubject):
			return is("SELF_SIGNED_CERT_IN_CHAIN")
		case len(chain) > 1:
			return is("UNABLE_TO_GET_ISSUER_CERT_LOCALLY")
		}
		return is("UNABLE_TO_VERIFY_LEAF_SIGNATURE")
	}
	if leaf.VerifyHostname(host) != nil {
		return is("ERR_TLS_CERT_ALTNAME_INVALID")
	}
	return nil
}
