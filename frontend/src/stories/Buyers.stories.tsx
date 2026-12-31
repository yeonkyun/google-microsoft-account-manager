import { expect } from 'storybook/test'
import preview from '../../.storybook/preview'
import { day, shiftDay } from '../shared/dates'
import { Demo } from './Demo'

const meta = preview.meta({ title:'Orbit/Buyers',parameters:{layout:'fullscreen'} })
export const Quote = meta.story({ name:'배정 가능 계정별 금액',render:() => <Demo path="/quotes?plan=2" /> })
export const Enroll = meta.story({ name:'구매자 등록',render:() => <Demo path="/buyers/new" /> })
export const ExistingSeat = meta.story({
  name:'기존 자리에 구독 추가',render:() => <Demo path="/buyers/buyer-00413" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('link',{name:'추가 신청'}))
    await userEvent.selectOptions(await canvas.findByRole('combobox',{name:'배정할 자리'}),'3')
    await userEvent.click(canvas.getByRole('checkbox',{name:/기존 정보와 대조/}))
    const payer = canvas.getByLabelText(/^입금자명/)
    await userEvent.clear(payer)
    await userEvent.type(payer,'추가 신청인')
    const next = canvas.queryByRole('button',{name:'구독과 자리 선택'})
    if (next) {
      await userEvent.click(next)
      await userEvent.click(canvas.getByRole('button',{name:'금액과 입금 확인'}))
    }
    await userEvent.click(canvas.getByRole('button',{name:'금액 확인'}))
    await canvas.findByText(/기존 2번 자리 사용, 추가 점유 없음/)
  },
})
export const Paid = meta.story({
  name:'초대 이메일보다 먼저 받은 입금',render:() => <Demo path="/buyers/new" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.type(await canvas.findByRole('textbox',{name:'카카오톡 닉네임'}),'새봄')
    await userEvent.type(canvas.getByRole('textbox',{name:'입금자명'}),'예시 입금자')
    const next = canvas.queryByRole('button',{name:'구독과 자리 선택'})
    if (next) await userEvent.click(next)
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'요금제'}),'2')
    if (next) await userEvent.click(canvas.getByRole('button',{name:'금액과 입금 확인'}))
    await userEvent.click(await canvas.findByRole('checkbox',{name:'입금을 확인했습니다'}))
    await userEvent.click(canvas.getByRole('button',{name:'금액 확인'}))
  },
})
export const List = meta.story({ name:'구매자 목록',render:() => <Demo path="/buyers" /> })
export const ListLoading = meta.story({ name:'구매자 목록 불러오는 중',render:() => <Demo path="/buyers" loading /> })
export const LostResponse = meta.story({
  name:'선입금 등록 후 응답이 끊긴 경우', render:() => <Demo path="/buyers/new" failure="lost" />,
  play:async context => {
    await Paid.play(context)
    const {canvas,userEvent} = context
    await userEvent.click(await canvas.findByRole('button',{name:'등록 확정'}))
    await canvas.findByRole('button',{name:'같은 요청 재시도'})
  },
})
export const Delayed = meta.story({
  name:'선입금 후 초대가 하루 늦은 경우',render:() => <Demo path="/buyers/new" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.type(await canvas.findByRole('textbox',{name:'카카오톡 닉네임'}),'바다')
    await userEvent.type(canvas.getByRole('textbox',{name:'입금자명'}),'예시 입금자')
    await userEvent.type(canvas.getByLabelText('초대 이메일'),'late@example.invalid')
    const next = canvas.queryByRole('button',{name:'구독과 자리 선택'})
    if (next) await userEvent.click(next)
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'요금제'}),'2')
    const date = canvas.getByLabelText(/초대 예정일/)
    await userEvent.clear(date)
    await userEvent.type(date,shiftDay(day(),-1))
    if (next) await userEvent.click(canvas.getByRole('button',{name:'금액과 입금 확인'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:'입금을 확인했습니다'}))
    await userEvent.click(canvas.getByRole('button',{name:'금액 확인'}))
    await userEvent.click(await canvas.findByRole('button',{name:'등록 확정'}))
    await userEvent.click(await canvas.findByRole('button',{name:'직접 발송 기록'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:/직접 발송/}))
    await userEvent.click(canvas.getByRole('button',{name:'기록 저장'}))
    await expect(await canvas.findByText(/안내액보다 160원 적음/)).toBeVisible()
  },
})
export const ExpiringLoading = meta.story({name:'만료 예정 구매자 불러오는 중',render:() => <Demo path="/buyers/expiring" loading />})
export const Expiring = meta.story({name:'기간별 만료와 연장 예상액',render:() => <Demo path="/buyers/expiring" />})
export const Tasks = meta.story({name:'오늘 할 일과 기한',render:() => <Demo path="/tasks" />})
export const Active = meta.story({name:'이용이 확인된 구매자',render:() => <Demo path="/buyers?show=active" />})
export const Refund = meta.story({
  name:'환불 요청 접수',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'환불 접수'}))
  },
})
export const Returned = meta.story({
  name:'이용 전 환불 후 신청 취소',render:() => <Demo path="/buyers/new" />,
  play:async context => {
    await Paid.play(context)
    const {canvas,userEvent} = context
    const amount = (canvas.getByLabelText(/실제 입금액/) as HTMLInputElement).value
    await userEvent.click(canvas.getByRole('button',{name:'등록 확정'}))
    await userEvent.click(await canvas.findByRole('button',{name:'환불 접수'}))
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'환불 사유'}),'failure')
    await userEvent.type(canvas.getByRole('textbox',{name:'접수 메모'}),'제공 불가')
    await userEvent.click(canvas.getByRole('button',{name:'접수 저장'}))
    await userEvent.click(await canvas.findByRole('button',{name:'환불 금액 확인'}))
    await userEvent.type(canvas.getByRole('spinbutton',{name:'환불 예정액'}),amount)
    await userEvent.click(canvas.getByRole('button',{name:'금액 확정'}))
    await userEvent.click(await canvas.findByRole('button',{name:'송금 확인'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:/실제 송금/}))
    await userEvent.click(canvas.getByRole('button',{name:'송금 완료 기록'}))
    await canvas.findByText(/환불 합계/)
    await userEvent.click(canvas.getByRole('button',{name:'기간 관리'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:'전액 환불한 신청 취소'}))
  },
})
export const Correction = meta.story({
  name:'연장하지 않는 구독',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'기간 관리'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:'연장하지 않음'}))
  },
})
export const Transfer = meta.story({
  name:'실제 입금과 청구액의 차이',render:() => <Demo path="/buyers/buyer-00416" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'입금 확인'}))
    const amount = canvas.getByRole('spinbutton',{name:'실제 입금액'})
    await userEvent.clear(amount)
    await userEvent.type(amount,'2760')
  },
})
export const ProfileLoading = meta.story({name:'구매자 상세 불러오는 중',render:() => <Demo path="/buyers/buyer-00127" loading />})
export const EnrollLoading = meta.story({name:'등록 양식 불러오는 중',render:() => <Demo path="/buyers/new" loading />})
export const Profile = meta.story({ name:'한 번 입금한 두 구독',render:() => <Demo path="/buyers/buyer-00127" /> })
export const Renew = meta.story({
  name:'두 구독 합산 연장',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'이용 연장'}))
    await userEvent.click(await canvas.findByRole('checkbox',{name:/YouTube Premium/}))
    await expect(canvas.getByRole('heading',{name:'연장 합계 7,800원'})).toBeVisible()
    await expect(canvas.getByRole('button',{name:'입금 및 연장 확정'})).toBeDisabled()
  },
})
export const Prepaid = meta.story({
  name:'먼저 받은 연장료 연결',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'미배정 입금 등록'}))
    await userEvent.type(canvas.getByRole('spinbutton',{name:'실제 입금액'}),'4800')
    await userEvent.click(canvas.getByRole('button',{name:'입금 완료'}))
    await canvas.findByText(/미배정 입금이 있습니다/)
    await userEvent.click(canvas.getByRole('button',{name:'이용 연장'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:'입금을 확인했습니다'}))
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'입금 선택'}),canvas.getByRole('option',{name:/4,800원/}))
    await expect(canvas.getByText(/기존 입금액은 한 번만/)).toBeVisible()
  },
})
export const Renewed = meta.story({
  name:'입금 확인 후 두 구독 연장', render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'이용 연장'}))
    await userEvent.click(canvas.getByRole('checkbox',{name:/YouTube Premium/}))
    await userEvent.click(canvas.getByRole('checkbox',{name:'입금을 확인했습니다'}))
    await userEvent.click(canvas.getByRole('button',{name:'입금 및 연장 확정'}))
    await expect(await canvas.findByText(/청구 합계 15,600원, 입금 합계 15,600원/)).toBeVisible()
  },
})
export const Contact = meta.story({
  name:'연락처 추가와 기본 연락처',render:() => <Demo path="/buyers/buyer-00127" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'연락처 추가'}))
    await userEvent.selectOptions(canvas.getByLabelText('연락 채널'),'market')
  },
})
export const SameName = meta.story({
  name:'입금자로 동명이인 구분',render:() => <Demo path="/buyers" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.type(await canvas.findByRole('searchbox',{name:'구매자 검색'}),'하늘')
  },
})
