import { PageTitle } from '../shared/ui/PageTitle'
import {Component,type PropsWithChildren} from 'react'
import { useLocation } from 'react-router'
import { Link } from './links'
import { Alert } from '../shared/ui/Alert'
import {Button} from '../shared/ui/Button'
import styles from './Navigation.module.css'

class Boundary extends Component<PropsWithChildren> {
  state = {failed:false}

  componentDidMount() {
    if (window.scrollX || window.scrollY) window.scrollTo(0,0)
  }

  static getDerivedStateFromError() {
    return {failed:true}
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <section className={styles.sheet}>
      <PageTitle>화면을 열지 못했습니다</PageTitle>
      <Alert>연결을 확인한 뒤 새로고침하세요. 체험용 데이터와 저장하지 않은 입력은 초기화됩니다.</Alert>
      <div className={styles.recovery}>
        <Button onClick={() => window.location.reload()}>새로고침</Button>
        <Link to="/menu">전체 메뉴로 이동</Link>
      </div>
    </section>
  }
}

export function RouteBoundary({children}:PropsWithChildren) {
  const {pathname} = useLocation()
  return <Boundary key={pathname}>{children}</Boundary>
}
