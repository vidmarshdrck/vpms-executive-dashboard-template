#!/usr/bin/env bash
set -euo pipefail

source_dir=/home/shadrickvidmar/Projects/vhpms-release-e0156ac
sha=$(git -C "$source_dir" rev-parse HEAD)
release_dir="/var/www/vhpms/releases/$sha"
site=/etc/nginx/sites-available/vidmar.tech
unit=/etc/systemd/system/ve-assistant.service

test "$(id -u)" -eq 0 || { echo 'Run with sudo on the VPS.' >&2; exit 1; }
git -C "$source_dir" merge-base --is-ancestor a9cfa3c HEAD || { echo 'The live hotfix is missing from this checkout.' >&2; exit 1; }
test -s "$source_dir/dist/index.html"
test -s "$source_dir/server/ve-assistant.js"

install -d -m 755 "$release_dir"
cp -a "$source_dir/dist/." "$release_dir/"
previous=$(readlink -f /var/www/vhpms/current || true)
printf '{"sha":"%s","previous":"%s"}\n' "$sha" "$previous" > "$release_dir/deployment.json"
install -m 644 "$source_dir/deploy/ve-assistant.service" "$unit"
cp -a "$site" "${site}.before-ve-assistant"

python3 - "$site" <<'PY'
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
source = path.read_text()
if 'location ^~ /vhpms/assistant/' not in source:
    anchor = '    location ^~ /vhpms/ {'
    if source.count(anchor) != 1:
        raise SystemExit('Could not locate the unique VPMS nginx route.')
    block = '''    location ^~ /vhpms/assistant/ {
        proxy_pass http://127.0.0.1:8098/;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 75s;
        client_max_body_size 100k;
        add_header Cache-Control "no-store" always;
    }
'''
    path.write_text(source.replace(anchor, block + anchor, 1))
PY

systemctl daemon-reload
systemctl enable --now ve-assistant.service
ready=false
for attempt in $(seq 1 15); do
    if curl --fail --silent http://127.0.0.1:8098/health >/dev/null; then ready=true; break; fi
    sleep 1
done
if [ "$ready" != true ]; then
    systemctl status ve-assistant.service --no-pager >&2 || true
    echo 'VE assistant did not become healthy; VPMS release was not switched.' >&2
    exit 1
fi
if ! nginx -t; then
    cp -a "${site}.before-ve-assistant" "$site"
    nginx -t
    echo 'Nginx configuration was restored; VPMS release was not switched.' >&2
    exit 1
fi
systemctl reload nginx
ln -sfn "$release_dir" /var/www/vhpms/current.next
mv -Tf /var/www/vhpms/current.next /var/www/vhpms/current
echo "Activated VPMS release $sha."
