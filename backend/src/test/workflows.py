"""Run against the temporary PostgreSQL cluster created by backend/check.sh."""
import os
import pty
import secrets
import select
import signal
import time
from pathlib import Path

env = os.environ
port = env.get("ORBIT_TEST_PORT", "")
home = Path(env.get("ORBIT_TEST_DIR", "")).resolve()
if (not port.isdecimal() or env.get("SPRING_DATASOURCE_URL") != f"jdbc:postgresql://127.0.0.1:{port}/postgres"
        or not home.name.startswith("orbit-pg.") or not (home / "data/postmaster.pid").is_file()
        or not (home / "db.pass").is_file()
        or env.get("SPRING_DATASOURCE_PASSWORD") != (home / "db.pass").read_text().strip()):
    raise SystemExit("격리된 검증 DB가 필요합니다.")

jar = "build/libs/orbit.jar"
email = "operator@example.invalid"
password = secrets.token_urlsafe(24)
java = str(Path(env["JAVA_HOME"]) / "bin/java") if env.get("JAVA_HOME") else "java"

# The real CLI requires System.console(). Never echo its prompts or the credentials.
pid, terminal = pty.fork()
if not pid:
    os.execlp(java, java, "-jar", jar, "create-operator")
pending = [("운영자 이메일", email), ("비밀번호", password)]
output = b""
deadline = time.monotonic() + 60
try:
    while time.monotonic() < deadline:
        if not select.select([terminal], [], [], 1)[0]:
            continue
        try:
            block = os.read(terminal, 4096)
        except OSError:
            break
        if not block:
            break
        output = (output + block)[-65536:]
        if pending and pending[0][0].encode() in output:
            os.write(terminal, pending.pop(0)[1].encode() + b"\n")
            output = b""
    else:
        os.kill(pid, signal.SIGKILL)
        raise TimeoutError("최초 운영자 등록 시간 초과")
finally:
    os.close(terminal)
    status = os.waitpid(pid, 0)[1]
if pending or status or password.encode() in output:
    raise SystemExit("최초 운영자 등록 검증 실패")

env.update(APP_JAR=jar, TEST_EMAIL=email, TEST_PASSWORD=password)
os.execlp("node", "node", "../frontend/browser/live.ts")
