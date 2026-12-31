import { type ComponentProps, createContext, type PropsWithChildren, type ReactNode, useContext } from 'react'
import s from './Page.module.css'

type HeadingProps = ComponentProps<'h1'>
export const PageTrail = createContext<((props:HeadingProps) => ReactNode) | null>(null)

// 표 이름 연결과 등록 단계의 초점을 위해 경로의 마지막 항목이 실제 페이지 제목이 된다.
export function PageTitle(props:HeadingProps) {
  const trail = useContext(PageTrail)
  return trail ? trail(props) : <h1 {...props} />
}

export function PageNotice({children}:PropsWithChildren) {
  return <div className={s.page}><PageTitle />{children}</div>
}
