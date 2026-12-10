#!/bin/sh
set -eu
: "${GAMEHUB_IP:?}"
if ! ip -o -4 addr show dev eth0 | awk '{print $4}' | cut -d/ -f1 | grep -Fxq "$GAMEHUB_IP"; then
    ip address add "$GAMEHUB_IP/32" dev eth0
fi
# Only the dedicated address is matched. Docker keeps managing the host's default chains.
# These destination ports are published on loopback by compose so Docker permits forwarding.
{
    if nft list table ip gamehub_ingress >/dev/null 2>&1; then
        echo 'delete table ip gamehub_ingress'
    fi
    cat <<EOF
table ip gamehub_ingress {
    chain public {
        type nat hook prerouting priority -110; policy accept;
        ip daddr $GAMEHUB_IP tcp dport 80 dnat to 172.30.177.10:80
        ip daddr $GAMEHUB_IP tcp dport 443 dnat to 172.30.177.11:443
    }
    chain local {
        type nat hook output priority -110; policy accept;
        ip daddr $GAMEHUB_IP tcp dport 80 dnat to 172.30.177.10:80
        ip daddr $GAMEHUB_IP tcp dport 443 dnat to 172.30.177.11:443
    }
}
EOF
} | nft -f -
