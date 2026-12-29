export const fileTypes = ['application/pdf','image/png','image/jpeg']

export async function validFile(file:File) {
  if (!file.size || file.size > 10*1024*1024) return false
  const bytes = new Uint8Array(await file.slice(0,8).arrayBuffer())
  const starts = (sig:number[]) => sig.every((n,i) => bytes[i] === n)
  return (file.type === 'application/pdf' && /\.pdf$/i.test(file.name) && starts([37,80,68,70,45])) ||
    (file.type === 'image/png' && /\.png$/i.test(file.name) && starts([137,80,78,71,13,10,26,10])) ||
    (file.type === 'image/jpeg' && /\.jpe?g$/i.test(file.name) && starts([255,216,255]))
}
