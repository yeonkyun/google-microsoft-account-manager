import { useState } from 'react'
import preview from '../../.storybook/preview'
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

export const Showcase = meta.story({ name: '전체 보기' })
