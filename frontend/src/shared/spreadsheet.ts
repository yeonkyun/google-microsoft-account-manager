import {unparse} from 'papaparse'

export type Sheet = (number|string)[][]
export const lists = {
  accounts:['계정 이메일','계정 이름','계정 상태','프로필','구독','국가','신규 배정 허용','복구 이메일','전화번호','메모'],
  subscriptions:['계정 이메일','요금제','시작일','결제 주기','다음 결제일','확보한 이용일','혜택 종료일','결제 통화','공급사 비용','공유'],
  buyers:['구매자 번호','기본 채널','기본 연락처','입금자명','초대 이메일','이용 구독','가까운 만료일','메모'],
  cash:['거래일','구분','대상','거래 금액','상태'],
}
export type List = keyof typeof lists
export const listNames:Record<List,string> = {accounts:'계정',buyers:'구매자',subscriptions:'구독',cash:'거래 내역'}
export type ExportRequest = {kind:List;platformId:string;ids:string[];columns:string[];month?:string}

export function csv(rows:Sheet) {
  let omitted = 0
  const values = rows.map(row => row.map(value => {
    if (typeof value === 'string' && /\p{Cc}/u.test(value.replace(/[\t\r\n]/g,''))) {
      omitted++
      return ''
    }
    return value
  }))
  return {text:unparse(values,{quotes:true,escapeFormulae:/^[\s\p{Cf}]*[=+\-@＝＋－＠]|^[\t\r\n]/u}),omitted}
}

export async function workbook(rows:Sheet) {
  const {default:write} = await import('write-excel-file/browser')
  return write(rows.map((row,index) => row.map(value => typeof value === 'number'
    ? {type:Number,value}:{type:String,value,...(!index && {fontWeight:'bold' as const})})),
    {columns:rows[0].map(() => ({width:24}))}).toBlob()
}
