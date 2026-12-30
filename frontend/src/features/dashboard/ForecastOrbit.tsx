import {useId} from 'react'
import d from './Dashboard.module.css'

export function ForecastOrbit() {
  const id = useId()
  return <svg aria-hidden="true" viewBox="0 0 220 126" width="220" height="126" fill="none" preserveAspectRatio="xMaxYMid meet">
    <defs>
      <linearGradient id={`${id}-planet`} x1="94" y1="21" x2="162" y2="108" gradientUnits="userSpaceOnUse">
        <stop stopColor="#f9f8ff" />
        <stop offset=".48" stopColor="#e3ddff" />
        <stop offset="1" stopColor="#c5b9fa" />
      </linearGradient>
      <linearGradient id={`${id}-trail`} x1="20" y1="0" x2="204" y2="0" gradientUnits="userSpaceOnUse">
        <stop stopColor="#aa98fa" />
        <stop offset=".53" stopColor="#8168ea" />
        <stop offset="1" stopColor="#a190ef" />
      </linearGradient>
      <clipPath id={`${id}-visible`}>
        {/* 궤도 뒤편을 지나는 점은 행성에 가린다. */}
        <path clipRule="evenodd" d="M-110 -48H110V40H-110Z M-39 0A39 39 0 0 1 39 0Z" />
      </clipPath>
    </defs>
    <circle cx="127" cy="63" r="69" stroke="#dfd8ff" />
    <circle cx="127" cy="63" r="53" fill="#e8e3ff" stroke="#d4caff" />
    <ellipse cx="127" cy="63" rx="99" ry="19" transform="rotate(-31 127 63)" stroke="#aa97f8" strokeWidth="1.35" />
    <circle cx="127" cy="63" r="39" fill={`url(#${id}-planet)`} stroke="#b5a6fb" strokeWidth="1.3" />
    <g transform="translate(127 63) rotate(-31)">
      <path d="M-99 0A99 19 0 0 0 99 0" stroke={`url(#${id}-trail)`} strokeWidth="1.8" strokeLinecap="round" />
      <g className={d.satellites} clipPath={`url(#${id}-visible)`}>
        <circle cx="-75" cy="12.4" r="5.3" fill="#7254e7" stroke="#f4f2ff" strokeWidth="2" />
        <circle cx="63" cy="-14.7" r="3" fill="#8d79ec" />
      </g>
    </g>
  </svg>
}
