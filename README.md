# Orbit

여러 플랫폼의 계정, 구독, 공유 그룹과 구매자별 이용 기간을 한곳에서 관리하는 웹 프로젝트입니다. 운영자는 구독이 없는 계정도 등록하고, 입금과 초대 진행 상황을 각각 기록할 수 있습니다.

![대시보드의 만료 예정 구매자, 오늘 할 일과 결제 예정액](frontend/previews/dashboard.png)

[서버 모드로 설치](#서버-모드)하면 데이터가 PostgreSQL에 저장됩니다. 기능을 먼저 살펴보려면 아래 체험 모드를 사용하세요.

## 로컬에서 둘러보기

Node.js 26과 npm이 필요합니다. 저장소 루트에서 실행하세요.

```bash
(cd frontend && npm ci && npm run dev)
```

[대시보드](http://127.0.0.1:5173/)에서 운영자 체험이 시작됩니다. **가상 데이터만 입력하세요.** 새로고침하면 초기 상태로 돌아갑니다. 초대와 송금은 직접 처리한 결과를 기록하는 방식입니다.

| 확인할 업무 | 화면에서 해 볼 일 |
| --- | --- |
| 계정 관리 | 계정 128개 중 일부를 선택해 프로필에 배치하거나, 새 플랫폼을 등록하고 구독 없이 계정을 추가합니다. |
| 구독과 자리 | 요금제에 결제 통화와 공유 방식을 지정합니다. 가족 그룹의 배정 후보와 팀의 등급별 좌석을 각각 확인합니다. |
| 구매자 응대 | `/` 키로 ‘하늘’을 검색하고 구매자 번호로 동명이인을 구분합니다. 이름을 누르면 구독과 입금 요약이 펼쳐집니다. |
| 기간과 정산 | 여러 구독의 만료일을 따로 계산해 한 번에 연장합니다. 월별 입금·환불·지출과 앞으로 결제할 구독비를 확인합니다. |

화면을 수정하기 전 [Orbit 디자인 가이드](frontend/DESIGN.md)에서 컴포넌트 선택과 검증 기준을 확인하세요. [프론트엔드 안내](frontend/README.md)에 Storybook 실행법, 주요 사례와 검증 명령을 정리했습니다. [업무별 둘러보기](frontend/previews/workflows.png)에서 예시 목록을 볼 수 있습니다.

## 서버 모드

Spring Boot가 React 화면과 `/api/v1`을 같은 주소에서 제공합니다. PostgreSQL 16에 운영자와 업무 자료를 저장합니다. 체험 모드의 가상 자료는 가져오지 않습니다.

### 첫 설치

Node.js 26, npm, JDK 21, Python 3, Docker Compose v2 이상을 준비하고 저장소 루트에서 실행하세요. `JAVA_HOME`은 JDK 21 설치 경로로 지정합니다. 아래 예시는 앱을 이 컴퓨터의 `127.0.0.1:8080`에서만 엽니다. DB 포트는 호스트에 공개하지 않습니다.

```bash
(cd frontend && npm ci && npm run build) && (
  set -e
  if [ "$(uname)" = Darwin ]; then
    JAVA_HOME=$(/usr/libexec/java_home -v 21)
    export JAVA_HOME
  fi
  cd backend
  ./gradlew clean bootJar
)
```

빈 설치에서만 실행하세요. 아래 명령은 이미 있는 `.env`를 덮어쓰지 않습니다. 기존 DB를 쓸 때는 설치 당시의 키와 DB 암호가 필요합니다.

```bash
(
set -e
python3 - <<'PY'
import base64, os, secrets
os.umask(0o077)
with open(".env", "x") as env:
    for name in ("POSTGRES_PASSWORD", "ORBIT_DB_PASSWORD"):
        print(name, secrets.token_urlsafe(32), sep="=", file=env)
    print("ORBIT_MASTER_KEY", base64.b64encode(secrets.token_bytes(32)).decode(), sep="=", file=env)
PY
docker compose up -d --wait db
docker compose run --rm app create-operator
docker compose up -d app
)
```

명령창에서 운영자 이메일과 12~128자 비밀번호를 입력합니다. 최초 운영자 생성은 한 번만 가능합니다. [로그인](http://127.0.0.1:8080/login) 후 인증 앱에 QR 코드를 등록하고 6자리 코드를 확인합니다. 다음 실행부터는 `docker compose up -d`를 사용합니다. `docker compose down`은 DB 볼륨을 유지합니다.

다른 PC에서 접속하려면 서버의 앱 포트를 루프백에 둔 채 터널을 엽니다. 다음 명령의 `서버별칭`에는 SSH로 접속할 수 있는 서버 이름을 넣습니다. 브라우저에서 [로컬 터널](http://127.0.0.1:18080/login)을 열고 작업이 끝나면 터미널에서 Ctrl+C로 닫습니다.

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18080:127.0.0.1:8080 서버별칭
```

서버에서 8080 포트를 이미 쓰고 있다면 첫 실행 전에 `.env`에 `ORBIT_PORT=18080`을 추가하고 터널 명령에서 마지막 8080도 18080으로 바꿉니다.

### 업무 흐름

1. 계정에 운영할 플랫폼과 이메일을 등록합니다. 여러 행을 가져올 때는 같은 플랫폼에 이미 있는 계정을 건너뜁니다.
2. 요금제의 결제 통화와 공유 방식을 정하고 계정에 구독을 추가합니다. 가족 그룹에는 공유 가능한 구독을 연결하고, 팀은 등급별로 배정합니다.
3. 신규 배정이 가능한 계정과 기간을 골라 청구액을 확인합니다. 이메일은 입금 뒤에도 입력할 수 있습니다. 자리가 바뀌면 미배정으로 남은 입금을 확인하고 새 신청에 연결합니다.
4. 구매자 상세에서 직접 보낸 초대와 수락 상태, 연장·환불 결과를 기록합니다. 외부 초대, 은행 조회, 송금은 직접 처리합니다. 대시보드에서는 실제 입출금과 앞으로 결제할 비용을 구분합니다.

### 검증

개발용 검사는 JDK 21과 PostgreSQL 16 서버 도구가 필요합니다. `pg_config`가 16 버전인지 확인하고 일반 사용자로 실행하세요. 브라우저 통합 검사에는 앞에서 설치한 프론트 의존성도 필요합니다.

```bash
(cd frontend && npx playwright install --only-shell chromium)
backend/check.sh --workflows
```

[검사 스크립트](backend/check.sh)는 임시 PostgreSQL을 만들고 끝나면 정리합니다. [통합 검사](frontend/browser/live.ts)는 최초 인증, 계정·구독·구매자 등록, 입금·연장·환불과 월별 합계를 검증합니다. 백업을 별도 DB에 복원하고 서버를 다시 시작해 새 세션으로 같은 기록을 읽습니다.

### 백업과 복원

`ORBIT_MASTER_KEY`가 없으면 등록한 인증 앱을 사용할 수 없습니다. 설치 키는 DB 덤프와 분리해 안전하게 보관하세요. 덤프에는 구매자 정보와 비공개 자료가 들어갑니다. 아래 예시는 같은 버전의 앱과 원래 설치 키로 복원하는 방법입니다.

```bash
backup=$(mktemp -d "$HOME/orbit-backup.XXXXXXXX") &&
docker compose exec -T db pg_dump -U orbit -Fc orbit > "$backup/orbit.dump" &&
docker compose exec -T db pg_restore --list < "$backup/orbit.dump" >/dev/null &&
printf '%s\n' "$backup"
```

복원 테스트는 새 Compose 프로젝트의 빈 DB에 실행합니다. 아래 명령은 앞 단계의 `backup` 변수를 사용합니다. 다른 터미널에서는 출력된 백업 디렉터리를 지정하세요.

```bash
restore="orbit-check-$(date +%s)"
docker compose -p "$restore" up -d --wait db &&
docker compose -p "$restore" exec -T db pg_restore -U orbit -d orbit \
  --no-owner --no-privileges --single-transaction < "$backup/orbit.dump" &&
docker compose -p "$restore" exec -T db psql -U orbit -d orbit \
  -c 'SELECT count(*) FROM operator_user'
```

원본 DB는 유지됩니다. [복원 검사](https://www.postgresql.org/docs/16/app-pgrestore.html)에 성공하면 비어 있는 포트에서 같은 앱과 설치 키로 복제본을 열어 계정과 거래 건수, 월별 합계, 비공개 파일을 확인합니다.

```bash
ORBIT_PORT=18082 docker compose -p "$restore" up -d app &&
ORBIT_PORT=18082 docker compose -p "$restore" port app 8080
```

확인을 마치면 `docker compose -p "$restore" down`으로 복제본을 중지합니다. 복제본 볼륨과 백업은 남습니다. 원본을 덮어쓰기 전에는 복원 시점 이후 변경되거나 삭제된 정보도 대조하세요.
