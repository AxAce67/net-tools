#!/usr/bin/env bash
# Build and (re)start the measuring agent on jp, us and sg.
#   bash scripts/deploy-agent.sh [jp] [us] [sg]
# Logins and addresses come from scripts/agents.env (see agents.env.example).
# (macOS ships bash 3.2, so no associative arrays here.)
set -euo pipefail
cd "$(dirname "$0")/../agent"
. ../scripts/agents.env
for r in ${@:-jp us sg}; do
  case $r in
    jp) ssh_args=$JP_SSH; address=$JP_ADDRESS; extra=${JP_EXTRA:-} ;;
    us) ssh_args=$US_SSH; address=$US_ADDRESS; extra=${US_EXTRA:-} ;;
    sg) ssh_args=$SG_SSH; address=$SG_ADDRESS; extra=${SG_EXTRA:-} ;;
    *) echo "unknown region $r" >&2; exit 2 ;;
  esac
  echo "== $r"
  COPYFILE_DISABLE=1 tar -czf - server.mjs ntp.mjs Dockerfile deploy-compose.yml | ssh $ssh_args "sudo mkdir -p /opt/net-agent && sudo tar -xzf - -C /opt/net-agent && printf 'REGION=$r\nTAILSCALE_IP=$address\nDOMAIN=$r.net.aki.sh\n$extra' | sudo tee /opt/net-agent/.env >/dev/null && cd /opt/net-agent && sudo docker compose -f deploy-compose.yml -p net-agent up -d --build --quiet-pull 2>&1 | tail -3"
done
