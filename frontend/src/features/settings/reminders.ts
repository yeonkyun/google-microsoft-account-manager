export type Reminder = {
  id:string; platformId:string; version:number; name:string; days:number; active:boolean
  kind:'buyer' | 'billing' | 'trial' | 'benefit' | 'custom'
}
