import { useState } from 'react'
import styles from './Controls.module.css'
import copyIcon from './icons/copy.svg'

export function CopyValue({ label, value, onCopy }: { label: string; value: string; onCopy?: () => Promise<unknown> }) {
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      setMessage('직접 선택해 복사하세요.')
      return
    }
    try {
      await onCopy?.()
      setMessage('복사 완료')
    } catch {
      setMessage('복사했지만 기록을 저장하지 못했습니다.')
    }
  }
  return (
    <div className={styles.copy}>
      <span>{value}</span>
      <button type="button" aria-label={`${label} 복사`} onClick={copy}>
        <img src={copyIcon} alt="" />
      </button>
      <span role="status">{message}</span>
    </div>
  )
}
