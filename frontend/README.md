# Orbit 프론트엔드 개발 환경

이 디렉터리에는 의존성과 개발 도구 설정이 있다. 제품 진입점·화면·테스트 코드는 아직 없다. 로컬 검증 환경은 Node.js 26.9.0과 npm 11.19.1이다.

## 초기화 확인

프로젝트 루트에서 실행한다.

```bash
cd frontend
npm ci
npm run check
```

`npm ci`는 `package-lock.json`에 고정된 버전을 설치한다. `npm run check`는 `tsc --noEmit`과 `biome lint .`를 차례로 실행한다. 타입 검사는 현재 설정 파일과 이후 `src/`에 추가할 코드를 대상으로 한다.

- React 19와 TypeScript 7을 사용한다. 화면 경로는 React Router, 서버 데이터는 TanStack Query로 관리할 계획이다.
- Vite의 React 플러그인을 사용한다. Vitest는 jsdom 환경에서 실행하도록 설정했다. 컴포넌트 테스트에는 React Testing Library를 쓴다.
- 앱 진입점과 첫 테스트를 추가할 때 해당 실행·빌드·테스트 명령을 등록한다. 현재 `check`는 제품 빌드나 화면 테스트를 대신하지 않는다.
