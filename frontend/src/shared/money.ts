export function won(value:number) {
  return `${value.toLocaleString('ko-KR')}원`
}

export function money(amount:string, currency:string) {
  if (currency === 'KRW') return won(Number(amount))
  return new Intl.NumberFormat('ko-KR',{ style:'currency', currency }).format(Number(amount))
}

export function validCost(amount:string, currency:string) {
  if (!Intl.supportedValuesOf('currency').includes(currency) || !/^\d+(\.\d+)?$/.test(amount)) return false
  const precision = new Intl.NumberFormat('en',{ style:'currency', currency }).resolvedOptions().maximumFractionDigits ?? 0
  return (amount.split('.')[1]?.length || 0) <= precision && Number.isSafeInteger(Number(amount.replace('.','')))
}
