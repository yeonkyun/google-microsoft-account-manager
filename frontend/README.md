# Orbit 프론트엔드

React 19와 TypeScript로 만든 운영자용 웹 앱이다. React Router가 화면 이동을, TanStack Query가 요청 결과를 관리한다. 로컬 검증 환경은 Node.js 26.9.0과 npm 11.19.1이다.

## 앱 실행

저장소 루트에서 실행한다.

```bash
cd frontend
npm ci
npm run dev
```

[대시보드](http://127.0.0.1:5173/)로 들어가 [이용 안내](http://127.0.0.1:5173/guide)에서 업무를 골라 시작한다. 변경을 이어서 보려면 앱 안의 메뉴로 이동한다.

- **체험 모드**에서는 가상 운영자로 시작한다. 로그아웃한 뒤 ‘체험 시작’과 ‘체험 인증 완료’로 다시 들어갈 수 있다. 예시 자료는 현재 탭의 메모리에만 있어 새로고침하면 초기화된다. 실제 개인정보와 증빙은 입력하지 않는다.
- **서버 모드**에서는 먼저 [설치 절차](../README.md#첫-설치)에 따라 로컬 서버를 8080 포트에서 실행한다. `frontend/`에서 `VITE_MODE=server npm run dev`를 실행하면 [Vite](vite.config.ts)가 `/api` 요청을 `http://127.0.0.1:8080`으로 전달한다. 가상 자료가 섞이지 않으며 서버가 없으면 연결 오류가 표시된다.
- **운영 빌드**는 `npm run build`로 `dist/`에 만든다. [앱](src/main.tsx)은 항상 같은 출처의 [`/api/v1`](src/shared/http/request.ts)을 사용한다. 화면을 변경하면 프론트를 먼저 빌드한 뒤 Spring Boot JAR를 다시 만든다.

## 검증

설치 후 `frontend/`에서 실행한다. 브라우저 설치는 처음 한 번과 Playwright 버전 변경 시 필요하다.

```bash
npm run check
npm test
npm run build
npm run build-storybook
npx playwright install --only-shell chromium
npm run test:browser
```

[CI](../.github/workflows/ci.yml)는 타입·린트와 Vitest 검사를 실행하고 앱과 Storybook을 각각 빌드한다. Linux CI에서는 브라우저 설치에 `--with-deps`를 추가한다.

[브라우저 테스트](playwright.config.ts)는 앞에서 빌드한 `build/storybook/`과 `dist/`를 각각 6127·6128 포트에서 임시로 연다. [업무 화면](browser/stories.pw.ts)에서는 선택 유지, 입금 중복 방지와 일부 화면의 접근성을 검사한다. [운영 빌드](browser/production.pw.ts)에서는 미연결 상태와 가상 API를 통한 로그인·권한 거부·세션 만료를 확인한다.

[서버 통합 검사](browser/live.ts)는 저장소 루트에서 `backend/check.sh --workflows`로 실행한다. 임시 DB에 가상 운영자를 등록하고 실제 React 빌드로 신청·정산·첨부를 저장한 뒤 별도로 복원한 DB에서 다시 확인한다.

## 공통 컨트롤

![입력 오류와 읽기 전용 필드, 버튼과 상태 표시를 비교하는 화면](previews/controls.png)

[Button → 크기 비교](http://127.0.0.1:6006/?path=/story/orbit-button--sizes)에서 문구와 스타일을 바꾸면 세 크기에 함께 적용된다. 개별 예시에서는 Controls의 `size`로 선택한다. PC에서 `size`를 지정하면 미리보기 너비와 관계없이 `small` 32px, `medium` 40px, `large` 48px의 최소 높이를 유지한다. [터치 기기](previews/button-sizes-mobile.png)에서는 작은 버튼과 기본 버튼을 최소 44px로 표시한다. `size`를 생략하면 기존 반응형 규칙을 적용해 PC 40px, 1279px 이하 또는 터치 기기 44px로 표시한다.

[프로필 순서 변경](previews/button-row.png)은 행 왼쪽 손잡이를 끌거나 위아래 방향키로 이동하면 [바로 저장된다](previews/profile-order.png). 손잡이를 눌러 위치를 선택하거나 배치를 해제할 수도 있다. 페이지 이동에는 작은 버튼을 쓴다. 검색, 등록, 취소, 저장은 기본 크기로 맞춘다. [로그인과 인증 화면](previews/button-submit.png)의 주 제출 버튼은 크게 표시한다. 업무 화면에서는 좁은 창이나 터치 환경에서 작은 버튼도 44px 이상을 확보한다.

![작게, 기본, 크게 세 가지 버튼 크기 비교](previews/button-sizes.png)

| 컴포넌트 | 사용 기준 |
| --- | --- |
| [Button](src/shared/ui/Button.tsx) | 기본 동작은 일반 버튼이다. 제출할 때만 `type="submit"`을 지정한다. 요청 중에는 `loading`으로 재클릭을 막는다. |
| [TextField와 SelectField](src/shared/ui/Field.tsx) | 항상 `label`을 제공한다. 목록 필터는 `compact`로 이름을 화면에서만 숨긴다. `error`가 있으면 `hint` 대신 오류를 연결한다. |
| [StatusBadge](src/shared/ui/StatusBadge.tsx) | `tone`과 함께 상태를 설명하는 문구를 넣는다. 클릭이 필요한 동작에는 버튼을 사용한다. |
| [DataTable과 RowChoice](src/shared/ui/DataTable.tsx) | 열마다 `min`과 `max`를 지정하고, 행은 변경되지 않는 `id`로 식별한다. 목록에 표시할 값과 배정 제외 사유는 호출하는 화면에서 결정한다. |

앱과 Storybook은 각 진입점에서 [공통 색상, 글꼴과 간격](src/shared/styles/tokens.css)을 한 번 불러온다. 글꼴 파일은 npm 의존성으로 제공한다.

## Storybook에서 확인하기

[입력창에서 취소와 저장](http://127.0.0.1:6006/?path=/story/orbit-dialog--edit), [겹친 조회창에서 닫기](http://127.0.0.1:6006/?path=/story/orbit-dialog--nested), [저장 응답이 끊겼을 때 재시도](http://127.0.0.1:6006/?path=/story/orbit-buyers--lost-response)를 확인한다. [PC 입력창](previews/dialog-edit.png), [모바일 입력창](previews/dialog-edit-mobile.png), [조회창](previews/dialog-read.png)에서 버튼 위치를 비교할 수 있다.

[대시보드](previews/dashboard-cash.png)에서 입출금 내역이 화면 아래로 이어지면 카드 하단에 아래쪽 꺾쇠가 보인다. [정산의 결제 예정 목록](http://127.0.0.1:6006/?path=/story/orbit-cash--schedule)에서는 [제목과 합계](previews/cash-schedule.png)를 고정하고 목록만 스크롤한다. 목록에 초점을 두고 End를 누르면 마지막 항목에서 꺾쇠가 사라지고 Home을 누르면 다시 나타난다.

[기간별 정산 그래프](http://127.0.0.1:6006/?path=/story/orbit-cash--trend)에서는 정산 월을 기준으로 주간, 월간, 연간 합계를 전환한다. [PC](previews/cash-chart.png)는 거래표 옆에, [모바일](previews/cash-chart-mobile.png)은 요약과 거래표 사이에 표시한다. 막대를 눌러 값을 고정하고 Esc로 해제한다. 표에 입력한 검색어는 그래프와 요약 금액에 영향을 주지 않는다.

화면을 수정하기 전에 [디자인 가이드](DESIGN.md)를 읽는다. [PC 화면](previews/design-guide.png)과 [모바일 화면](previews/design-guide-mobile.png)에서 구성을 미리 볼 수 있다.

별도 터미널에서 `frontend/`로 이동해 `npm run storybook -- --ci`를 실행하고 [업무별 둘러보기](http://127.0.0.1:6006/?path=/story/orbit-overview--workflows)를 연다. 각 사례는 독립된 가상 데이터로 시작한다.

[디자인 가이드](http://127.0.0.1:6006/?path=/story/orbit-overview--design-guide)의 각 항목에서 실제 예시를 연다. 기준을 바꾸면 `DESIGN.md`와 예시, 테스트를 함께 수정한다. 문서에 항목을 추가할 때는 `##` 제목과 `-` 목록을 쓰고 [Overview](src/stories/Overview.stories.tsx)에 예시를 연결한다.

[대시보드](http://127.0.0.1:6006/?path=/story/orbit-dashboard--default)의 결제 예정 카드에 마우스를 올리거나 키보드로 초점을 맞추면 [궤도 애니메이션](previews/forecast-orbit.gif)이 멈춘다. [궤도만 보기](http://127.0.0.1:6006/?path=/story/orbit-dashboard--orbit)에서도 기기의 동작 줄이기 설정을 따른다.

![계정 운영부터 환불 예외까지 여섯 종류의 업무 바로가기](previews/workflows.png)

| 예시 | 확인할 결과 |
| --- | --- |
| [관리 계정 검색](http://127.0.0.1:6006/?path=/story/orbit-plans--account-search) | 구독 추가와 그룹 추가에서 목록을 열거나 이메일 일부를 입력한다. 방향키와 Enter로 계정을 선택하고 Esc로 검색을 취소한다. |
| [입금자로 동명이인 구분](http://127.0.0.1:6006/?path=/story/orbit-buyers--same-name) | 입금자와 가까운 만료일을 확인하고 행을 누르면 상세가 열린다. 목록으로 돌아오면 검색 조건이 유지된다. |
| [받아 둔 연장료 연결](http://127.0.0.1:6006/?path=/story/orbit-buyers--prepaid) | 구매자와 입금을 대조한 뒤 연장한다. 기존 입금이 한 번만 합산된다. |
| [기존 자리에 구독 추가](http://127.0.0.1:6006/?path=/story/orbit-buyers--existing-seat) | 등록을 확정하면 같은 자리에 두 구독이 연결된다. |
| [오류 알림](http://127.0.0.1:6006/?path=/story/orbit-alert--stack) | 입력, 파일, 연결 오류를 차례로 누른다. 알림에 마우스를 올려 펼치거나 키보드로 닫아도 원래 위치의 안내가 남는다. [모바일 예시](previews/error-toast.png) |
| [저장 후 응답 유실](http://127.0.0.1:6006/?path=/story/orbit-buyers--lost-response) | ‘같은 요청 재시도’를 누르면 한 건의 구매와 입금을 확인할 수 있다. |
| [전액 환불한 신청 취소](http://127.0.0.1:6006/?path=/story/orbit-buyers--returned) | 사유를 입력해 변경한다. 입금·환불 기록은 남으며 자리 반환을 별도로 확인한다. |

도구 모음에서 **Viewport size**를 눌러 PC 1920×945, 노트북 1280×800, 태블릿 820×1180, 아이폰 390×844, 소형 화면 320×720으로 전환한다. 미리보기 공간이 작으면 높이가 줄어들 수 있다. 하단 패널을 닫고, 실제 브라우저 크기로 확인할 때는 앱을 별도 창으로 연다. **Reset viewport**로 창에 맞춰 보는 상태로 돌아간다.

![Storybook 도구 모음에서 태블릿 크기를 고른 화면](previews/viewports.png)

[공통 컴포넌트](http://127.0.0.1:6006/?path=/story/orbit-overview--showcase)에서는 다음 동작을 비교한다.

- 복구 이메일을 `contact@example.invalid`로 바꾸면 오류가 사라진다. 창 폭을 줄였을 때 입력값과 선택이 남는지 확인한다.
- 업무 구분에서 ‘계정’을 선택하고 ‘정상’을 검색한다. ‘필터 초기화’는 검색 조건만 지우고, ‘예시 초기화’는 모든 값을 처음 상태로 돌린다.
- 왼쪽에서 각 컴포넌트를 열면 기본·비활성·오류 등의 상태를 개별적으로 확인할 수 있다.

## 공통 표

[계정 관리](previews/accounts.png)와 [구매자 관리](previews/buyers-mobile.png)처럼 표가 페이지의 중심이면 `heading="h1"`을 지정한다. 현재 페이지 제목은 [이동 경로](previews/breadcrumbs.png)의 마지막 요소로 표시한다. `actions`는 제목과 함께 패널 위에 둔다. 건수, 검색 조건과 `tools`는 패널 안에 표시한다. [조회 중](http://127.0.0.1:6006/?path=/story/orbit-buyers--list-loading)에도 위치를 유지한다. 대시보드의 부분 목록은 기본값인 `h2`를 써서 패널 안에 제목을 둔다. 페이지나 탭에서 이미 설명한 표는 `heading="hidden"`을 사용한다. `title`은 스크린 리더가 읽는 표 이름으로 남는다.

행을 누르면 이동하는 목록에는 `rowAction`으로 `label`과 `to`를 전달한다. [연락 채널](previews/settings-channel-mobile.png)처럼 편집 창을 여는 행에는 `onClick`을 전달한다. 오른쪽 화살표와 행 전체가 하나의 조작 대상이다. 체크박스, 이메일 복사, 요약 펼치기는 따로 동작한다. 금액 확정이나 영구 삭제는 확인 창에서 처리한다.

![배정 후보에서 선택한 행과 제외한 행의 비교](previews/data-table.png)

[배정 후보 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--candidates)에서 한 행을 선택한 뒤 창을 줄여 본다. 열의 최소 너비 합계가 실제 표 안쪽보다 크거나 창이 767px 이하이면 카드로 전환한다. 같은 행과 입력 요소를 계속 사용해 선택을 유지한다.

[페이지 이동 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--pages)에서 페이지를 넘겨도 선택한 계정은 유지된다. 필터를 바꾸면 첫 페이지로 돌아가고 선택을 해제한다. [TablePagination](src/shared/ui/TablePagination.tsx)에 현재 페이지와 전체 검색 결과의 선택 가능한 ID를 구분해서 전달한다. 전체 대상 목록이 확정된 경우에만 `allIds`를 제공한다.

![가상 계정 128개 중 첫 페이지와 선택 범위](previews/pagination.png)

[통합 검색의 구매자 요약 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--details)에서 같은 이름의 두 구매자를 번갈아 선택해 본다. 만료일 정렬이나 화면 폭이 바뀌어도 같은 구매자의 구독과 입금 합계를 표시한다. 새로 검색하면 요약을 닫는다.

`details`를 지정하면 첫 번째 열이 펼침 버튼이 된다. 첫 셀에는 이름과 번호처럼 읽을 내용만 넣는다. 호출 화면에서 `openId`와 정렬을 관리하고 정렬 기준 열에 `sort`를 지정한다. 긴 이메일은 펼친 영역의 [CopyValue](src/shared/ui/CopyValue.tsx)에서 원문을 확인하고 복사할 수 있다.

![이름이 같은 가상 구매자 중 한 명의 구독 두 건과 입금 합계](previews/row-details.png)
