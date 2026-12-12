#!/usr/bin/env bash
set -euo pipefail
work_dir=$(cd "$(dirname "$0")" && pwd)
if [[ $# -ne 1 || ! -d "$1" ]]; then
  printf 'Uso: %s <rootfs temporário da imagem Supabase verificada>\n' "$0" >&2
  exit 2
fi
rootfs=$(realpath "$1")
gpg_dir=$(mktemp -d /dev/shm/athlos-restore-proof.XXXXXX)
container=$(basename "$gpg_dir")
ciphertext="$gpg_dir/restore.pgdump.gpg"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  gpgconf --homedir "$gpg_dir" --kill gpg-agent >/dev/null 2>&1 || true
  rm -rf -- "$gpg_dir"
}
trap cleanup EXIT
# The rootless container reads the files of this disposable, user-owned extract.
chmod -R a+rX "$rootfs"
touch "$rootfs/dev/null" "$rootfs/dev/urandom"
docker run --detach --name "$container" --network none   --mount "type=bind,src=$rootfs,dst=/candidate,readonly"   --mount type=bind,src=/dev/null,dst=/candidate/dev/null   --mount type=bind,src=/dev/urandom,dst=/candidate/dev/urandom   --tmpfs /candidate/tmp:rw,exec,mode=1777,size=256m   postgres:17-alpine sleep 1800 >/dev/null
docker inspect --format 'network={{.HostConfig.NetworkMode}} published_ports={{len .HostConfig.PortBindings}}' "$container"
run() {
  docker exec -i "$container" chroot /candidate /usr/bin/env     PATH=/usr/local/bin:/usr/lib/postgresql/bin:/usr/bin:/bin:/sbin "$@"
}
run pg_restore --version
run /bin/bash -euc '
  for port in 55441 55442; do
    install -d -o postgres -g postgres -m 0700 "/tmp/pg$port"
    /sbin/su-exec postgres initdb -D "/tmp/pg$port" --no-instructions --auth=trust --locale=C.UTF-8 >/dev/null
    /sbin/su-exec postgres pg_ctl -w -D "/tmp/pg$port" -l "/tmp/pg$port/server.log" -o "-c listen_addresses= -c unix_socket_directories=/tmp -c port=$port -c wal_level=logical" start >/dev/null
  done
'
for port in 55441 55442; do
  run psql -qAX -v ON_ERROR_STOP=1 -h /tmp -p "$port" -U postgres <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE supabase_auth_admin NOLOGIN;
CREATE ROLE supabase_storage_admin NOLOGIN;
CREATE ROLE supabase_realtime_admin NOLOGIN;
CREATE ROLE athlos_probe_owner NOLOGIN;
SQL
done
run psql -qAX -v ON_ERROR_STOP=1 -h /tmp -p 55441 -U postgres < "$work_dir/restore-fixture.sql"
run psql -qAX -v ON_ERROR_STOP=1 -h /tmp -p 55441 -U postgres <<'SQL'
CREATE ROLE athlos_probe_exporter LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS CONNECTION LIMIT 1;
GRANT pg_read_all_data TO athlos_probe_exporter WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;
ALTER ROLE athlos_probe_exporter SET default_transaction_read_only = on;
SQL
run psql -qAX -v ON_ERROR_STOP=1 -h /tmp -p 55441 -U athlos_probe_exporter -d postgres -c "
  SELECT 'exporter=' || current_user || ' readonly=' || current_setting('transaction_read_only') ||
         ' public_rows=' || (SELECT count(*) FROM public.weekly_probe) ||
         ' auth_rows=' || (SELECT count(*) FROM auth.users);"
gpg --homedir "$gpg_dir" --batch --pinentry-mode loopback --passphrase ''   --quick-generate-key 'ATHLOS synthetic compatibility fixture <athlos-restore-fixture@example.invalid>' default default 1d
run pg_dump --format=custom -h /tmp -p 55441 -U athlos_probe_exporter -d postgres |
  gpg --homedir "$gpg_dir" --batch --trust-model always --recipient athlos-restore-fixture@example.invalid     --output "$ciphertext" --encrypt
expected_sha=$(sha256sum "$ciphertext" | cut -d ' ' -f1)
run pg_dumpall --roles-only --no-role-passwords -h /tmp -p 55441 -U athlos_probe_exporter |
  awk '/^CREATE ROLE athlos_probe_owner;$/ { owner = 1 } / PASSWORD / { password = 1 }
       END { if (!owner || password) exit 1; print "role_inventory_without_passwords_passed" }'
printf '%s  %s\n' "$expected_sha" "$ciphertext" | sha256sum --check --status
gpg --homedir "$gpg_dir" --batch --decrypt "$ciphertext" |
  run pg_restore --exit-on-error -h /tmp -p 55442 -U postgres -d postgres
run psql -qAX -v ON_ERROR_STOP=1 -h /tmp -p 55442 -U postgres < "$work_dir/restore-assertions.sql"
run /bin/bash -euc 'du -sm /tmp/pg55441 /tmp/pg55442'
printf 'synthetic_ciphertext_sha256=%s size=%s\n' "$expected_sha" "$(wc -c < "$ciphertext")"
