#!/bin/bash
# Run every 5 minutes with a private file containing a per-region upload key.
set -eu
set +x
export LC_ALL=C
case "$1" in tyo|ams|syd) ;; *) exit 1;; esac
sample(){
  local result
  result=$(curl -q -sS --max-time 6 -o /dev/null -w '%{http_code} %{time_starttransfer}' "https://$1.net.aki.sh/ping") || result=''
  if [[ $result =~ ^204\ ([0-6]\.[0-9]+)$ ]]; then printf '%s' "${BASH_REMATCH[1]}"; else printf null; fi
}
body=$(printf '{"region":"%s","seconds":[%s,%s,%s]}' "$1" "$(sample jp)" "$(sample us)" "$(sample sg)")
key=$(<"$2")
[[ $key =~ ^[0-9a-f]{64}$ ]]
printf 'header = "Authorization: Bearer %s"\n' "$key" |
  curl -q --config - --max-time 12 -fsS -H 'Content-Type: application/json' --data "$body" https://net.aki.sh/api/observations/node
