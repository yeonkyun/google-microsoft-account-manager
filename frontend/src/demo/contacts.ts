import type { BuyerRecord, Contact } from '../features/buyers/model'
import type { Channel } from '../features/settings/channels'
import { ApiError } from '../shared/http/request'

export type ProfileInput = { version:number; contact?:Contact; primary?:string; payer?:string; memo?:string }

export function contactFor(channels:Channel[],input:Pick<Contact,'channelId'|'value'>) {
  const channel = channels.find(c => c.id === input.channelId)
  const value = input.value.trim()
  if (!channel || !value || (channel.kind === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) ||
      (channel.kind === 'tel' && (!/^[+\d\s()-]+$/.test(value) || value.replace(/\D/g,'').length < 7))) {
    throw new ApiError('INVALID_CONTACT','채널과 연락처 형식을 확인하세요.',400)
  }
  return { id:crypto.randomUUID(),channelId:channel.id,value }
}

export function saveProfile(b:BuyerRecord,channels:Channel[],input:ProfileInput) {
  if (input.version !== b.version) throw new ApiError('VERSION_CONFLICT','구매자 정보를 다시 확인하세요.',409)
  let title = '입금자명과 메모 수정'
  if (input.contact) {
    const contact = contactFor(channels,input.contact)
    if (b.contacts.some(c => c.channelId === contact.channelId && c.value === contact.value)) {
      throw new ApiError('DUPLICATE','이미 등록한 연락처입니다.',409)
    }
    b.contacts.push(contact)
    title = '연락처 추가'
  } else if (input.primary) {
    const selected = b.contacts.find(c => c.id === input.primary)
    if (!selected) throw new ApiError('INVALID_CONTACT','등록된 연락처를 선택하세요.',400)
    b.contacts = [selected,...b.contacts.filter(c => c !== selected)]
    title = '기본 연락처 변경'
  } else {
    if (!input.payer?.trim()) throw new ApiError('PAYER','입금자명을 확인하세요.',400)
    b.payer = input.payer.trim()
    b.memo = input.memo?.trim() || ''
  }
  b.version++
  b.events.push({time:new Date().toISOString(),title})
  return {id:b.id,version:b.version}
}
