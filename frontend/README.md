# Orbit 프론트엔드 개발 환경

공통 UI와 컴포넌트 테스트를 제공한다. 업무 앱의 진입점과 서버 연동은 아직 없다. 로컬 검증 환경은 Node.js 26.9.0과 npm 11.19.1이다.

## 초기화 확인

프로젝트 루트에서 실행한다.

```bash
cd frontend
npm ci
npm run check
npm test
```

`npm ci`는 `package-lock.json`에 고정된 버전을 설치한다. `npm run check`는 `tsc --noEmit`과 `biome lint .`를 차례로 실행한다. 타입 검사는 현재 설정 파일과 이후 `src/`에 추가할 코드를 대상으로 한다.

- React 19와 TypeScript 7을 사용한다. 화면 경로는 React Router, 서버 데이터는 TanStack Query로 관리할 계획이다.
- Vite의 React 플러그인을 사용한다. Vitest는 jsdom 환경에서 실행하도록 설정했다. 컴포넌트 테스트에는 React Testing Library를 쓴다.

## 공통 컨트롤

| 컴포넌트 | 사용 기준 |
| --- | --- |
| [Button](src/shared/ui/Button.tsx) | 기본 동작은 일반 버튼이다. 제출할 때만 `type="submit"`을 지정한다. 요청 중에는 `loading`으로 재클릭을 막는다. |
| [TextField와 SelectField](src/shared/ui/Field.tsx) | 항상 `label`을 제공한다. 목록 필터는 `compact`로 이름을 화면에서만 숨긴다. `error`가 있으면 `hint` 대신 오류를 연결한다. |
| [StatusBadge](src/shared/ui/StatusBadge.tsx) | `tone`과 함께 상태를 설명하는 문구를 넣는다. 클릭이 필요한 동작에는 버튼을 사용한다. |

[공통 색상·글꼴·간격](src/shared/styles/tokens.css)은 컨트롤에서 함께 불러온다. 글꼴 파일은 npm 의존성으로 제공한다.
