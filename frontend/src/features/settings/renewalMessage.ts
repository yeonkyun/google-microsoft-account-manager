import { useQuery } from '@tanstack/react-query'
import { usePlatform } from '../../app/Platform'
import { useSession } from '../../app/Session'
import { won } from '../../shared/money'
import type { Extension } from '../buyers/renewal'

export type RenewalMessage = { template:string|null; version:number }
export const defaultMessage = `{$구매자님}, 안녕하세요.

현재 이용 중인 {$구독이름} 구독은 {$만료일자}에 만료됩니다.

{$기간} 연장 시 {$연장일자}까지 이용할 수 있으며, 금액은 {$연장금액}입니다.

연장 희망 시 연락 주세요.`

export function useRenewalMessage() {
  const {platform} = usePlatform()
  const {request} = useSession()
  const path = `/platforms/${platform.id}/renewal-message`
  const query = useQuery({queryKey:[path],queryFn:() => request<RenewalMessage>(path)})
  return {...query,path}
}

export const tokens = ['구매자님','구독이름','만료일자','기간','연장시작일','연장일자','연장금액','합계']
const aliases:Record<string,string> = {구독명:'구독이름',만료일:'만료일자',연장기간:'기간',연장일:'연장일자',금액:'연장금액',총금액:'합계'}
const units:Record<string,string> = {구매자님:'님',기간:'개월',연장금액:'원',합계:'원'}
const variable = /\{\$([가-힣]+)\}/g

export function templateError(text:string) {
  if (!text.trim() || text.includes('\0') || text.length > 2000) return '안내문을 1~2,000자로 입력하세요.'
  const remaining = text.replace(variable,(token,key) => tokens.includes(key) || key === '구매자' || aliases[key] ? '':token)
  if (remaining.includes('{$')) return '변수 이름과 닫는 중괄호를 확인하세요.'
}

type Item = Pick<Extension,'name'|'start'|'end'|'months'|'amount'|'credit'> & { expiry:string }

function date(value:string) {
  const [year,month,day] = value.split('-').map(Number)
  return `${year}년 ${month}월 ${day}일`
}

export function renewalMessage(text:string,buyer:string,items:Item[]) {
  const total = won(items.reduce((sum,item) => sum+item.amount,0))
  function fill(part:string,item:Item) {
    const values:Record<string,string> = {
      구매자:buyer,구매자님:buyer.endsWith('님') ? buyer:`${buyer}님`,구독이름:item.name,만료일자:date(item.expiry),
      기간:`${item.months}개월`,연장시작일:date(item.start),연장일자:date(item.end),연장금액:won(item.amount),합계:total,
    }
    return part.replace(variable,(token,key,index) => {
      const field = aliases[key] || key
      const value = values[field]
      const unit = units[field]
      return unit && part.startsWith(unit,index+token.length) ? value.slice(0,-unit.length):value
    })
  }

  // 구독 변수가 있는 첫 줄부터 마지막 줄까지만 구독별로 반복한다.
  const lines = text.split('\n')
  const detail = (line:string) => /\{\$(구독|만료|연장시작일|연장일|연장금액|금액)/.test(line)
  const first = lines.findIndex(detail)
  const addTotal = items.length > 1 && !/\{\$(합계|총금액)\}/.test(text)
  const summary = addTotal ? `\n\n연장 합계는 ${total}입니다.`:''
  if (first < 0) return fill(text,items[0])+summary
  const last = lines.length-1-[...lines].reverse().findIndex(detail)
  const body = lines.slice(first,last+1).join('\n')
  const parts = items.map(item => fill(body,item)+(item.credit ? `\n초대 차액 ${won(item.credit)}을 차감한 금액입니다.`:''))
  return [
    ...lines.slice(0,first).map(line => fill(line,items[0])),
    parts.join('\n\n')+summary,
    ...lines.slice(last+1).map(line => fill(line,items[0])),
  ].join('\n')
}
