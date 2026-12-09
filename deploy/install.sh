#!/bin/bash
# One-time setup of the DeshMap service folder on a server. Safe to run again.
#   ~/services/deshmap/{node,releases,bin,data,exports} (app is a link to the running release, made by deploy.sh)  and  ~/services/deshmap/deshmap.env (mode 600)
# Needs: docker, curl, tar, openssl. Does not need root.
set -euo pipefail
S=$HOME/services/deshmap
NODE_VERSION=${NODE_VERSION:-24.19.0}
PNPM_VERSION=${PNPM_VERSION:-10.28.0}
mkdir -p "$S"/{releases,bin,data/basemap,data/uploads,exports}

if [ ! -x "$S/node/bin/node" ]; then
  t=$(mktemp -d)
  base=https://nodejs.org/dist/v$NODE_VERSION
  curl -fsSL -o "$t/node.tar.xz" "$base/node-v$NODE_VERSION-linux-x64.tar.xz"
  curl -fsSL -o "$t/SHASUMS256.txt" "$base/SHASUMS256.txt"
  (cd "$t" && grep " node-v$NODE_VERSION-linux-x64.tar.xz\$" SHASUMS256.txt | sed 's/node-v.*/node.tar.xz/' | sha256sum -c -)
  mkdir -p "$S/node" && tar -xJf "$t/node.tar.xz" -C "$S/node" --strip-components=1
  rm -rf "$t"
fi
export PATH=$S/node/bin:$PATH
[ -x "$S/node/bin/pnpm" ] || npm install -g "pnpm@$PNPM_VERSION"

if [ ! -f "$S/deshmap.env" ]; then
  umask 077
  pw=$(openssl rand -hex 24)
  cat > "$S/deshmap.env" <<ENV
DATABASE_URL=postgres://deshmap:${pw}@127.0.0.1:55435/deshmap
DESHMAP_PG_PASSWORD=${pw}
DESHMAP_DATA_DIR=$S/data
DESHMAP_EXPORT_DIR=$S/exports
DESHMAP_PREVIEW_KEY=$(openssl rand -hex 16)
DESHMAP_SESSION_KEY=$(openssl rand -hex 32)
DESHMAP_ADMIN_KEY=$(openssl rand -hex 24)
ENV
  chmod 600 "$S/deshmap.env"
  umask 022
fi

# The nightly backup (deploy/backup.sh) encrypts to an age key kept beside the settings file; without
# it every backup would fail (review round 1, 9 Dec 2026). Kept off the server too: back the key file
# up somewhere safe by hand, or nothing encrypted with it can be read again.
if ! grep -q '^DESHMAP_BACKUP_KEY_FILE=' "$S/deshmap.env"; then
  command -v age-keygen >/dev/null || { echo "install age (age-keygen) first: the backup needs it" >&2; exit 1; }
  if [ ! -f "$S/backup-key.txt" ]; then
    umask 077
    age-keygen -o "$S/backup-key.txt" 2>/dev/null
    umask 022
  fi
  chmod 600 "$S/backup-key.txt"
  echo "DESHMAP_BACKUP_KEY_FILE=$S/backup-key.txt" >> "$S/deshmap.env"
  echo "made the backup key $S/backup-key.txt: copy it somewhere safe, off this server"
fi
# The public address (passkeys, the same-origin check, share previews); deploy.sh refuses without it.
grep -q '^DESHMAP_ORIGIN=' "$S/deshmap.env" || echo "set DESHMAP_ORIGIN=https://<the site's address> in $S/deshmap.env before deploying"
set -a; . "$S/deshmap.env"; set +a

if ! docker ps -a --format '{{.Names}}' | grep -qx deshmap-pg; then
  docker run -d --name deshmap-pg --restart unless-stopped --shm-size=1g \
    -v deshmap-pgdata:/var/lib/postgresql/data -p 127.0.0.1:55435:5432 \
    -e POSTGRES_USER=deshmap -e POSTGRES_PASSWORD="$DESHMAP_PG_PASSWORD" -e POSTGRES_DB=deshmap \
    postgis/postgis:16-3.5 -c shared_buffers=2GB -c work_mem=64MB -c maintenance_work_mem=1GB \
    -c max_wal_size=8GB -c effective_cache_size=8GB -c random_page_cost=1.1 >/dev/null
fi
echo "service folder ready: $S"
