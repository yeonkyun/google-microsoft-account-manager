// Lucian UX/UI Prompt #095 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#095
import {useMemo,useState} from 'react'
import {won} from '../../shared/money'
import {Button} from '../../shared/ui/Button'
import {SelectField} from '../../shared/ui/Field'
import arrow from '../../shared/ui/icons/next.svg'
import {Skeleton} from '../../shared/ui/Skeleton'
import s from '../../shared/ui/Page.module.css'
import type {Transaction} from './monthly'
import {type Ledger,type Period,trend} from './trend'
import c from './CashChart.module.css'

const periods:Period[] = ['주','월','년']
const metrics = {입금:'실제 입금',환불:'송금한 환불',구독비:'확정 구독비'}
const slots = Array.from({length:12},(_,i) => i)
const ticks = [0,1,2,3]
const compact = new Intl.NumberFormat('ko-KR',{notation:'compact',maximumFractionDigits:1})
const md = (date:string) => date.slice(5).replace('-','.')
const range = (first:string,last:string) => first===last ? md(first):`${md(first)} ~ ${md(last)}`

type Props = Ledger & {loading:boolean}
type View = {period:Period; type:Transaction['type']}

export function CashChart(props:Props) {
  const [view,setView] = useState<View>({period:'월',type:'입금'})
  // 월을 바꾸면 선택한 주와 고정한 막대만 초기화한다.
  return <Chart key={props.month} {...props} {...view} setView={setView} />
}

function Chart({month,today,ledger,unconfirmed,loading,period,type,setView}:Props & View & {setView:(next:View) => void}) {
  const [selected,jump] = useState<number>()
  const [pin,lock] = useState<number>()
  const [active,point] = useState<number>()
  const {bars,elapsed,average,week,latest,total,pending} = useMemo(() =>
    trend({month,today,ledger,unconfirmed},period,type,selected),[month,today,ledger,unconfirmed,period,type,selected])
  function clear() { point(undefined); lock(undefined) }
  const current = active ?? pin
  const item = current === undefined ? undefined:bars[current]
  const previous = current ? bars[current-1]:undefined
  const amount = item?.value ?? total
  const interval = period==='주' ? '일':period==='월' ? '주':'월'
  const excluded = item?.pending ?? pending
  const label = item ? (period==='년' ? `${item.label}월`:range(item.first,item.last)) :
    period==='주' ? range(bars[0].first,bars[bars.length-1].last) :
    period==='월' ? `${month.slice(0,4)}년 ${Number(month.slice(-2))}월`:`${month.slice(0,4)}년`
  const max = Math.max(...bars.map(b => b.value))
  const unit = 10**Math.max(0,Math.floor(Math.log10(max/3)))
  const step = Math.max(1,Math.ceil(max/3/unit)*unit)
  const percent = (value:number) => `${value/(step*3)*100}%`
  const delta = item && previous && item.last<today && !item.pending && !previous.pending &&
    (period!=='월' || Date.parse(item.last)-Date.parse(item.first)===Date.parse(previous.last)-Date.parse(previous.first))
    ? amount-previous.value : undefined

  return <section className={`${s.panel} ${c.chart}`} aria-label="기간별 입출금" aria-busy={loading}>
    <div className={c.top}>
      {loading ? <Skeleton width={136} height={40} /> : <SelectField compact label="그래프 항목" value={type} onChange={e => { clear(); setView({period,type:e.target.value as Transaction['type']}) }}>
        {Object.entries(metrics).map(([value,text]) => <option key={value} value={value}>{text}</option>)}
      </SelectField>}
      <fieldset className={c.periods} disabled={loading} aria-label="그래프 기간">
        {periods.map(p => <button key={p} type="button" aria-pressed={p===period}
          onClick={() => {clear();setView({period:p,type})}}>{p}</button>)}
      </fieldset>
    </div>
    <div className={c.top}>
      <div>
        <div className={c.meta}>{label}</div>
        {loading ? <Skeleton width={118} height={30} /> : <strong className={c.amount} key={amount}>
          {!elapsed ? '기간 시작 전':won(amount)}
        </strong>}
      </div>
      {period==='주' && <div className={c.navigation}>
        <Button size="small" variant="secondary" aria-label="이전 주" disabled={!week} onClick={() => {clear();jump(week-1)}}>
          <img src={arrow} alt="" />
        </Button>
        <Button size="small" variant="secondary" aria-label="다음 주" disabled={week===latest} onClick={() => {clear();jump(week+1)}}>
          <img src={arrow} alt="" />
        </Button>
      </div>}
    </div>
    {loading ? <Skeleton height={150} /> : <div className={c.plot}>
      {ticks.map(n => <div key={n} className={c.tick} style={{bottom:`${n/3*100}%`}} aria-hidden="true">
        {max>0 && Math.abs(n-average/step)>0.54 && <span>{compact.format(step*n)}</span>}
      </div>)}
      {average>0 && <div className={c.mean} style={{bottom:percent(average)}} aria-hidden="true"><span>평균</span></div>}
      <fieldset className={c.bars} aria-label={`${metrics[type]} 그래프`} data-active={!!item || undefined}
        onPointerLeave={() => point(undefined)} onPointerCancel={() => point(undefined)}
        onPointerMove={e => {
          const box = e.currentTarget.getBoundingClientRect()
          const index = Math.floor((e.clientX-box.left)/box.width*bars.length)
          point(index>=0 && index<elapsed ? index:undefined)
        }}>
        {slots.map(i => {
          const bar = bars[i]
          const title = bar && (period==='년' ? `${bar.label} 월`:`${bar.label} ${range(bar.first,bar.last)}`)
          return <button key={i} type="button" disabled={!bar || bar.future} aria-hidden={!bar || undefined}
            aria-label={bar && `${title} ${bar.future ? '기간 시작 전':won(bar.value)}${bar.pending ? ` 미확정 ${bar.pending}건 제외`:''}`}
            data-current={current===i || undefined} data-peak={max>0 && bar?.value===max || undefined}
            aria-pressed={pin===i} tabIndex={i===(current ?? elapsed-1) && bar ? 0:-1}
            onClick={() => lock(pin===i ? undefined:i)}
            onFocus={() => point(i)} onBlur={() => point(undefined)}
            onKeyDown={e => {
              if (e.key==='Escape') clear()
              const next = {ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:elapsed-1}[e.key]
              if (next===undefined) return
              e.preventDefault()
              e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
            }}>
            <i style={{height:percent(bar?.value ?? 0),transitionDelay:`${i*28}ms,0ms,0ms`}} />
            <span>{bar?.label}</span>
          </button>
        })}
      </fieldset>
      {item && current!==undefined && <div className={c.tip} aria-hidden="true"
        style={{left:`${(current+.5)/bars.length*100}%`,bottom:`min(${percent(amount)}, calc(100% - 32px))`,transform:`translateX(-${(current+.5)/bars.length*100}%)`}}>
        {won(amount)}{delta!==undefined && <small>전{interval} 대비 {delta>0 ? '+':''}{won(delta)}</small>}
      </div>}
      {!max && !item && !!elapsed && <span className={c.empty}>기록된 {metrics[type]} 내역이 없습니다.</span>}
    </div>}
    <div className={c.meta}>{loading ? <Skeleton width={116} /> : elapsed>0 &&
      `${interval}평균 ${won(Math.round(average))}${excluded ? ` (미확정 ${excluded}건 제외)`:''}`}</div>
  </section>
}
