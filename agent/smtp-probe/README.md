# smtp-probe

Checks whether a mail server offers encryption, for the mail tool of net.aki.sh.
It greets the server, starts TLS, reads the certificate and leaves; it cannot send mail.

    go test ./...
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags='-s -w' -o smtp-probe .
    LISTEN=127.0.0.1:8091 ./smtp-probe

It has no login of its own: keep it on localhost and let only the site's server
through to it. The site finds it through `PROBES` in `src/lib/server/smtp.ts`
(`SMTP_PROBES=http://127.0.0.1:8091` for a local copy of the site).
