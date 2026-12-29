import { type Channel, kinds } from '../features/settings/channels'
import { ApiError } from '../shared/http/request'

export function createChannels():Channel[] {
  return [
    {id:'kakao',name:'카카오톡 일반채팅',label:'카카오톡 닉네임',kind:'text',version:0},
    {id:'open',name:'카카오톡 오픈채팅',label:'오픈채팅 닉네임',kind:'text',version:0},
    {id:'sms',name:'문자 메시지',label:'전화번호',kind:'tel',version:0},
    {id:'email',name:'이메일',label:'연락용 이메일',kind:'email',version:0},
    {id:'market',name:'중고나라 채팅',label:'중고나라 닉네임',kind:'text',version:0},
  ]
}

export function saveChannel(list:Channel[],id:string|undefined,input:Channel) {
  const current = list.find(c => c.id === id)
  if (id && (!current || current.version !== input.version)) {
    throw new ApiError('VERSION_CONFLICT','채널 정보가 변경되었습니다. 다시 확인하세요.',409)
  }
  const name = input.name.trim()
  const label = input.label.trim()
  if (!name || !label || !Object.hasOwn(kinds,input.kind)) {
    throw new ApiError('INVALID_CHANNEL','채널 이름, 입력 항목과 형식을 확인하세요.',400)
  }
  if (list.some(c => c !== current && c.name.toLowerCase() === name.toLowerCase())) {
    throw new ApiError('DUPLICATE','이미 같은 이름의 채널이 있습니다.',409)
  }
  const saved = {id:id || crypto.randomUUID(),name,label,kind:input.kind,version:current ? current.version+1 : 0}
  if (current) Object.assign(current,saved)
  else list.push(saved)
  return structuredClone(saved)
}
