#!/bin/bash
# wait.sh THEME — returns when the page has posted THEME's images (or after 20 min: TIMEOUT = go inspect the chat)
L="$(dirname "$(readlink -f "$0")")/out/_log.txt"
for i in $(seq 1 240); do grep -q "theme=$1 " "$L" 2>/dev/null && { grep "theme=$1 " "$L" | tail -1 | cut -c1-700; exit 0; }; sleep 5; done; echo TIMEOUT
