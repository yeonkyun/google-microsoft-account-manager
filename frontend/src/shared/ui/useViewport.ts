import { useEffect, useState } from 'react'

function size() {
  return window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1280 ? 'tablet' : 'desktop'
}

export function useViewport() {
  const [viewport, setViewport] = useState(size)
  useEffect(() => {
    const update = () => setViewport(size())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return viewport
}
