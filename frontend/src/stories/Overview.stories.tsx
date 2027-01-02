import { useState } from 'react'
import preview from '../../.storybook/preview'
import guide from '../../DESIGN.md?raw'
import { Button } from '../shared/ui/Button'
import { SelectField, TextField } from '../shared/ui/Field'
import orbit from '../shared/ui/icons/orbit.svg'
import plus from '../shared/ui/icons/plus.svg'
import { StatusBadge } from '../shared/ui/StatusBadge'
import styles from './Overview.module.css'

const statuses = [
  ['계정', '정상', 'success'],
  ['구독', '만료 예정', 'warning'],
  ['계정', '정지', 'danger'],
  ['입금', '입금 확인', 'info'],
  ['구독', '선택됨', 'selected'],
  ['입금', '미확인', 'neutral'],
] as const

function Examples() {
  const [action, setAction] = useState('')
  const [invalid, setInvalid] = useState(true)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const matches = statuses.filter(([category, label]) =>
    (!group || group === category) && label.includes(query.trim()),
  )

  return (
    <div className={styles.sheet}>
      <section>
        <h2>버튼<small>Button</small></h2>
        <div>
          <div className={styles.row}>
            <Button onClick={() => setAction('구매자 등록')}><img src={plus} alt="" />구매자 등록</Button>
            <Button variant="secondary" onClick={() => setAction('취소')}>취소</Button>
            <Button variant="soft" onClick={() => setAction('상세 보기')}>상세 보기</Button>
            <Button variant="danger" onClick={() => setAction('삭제')}>삭제</Button>
            <Button loading>저장 중</Button>
            <Button disabled>비활성</Button>
          </div>
          <p role="status">{action && `‘${action}’ 버튼을 눌렀습니다. `}예시 데이터는 저장되지 않습니다.</p>
        </div>
      </section>
      <section>
        <h2>입력 필드<small>TextField</small></h2>
        <div className={styles.fields}>
          <TextField label="계정 이메일" type="email" defaultValue="orbit.101@example.invalid" required />
          <TextField
            label="복구 이메일" type="email" defaultValue="orbit@"
            error={invalid ? '이메일 형식을 확인하세요.' : undefined}
            onChange={event => setInvalid(event.currentTarget.validity.typeMismatch)}
          />
          <TextField label="구매자 번호" defaultValue="B-0101" readOnly hint="읽기 전용" />
        </div>
      </section>
      <section>
        <h2>선택 필드<small>SelectField</small></h2>
        <div className={styles.fields}>
          <SelectField label="플랫폼" required>
            <option>Google</option>
            <option>Microsoft</option>
          </SelectField>
          <SelectField label="공유 방식">
            <option>그룹 전체</option>
            <option>구성원별</option>
            <option>공유 없음</option>
          </SelectField>
          <SelectField label="브라우저 프로필" disabled>
            <option>미배정</option>
          </SelectField>
        </div>
      </section>
      <section>
        <h2>상태 표시<small>StatusBadge</small></h2>
        <div>
          <div className={styles.filters}>
            <TextField compact type="search" label="상태 검색" placeholder="상태 이름 검색"
              value={query} onChange={event => setQuery(event.currentTarget.value)} />
            <SelectField compact label="업무 구분" value={group} onChange={event => setGroup(event.currentTarget.value)}>
              <option value="">전체 업무</option>
              <option>계정</option>
              <option>구독</option>
              <option>입금</option>
            </SelectField>
            <Button variant="secondary" onClick={() => { setGroup(''); setQuery('') }}>필터 초기화</Button>
          </div>
          <div className={styles.row} aria-live="polite">
            {matches.length === 0 && '조건에 맞는 상태가 없습니다.'}
            {matches.map(([, label, tone]) => <StatusBadge key={label} tone={tone}>{label}</StatusBadge>)}
          </div>
        </div>
      </section>
    </div>
  )
}

function Overview() {
  const [version, setVersion] = useState(0)
  return (
    <main className={styles.canvas}>
      <div className={styles.content}>
        <header>
          <span className={styles.brand}><img src={orbit} alt="" />Orbit</span>
          <h1>공통 컴포넌트</h1>
          <Button variant="secondary" onClick={() => setVersion(version + 1)}>예시 초기화</Button>
        </header>
        <Examples key={version} />
      </div>
    </main>
  )
}

const meta = preview.meta({
  title: 'Orbit/Overview',
  component: Overview,
  parameters: { layout: 'fullscreen' },
})

const sections = [
  ['계정 운영', '계정과 구독', [
    ['accounts--list','계정 목록'],
    ['accounts--profiles','프로필 계정 순서 바꾸기'],
    ['dialog--edit','입력창의 취소와 저장'],
    ['dialog--nested','겹쳐 열린 조회창 닫기'],
    ['accounts--preview','가져오기 전 중복 확인'],
    ['accounts--impact','인증이 필요한 계정'],
    ['navigation--breadcrumbs','이동 경로에서 이전 화면 열기'],
    ['accounts--conflict','다른 화면의 수정과 내 메모 비교'],
    ['plans--benefit','혜택 종료와 결제 일정'],
    ['accounts--archived-billing','보관 계정의 결제 일정'],
    ['accounts--blocked','영구 삭제 보류'],
  ]],
  ['자리 배정', '가족과 팀', [
    ['groups--shared','구독 두 개를 공유하는 그룹'],
    ['groups--per-plan','상품별 배정 제외 사유'],
    ['groups--address-check','초대 주소와 이전 구매자 대조'],
    ['groups--invite','초대 만료와 자리 유지'],
    ['groups--unknown','외부 점유가 미확인인 그룹'],
    ['plans--staff','초대 즉시 좌석 차감'],
    ['plans--on-accept','수락 시 좌석 차감'],
  ]],
  ['구매자 응대', '문의와 입금', [
    ['search--suggestions','통합 검색 추천어 선택'],
    ['dashboard--search','같은 이름의 구매자 찾기'],
    ['buyers--quote','배정 후보와 일할 계산'],
    ['buyers--existing-seat','기존 자리에 구독 추가'],
    ['buyers--paid','이메일보다 먼저 받은 입금'],
    ['buyers--lost-response','입금 저장 후 응답이 끊긴 경우'],
    ['buyers--transfer','안내 금액과 다른 입금'],
    ['buyers--delayed','초대 차액 환불과 연장 차감'],
  ]],
  ['이용 기간', '만료와 연장', [
    ['textfield--bounded-date','선택할 수 있는 날짜 범위'],
    ['dashboard--expiry','만료일별 구매자 확인'],
    ['buyers--expiring','만료 예정 구매자'],
    ['buyers--renew','연장할 두 구독 합산'],
    ['buyers--prepaid','미리 받은 연장료 연결'],
    ['buyers--renewed','입금 확인 후 두 구독 연장'],
    ['buyers--correction','연장하지 않는 구독'],
    ['groups--in-use','이용 기간이 남은 자리'],
    ['buyers--refund','환불 요청 접수'],
  ]],
  ['운영 관리', '정산과 설정', [
    ['cash--overview','월별 입출금과 결제 예정'],
    ['cash--trend','주간, 월간, 연간 입금 추이'],
    ['plans--expense','카드 청구액 확정'],
    ['plans--recorded','구독비 중복 등록 방지'],
    ['settings--platforms','플랫폼 추가'],
    ['settings--platform-icon','플랫폼 아이콘 미리보기'],
    ['settings--channels','구매자 연락 채널 설정'],
    ['plans--reminders','종류별 알림 설정'],
    ['activity--history','열람과 변경 기록'],
  ]],
  ['예외 상황', '다시 시작하기', [
    ['dashboard--empty','첫 사용과 비어 있는 목록'],
    ['dashboard--retry','조회 실패 후 다시 시도'],
    ['alert--stack','오류 알림 펼치기와 닫기'],
    ['session--expired','세션 만료와 다시 로그인'],
    ['session--denied','접근 권한 다시 확인'],
    ['buyers--returned','전액 환불한 신청 취소'],
    ['navigation--not-found','잘못된 주소에서 복귀'],
    ['datatable--loading','목록을 불러오는 중'],
  ]],
] as const

function story(key:string) { return `./?path=/story/orbit-${key}` }

const examples:Record<string,[string,string]> = {
  '작업 순서':['overview--showcase','공통 컴포넌트'],
  '간격과 글자':['statusbadge--account','상태와 색상'],
  '제목과 요약':['metricgroup--default','요약 패널'],
  '버튼과 입력':['button--sizes','크기 비교'],
  '표와 정렬':['cash--overview','정산 거래일'],
  '도움말과 오류':['help--default','도움말'],
  '기간과 금액':['buyers--renew','연장 합계'],
  '로딩과 긴 목록':['datatable--loading','표 불러오기'],
  '좁은 화면':['buyers--enroll','구매자 등록'],
  '변경 후 확인':['dashboard--default','대시보드'],
}

// DESIGN.md는 섹션 제목과 한 줄짜리 목록으로만 구성한다.
const [title,...chapters] = guide.trim().split(/^## /m)

function DesignGuidePage() {
  return <main className={styles.canvas}>
    <div className={styles.content}>
      <header>
        <span className={styles.brand}><img src={orbit} alt="" />Orbit</span>
        <h1>{title.replace(/^# Orbit /,'').trim()}</h1>
        <a className={styles.shortcut} href={story('overview--workflows')} target="_top">업무별 둘러보기</a>
      </header>
      <div className={`${styles.sheet} ${styles.guide}`}>
        {chapters.map(chapter => {
          const [heading,...rules] = chapter.trim().split(/^- /m).map(line => line.trim())
          const example = examples[heading]
          return <section key={heading}>
            <div>
              <h2>{heading}</h2>
              {example && <a className={styles.shortcut} href={story(example[0])} target="_top">{example[1]} <span aria-hidden="true">›</span></a>}
            </div>
            <ul>{rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
          </section>
        })}
      </div>
    </div>
  </main>
}

function WorkflowsPage() {
  return <main className={styles.canvas}>
    <div className={styles.content}>
      <header>
        <span className={styles.brand}><img src={orbit} alt="" />Orbit</span>
        <h1>업무별 둘러보기</h1>
        <a className={styles.shortcut} href={story('overview--design-guide')} target="_top">디자인 가이드</a>
        <a className={styles.shortcut} href={story('overview--showcase')} target="_top">공통 컴포넌트</a>
      </header>
      <div className={styles.intro}>
        <div><strong>운영 화면 체험</strong>
          <p>가상 데이터로 직접 조작할 수 있습니다. 다른 예시로 이동하면 변경 내용이 초기화됩니다.</p>
        </div>
        <a href={story('dashboard--default')} target="_top">대시보드 열기 <span aria-hidden="true">→</span></a>
      </div>
      <nav className={styles.topics} aria-label="업무 예시">
        {sections.map(([group,title,links]) => <section key={group}>
          <small>{group}</small><h2>{title}</h2>
          {links.map(([id,label]) => <a key={id} target="_top" href={story(id)}>{label}<span aria-hidden="true">›</span></a>)}
        </section>)}
      </nav>
    </div>
  </main>
}

export const Workflows = meta.story({ name: '업무별 둘러보기', render:() => <WorkflowsPage /> })
export const DesignGuide = meta.story({ name: '디자인 가이드', render:() => <DesignGuidePage /> })
export const Showcase = meta.story({ name: '공통 컴포넌트' })
