import { validFile } from '../features/subscriptions/evidence'
import { ApiError } from '../shared/http/request'
import type { createActivity } from './activity'

export function createFiles(audit: ReturnType<typeof createActivity>) {
  const files = new Map<string,{ sub:string; file:File }>()
  function info(id:string,file:File) { return { id, name:file.name, size:file.size, type:file.type } }
  async function request(platform:string,sub:string,body:unknown,id?:string,mode?:string) {
    if (body instanceof FormData && !id) {
      const file = body.get('file')
      if (!(file instanceof File) || !(await validFile(file))) throw new ApiError('INVALID_FILE','파일 형식과 크기를 확인하세요.',400)
      const key = crypto.randomUUID()
      files.set(key,{ sub,file })
      audit.record(platform,sub,'증빙 파일','업로드')
      return info(key,file)
    }
    if (!id) return Array.from(files).filter(([,entry]) => entry.sub === sub).map(([key,item]) => info(key,item.file))
    const item = files.get(id)
    if (!item || item.sub !== sub || !mode) throw new ApiError('NOT_FOUND','파일이 없습니다.',404)
    audit.record(platform,sub,'증빙 파일',mode === 'preview' ? '미리보기':'다운로드')
    return item.file
  }
  function removeFor(subscriptions:Set<string>) {
    for (const [key,item] of files) if (subscriptions.has(item.sub)) files.delete(key)
  }
  return {request,removeFor}
}
