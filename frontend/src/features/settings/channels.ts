import { useQuery } from '@tanstack/react-query'
import { useSession } from '../../app/Session'

export const kinds = { text:'텍스트', tel:'전화번호', email:'이메일' }
export type Channel = {
  id:string; name:string; kind:keyof typeof kinds; label:string; version:number
}

export function useChannels() {
  const {request} = useSession()
  return useQuery({queryKey:['channels'],queryFn:() => request<Channel[]>('/channels')})
}
