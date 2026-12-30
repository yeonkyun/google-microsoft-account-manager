#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ $# -gt 1 || ($# -eq 1 && $1 != --workflows) ]]; then
  echo "사용법: $0 [--workflows]" >&2
  exit 2
fi

if [[ $(uname) == Darwin ]]; then
  JAVA_HOME=$(/usr/libexec/java_home -v 21)
fi
if [[ $(pg_config --version) != 'PostgreSQL 16.'* ]]; then
  echo 'PostgreSQL 16의 pg_config를 PATH에 지정하세요.' >&2
  exit 1
fi
if [[ ${1:-} == --workflows ]]; then
  (cd ../frontend && npm run build)
fi
pg=$(pg_config --bindir)
work=$(mktemp -d /tmp/orbit-pg.XXXXXXXX)
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    "$pg/pg_ctl" -D "$work/data" -w -m fast stop >/dev/null || return 1
  fi
  rm -r -- "$work"
}
trap cleanup EXIT

port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$work/db.pass"
"$pg/initdb" -D "$work/data" -E UTF8 --no-locale -U orbit --auth=scram-sha-256 --pwfile="$work/db.pass" >/dev/null
"$pg/pg_ctl" -D "$work/data" -w -l "$work/server.log" -o "-h 127.0.0.1 -k $work -p $port" start >/dev/null

test_env=(
  PATH="$PATH" HOME="$HOME" JAVA_HOME="${JAVA_HOME:-}" LANG="${LANG:-C}"
  ORBIT_TEST_PORT="$port" SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$port/postgres"
  SPRING_DATASOURCE_USERNAME=orbit SPRING_DATASOURCE_PASSWORD="$(<"$work/db.pass")"
  ORBIT_MASTER_KEY="$(python3 -c 'import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())')"
)
env -i "${test_env[@]}" ./gradlew clean build
if [[ ${1:-} == --workflows ]]; then
  env -i "${test_env[@]}" ORBIT_TEST_DIR="$work" python3 src/test/workflows.py
fi
