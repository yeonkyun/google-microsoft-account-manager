import { useState } from 'react'
import styles from './Controls.module.css'
import copyIcon from './icons/copy.svg'

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('복사 완료')
    } catch {
      setMessage('직접 선택해 복사하세요.')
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
