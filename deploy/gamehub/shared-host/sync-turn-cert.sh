#!/bin/sh
set -eu
cd /opt/gamehub
umask 077
domain=turn.mygame-quiz.ru
src="web-data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/$domain"
# Caddy renews via HTTP-01. Reload only HAProxy. Existing TCP sessions drain on the old worker.
test -r "$src/$domain.crt" && test -r "$src/$domain.key" || exit 1
cert=$(mktemp turn-certs/turn.XXXXXX)
trap 'rm -f "$cert"' EXIT
cat "$src/$domain.crt" "$src/$domain.key" > "$cert"
openssl x509 -in "$cert" -checkhost "$domain" -noout >/dev/null
test "$(openssl x509 -in "$cert" -pubkey -noout)" = "$(openssl pkey -in "$cert" -pubout)"
hash=$(sha256sum "$cert" | cut -d' ' -f1)
chgrp 99 turn-certs "$cert"
chmod 750 turn-certs
chmod 640 "$cert"
if ! cmp -s "$cert" turn-certs/turn.pem; then mv "$cert" turn-certs/turn.pem; fi
if [ "$hash" = "$(cat turn-certs/.installed 2>/dev/null || true)" ]; then exit 0; fi
if [ -n "$(docker compose ps -q --status running ingress)" ]; then
    docker compose exec -T ingress haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg </dev/null
    docker compose kill -s USR2 ingress
    echo "$hash" >turn-certs/.installed
fi
