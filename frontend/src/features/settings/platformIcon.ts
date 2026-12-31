import { validFile } from '../subscriptions/evidence'

const maxBytes = 1024*1024
export const iconHint = 'PNG 또는 JPG (1 MB, 2048 × 2048px 이하)'

export function isPlatformIcon(value:unknown):value is string {
  return typeof value === 'string' && value.length <= 23+4*Math.ceil(maxBytes/3) &&
    /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+={0,2}$/.test(value)
}

export async function readPlatformIcon(file:File, progress:(fraction:number) => void) {
  if (file.size > maxBytes || !['image/png','image/jpeg'].includes(file.type) || !await validFile(file)) return null
  const data = await new Promise<string>((resolve,reject) => {
    const reader = new FileReader()
    reader.onprogress = e => { if (e.total) progress(e.loaded/e.total) }
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  if (!isPlatformIcon(data)) return null
  const image = new Image()
  image.src = data
  await image.decode()
  return Math.max(image.naturalWidth,image.naturalHeight) <= 2048 ? data : null
}
