import { PageTitle } from '../shared/ui/PageTitle'
import { Link } from './links'
import { useSession } from './Session'
import s from '../shared/ui/Page.module.css'

const topics = [
  ['계정 등록', '플랫폼을 먼저 고르고 관리할 이메일을 등록하세요. 구독과 프로필은 나중에 연결할 수 있습니다. 시트를 가져올 때 이미 등록된 이메일은 건너뜁니다.',
    [['/settings/platforms','플랫폼 설정'],['/accounts/new','계정 등록'],['/accounts/import','시트 가져오기']]],
  ['요금제와 구독', '같은 상품도 결제 통화가 다르면 요금제를 따로 만드세요. 구독에서 계정을 고른 뒤 실제 결제일과 혜택 종료일을 입력하세요.',
    [['/plans/new','요금제 등록'],['/subscriptions/new','구독 등록'],['/settings/reminders','알림 설정']]],
  ['자리와 이용료', '가족 그룹의 남은 자리와 제공 가능한 기간을 확인하세요. 배정 후보에서 초대 예정일을 바꾸면 첫 회차 금액이 달라집니다. 금액만 조회하면 자리는 그대로 남습니다.',
    [['/groups','가족 그룹 보기'],['/quotes','배정 후보와 금액 확인']]],
  ['입금과 초대', '이메일을 받기 전에도 입금을 기록할 수 있습니다. 초대 메일은 직접 보낸 뒤 구매자 상세에서 발송일을 기록하세요. 초대가 만료돼도 자리는 유지됩니다.',
    [['/buyers/new','구매자 등록'],['/buyers','구매자 찾기']]],
  ['만료와 연장', '구매자 관리에서 입금자를 확인하고 행을 누르면 상세 화면이 열립니다. 통합 검색에서는 이름을 눌러 요약을 볼 수 있습니다. 여러 구독을 함께 연장할 때도 만료일은 따로 계산합니다. 입금을 확인하고 연장을 확정하세요.',
    [['/buyers/expiring','만료 예정 보기'],['/settings/channels','연락 채널 설정']]],
  ['환불과 정산', '환불은 구매자 상세에서 접수하고 송금한 뒤 완료로 기록하세요. 정산에는 실제 입금, 송금한 환불, 확정한 구독비가 반영됩니다.',
    [['/cash','월별 정산 보기'],['/activity','변경 기록 보기']]],
] as const

export function Guide() {
  const {demo} = useSession()
  return <div className={s.page}>
    <div className={s.heading}>
      <PageTitle>이용 안내</PageTitle>
      <Link className={s.secondary} to="/tasks">오늘 할 일 보기</Link>
    </div>
    {demo && <p className={s.note}><strong>체험용 데이터</strong>에는 가상 정보만 입력하세요. 새로고침하면 변경 내용이 사라집니다. 실제 초대나 송금은 이루어지지 않습니다.</p>}
    <div className={s.fields}>
      {topics.map(([title,description,links]) => <section key={title} className={s.panel}>
        <h2>{title}</h2>
        <p>{description}</p>
        <div className={s.actions}>
          {links.map(([to,label]) => <Link className={s.secondary} to={to} key={to}>{label}</Link>)}
        </div>
      </section>)}
    </div>
    <section className={s.panel}>
      <h2>자주 묻는 질문</h2>
      <details><summary>통합 검색 단축키가 있나요?</summary>
        <p>입력칸 밖에서 / 키를 누르면 통합 검색이 열립니다.</p>
      </details>
      <details><summary>빈자리가 있는데 배정 후보에 나오지 않아요.</summary>
        <p>계정의 신규 배정 허용과 상태, 구독의 공유 설정과 제공 기한, 그룹의 정원과 외부 점유 수를 확인하세요. 팀 좌석은 구독 상세에서 별도로 관리합니다.</p>
      </details>
      <details><summary>입금을 저장하다가 연결이 끊겼어요.</summary>
        <p>확인 창에서 같은 요청 재시도를 선택하세요. 이미 닫았다면 구매자와 입금 내역을 먼저 조회하세요. 자리를 배정하지 못한 입금은 해당 구매자의 미배정 입금에서 확인할 수 있습니다.</p>
      </details>
    </section>
  </div>
}
