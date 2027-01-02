import preview from '../../.storybook/preview'
import { Demo } from './Demo'

const meta = preview.meta({ title: 'Orbit/Accounts', parameters: { layout: 'fullscreen' } })
export const List = meta.story({ name: '전체 계정과 프로필 필터', render: () => <Demo path="/accounts" /> })
export const Loading = meta.story({ name: '계정 목록 불러오는 중', render: () => <Demo path="/accounts" loading /> })
export const Benefits = meta.story({
  name:'프로필별 학생 혜택 계정',render:() => <Demo path="/accounts" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.selectOptions(await canvas.findByRole('combobox',{name:'구독 여부'}),'student')
    await canvas.findByRole('option',{name:'로컬 01'})
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'프로필별 보기'}),'local')
    await canvas.findByText('1개 중 1–1개')
  },
})
export const Empty = meta.story({ name: '계정이 없는 플랫폼', render: () => <Demo path="/accounts?platform=microsoft" /> })
export const Export = meta.story({
  name:'페이지를 넘겨 선택한 계정 내보내기',render:() => <Demo path="/accounts" />,
  play:async ({canvas,userEvent}) => {
    await canvas.findByRole('link',{name:/orbit.001.*상세/})
    await userEvent.click(canvas.getByRole('button',{name:'계정 선택'}))
    await userEvent.click(await canvas.findByRole('checkbox',{name:/orbit.001/}))
    await userEvent.click(canvas.getByRole('button',{name:'다음 페이지'}))
    await userEvent.click(await canvas.findByRole('checkbox',{name:/orbit.011/}))
    await userEvent.click(canvas.getByRole('button',{name:'내보내기'}))
  },
})
export const Archive = meta.story({ name: '보관함과 복원', render: () => <Demo path="/accounts/archive" /> })
export const Blocked = meta.story({
  name:'남은 이용 기간과 자리로 삭제 보류', render:() => <Demo path="/accounts/2" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('button',{name:'보관함으로 이동'}))
    await userEvent.click(await canvas.findByRole('button',{name:'보관하기'}))
    await userEvent.type(await canvas.findByRole('searchbox',{name:'보관 계정 검색'}),'orbit.002')
    await userEvent.click(await canvas.findByRole('button',{name:/orbit\.002.*보관 계정 관리/}))
    await userEvent.click(await canvas.findByRole('button',{name:'영구 삭제'}))
    await canvas.findByRole('link',{name:'그룹 확인'})
  },
})
export const ArchivedBilling = meta.story({
  name:'보관한 계정의 결제 일정',render:() => <Demo path="/accounts/2" />,
  play:async context => {
    await Blocked.play(context)
    const {canvas,userEvent} = context
    await userEvent.click(await canvas.findByRole('link',{name:'Google AI Pro 5TB (KRW)'}))
    await canvas.findByText(/보관한 계정의 구독/)
  },
})
export const Profiles = meta.story({ name: '서버와 로컬 프로필', render: () => <Demo path="/profiles" /> })
export const Import = meta.story({ name: '표와 파일 가져오기', render: () => <Demo path="/accounts/import" /> })
export const Preview = meta.story({
  name: '중복과 잘못된 이메일 검토',
  render: () => <Demo path="/accounts/import" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('표 붙여넣기'))
    await userEvent.paste('계정 이메일,계정 이름\norbit.001@example.invalid,기존\nnew@example.invalid,신규\na@example.invalid,첫째\nA@example.invalid,둘째\nbad,형식 오류')
    await userEvent.click(canvas.getByRole('button', { name: '미리보기' }))
    await canvas.findByRole('button', { name: '1개 등록' })
  },
})
export const Create = meta.story({ name: '계정 등록', render: () => <Demo path="/accounts/new" /> })
export const DetailLoading = meta.story({name:'계정 상세 불러오는 중',render:() => <Demo path="/accounts/1" loading />})
export const ProfilesLoading = meta.story({name:'프로필과 계정 불러오는 중',render:() => <Demo path="/profiles" loading />})
export const Detail = meta.story({ name: '프로필이 두 개인 계정', render: () => <Demo path="/accounts/1" /> })
export const Impact = meta.story({ name: '인증 필요 계정의 구독과 구성원', render: () => <Demo path="/accounts/3" /> })
export const Recheck = meta.story({
  name: '같은 상태 재확인과 프로필 선택', render: () => <Demo path="/accounts/1/edit" />,
  play:async ({canvas,userEvent}) => {
    await userEvent.click(await canvas.findByRole('checkbox',{name:'같은 상태를 다시 확인함'}))
    await userEvent.selectOptions(canvas.getByRole('combobox',{name:'확인한 프로필'}),'local')
  },
})
export const Edit = meta.story({ name: '추가 확인이 필요한 계정 수정', render: () => <Demo path="/accounts/3/edit" /> })
export const Conflict = meta.story({
  name:'다른 화면의 수정과 내 입력 비교', render:() => <Demo path="/accounts/3/edit" failure={409} />,
  play:async ({canvas,userEvent}) => {
    const memo = await canvas.findByRole('textbox',{name:'메모'})
    await userEvent.clear(memo)
    await userEvent.type(memo,'구매자에게 연락 완료')
    await userEvent.click(canvas.getByRole('button',{name:'변경 저장'}))
    await canvas.findByText('국가 대한민국')
  },
})
