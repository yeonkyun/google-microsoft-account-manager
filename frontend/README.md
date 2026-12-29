# Orbit 프론트엔드 개발 환경

공통 UI와 컴포넌트 테스트를 제공한다. 업무 앱의 진입점과 서버 연동은 아직 없다. 로컬 검증 환경은 Node.js 26.9.0과 npm 11.19.1이다.

## 초기화 확인

프로젝트 루트에서 실행한다.

```bash
cd frontend
npm ci
npm run check
npm test
npm run build-storybook
```

[Frontend 검사](../.github/workflows/ci.yml)는 위 순서대로 의존성 설치, TypeScript·Biome 검사, Vitest 테스트와 Storybook 정적 빌드를 실행한다. 정적 파일은 `build/storybook/`에 생성하고 앱 배포용 `dist/`와 분리한다.

- React 19와 TypeScript 7을 사용한다. 화면 경로는 React Router, 서버 데이터는 TanStack Query로 관리할 계획이다.
- Vite의 React 플러그인을 사용한다. Vitest는 jsdom 환경에서 실행하도록 설정했다. 컴포넌트 테스트에는 React Testing Library를 쓴다.

## 공통 컨트롤

![입력 오류와 읽기 전용 필드, 버튼과 상태 표시를 비교하는 화면](previews/controls.png)

| 컴포넌트 | 사용 기준 |
| --- | --- |
| [Button](src/shared/ui/Button.tsx) | 기본 동작은 일반 버튼이다. 제출할 때만 `type="submit"`을 지정한다. 요청 중에는 `loading`으로 재클릭을 막는다. |
| [TextField와 SelectField](src/shared/ui/Field.tsx) | 항상 `label`을 제공한다. 목록 필터는 `compact`로 이름을 화면에서만 숨긴다. `error`가 있으면 `hint` 대신 오류를 연결한다. |
| [StatusBadge](src/shared/ui/StatusBadge.tsx) | `tone`과 함께 상태를 설명하는 문구를 넣는다. 클릭이 필요한 동작에는 버튼을 사용한다. |
| [DataTable과 RowChoice](src/shared/ui/DataTable.tsx) | 열마다 `min`과 `max`를 지정하고, 행은 변경되지 않는 `id`로 식별한다. 목록에 표시할 값과 배정 제외 사유는 호출하는 화면에서 결정한다. |

[공통 색상·글꼴·간격](src/shared/styles/tokens.css)은 컨트롤에서 함께 불러온다. 글꼴 파일은 npm 의존성으로 제공한다.

## Storybook에서 확인하기

`frontend/`에서 `npm run storybook`을 실행한 뒤 [전체 보기](http://127.0.0.1:6006/?path=/story/orbit-overview--showcase)를 연다. 가상 데이터만 사용하며 입력값을 서버에 저장하지 않는다.

- 복구 이메일을 `contact@example.invalid`로 바꾸면 오류가 사라진다. 창 폭을 줄였을 때 입력값과 선택이 남는지 확인한다.
- 업무 구분에서 ‘계정’을 선택하고 ‘정상’을 검색한다. ‘필터 초기화’는 검색 조건만 지우고, ‘예시 초기화’는 모든 값을 처음 상태로 돌린다.
- 왼쪽에서 각 컴포넌트를 열면 기본·비활성·오류 등의 상태를 개별적으로 확인할 수 있다.

## 공통 표

![배정 후보에서 선택한 행과 제외한 행의 비교](previews/data-table.png)

[배정 후보 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--candidates)에서 한 행을 선택한 뒤 창을 줄여 본다. 열의 최소 너비 합계가 실제 표 안쪽보다 크거나 창이 767px 이하이면 카드로 전환한다. 같은 행과 입력 요소를 계속 사용해 선택을 유지한다.

[페이지 이동 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--pages)에서 페이지를 넘겨도 선택한 계정은 유지된다. 필터를 바꾸면 첫 페이지로 돌아가고 선택을 해제한다. [TablePagination](src/shared/ui/TablePagination.tsx)에 현재 페이지와 전체 검색 결과의 선택 가능한 ID를 구분해서 전달한다. 전체 대상 목록이 확정된 경우에만 `allIds`를 제공한다.

![가상 계정 128개 중 첫 페이지와 선택 범위](previews/pagination.png)

[구매자 요약 예시](http://127.0.0.1:6006/?path=/story/orbit-datatable--details)에서 같은 이름의 두 구매자를 번갈아 선택해 본다. 만료일 정렬이나 화면 폭이 바뀌어도 같은 구매자의 구독과 입금 합계를 표시한다. 새로 검색하면 요약을 닫는다.

`details`를 지정하면 첫 번째 열이 펼침 버튼이 된다. 첫 셀에는 이름과 번호처럼 읽을 내용만 넣는다. 호출 화면에서 `openId`와 정렬을 관리하고 정렬 기준 열에 `sort`를 지정한다. 긴 이메일은 펼친 영역의 [CopyValue](src/shared/ui/CopyValue.tsx)에서 원문을 확인하고 복사할 수 있다.

![이름이 같은 가상 구매자 중 한 명의 구독 두 건과 입금 합계](previews/row-details.png)
