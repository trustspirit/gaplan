import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.scss'
import i18n from './i18n'
import RecommendPage from '@/pages/recommend/RecommendPage'
import { recommendParams, seventyDecideParams } from './params'

const root = createRoot(document.getElementById('root')!)
const decide = seventyDecideParams(window.location.pathname)

if (decide) {
  // 칠십인 확정 링크 — 회장 링크와 같은 문서가 열지만 화면과 사전은 따로 받는다(회장들은 받지 않는다).
  // 확정 보드·통계는 로그인 화면과 같은 문구(visitRequest.*, stats.*)를 쓴다.
  const SeventyDecidePage = lazy(async () => {
    const [page, ko, en] = await Promise.all([
      import('@/pages/recommend/SeventyDecidePage'),
      import('@/i18n/ko.json'),
      import('@/i18n/en.json'),
    ])
    i18n.addResourceBundle('ko', 'translation', { visitRequest: ko.visitRequest, schedule: ko.schedule, stats: ko.stats }, true, true)
    i18n.addResourceBundle('en', 'translation', { visitRequest: en.visitRequest, schedule: en.schedule, stats: en.stats }, true, true)
    return page
  })
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <SeventyDecidePage requestId={decide.requestId} token={decide.token} />
      </Suspense>
    </StrictMode>,
  )
} else {
  const { requestId, token } = recommendParams(window.location.pathname)
  root.render(
    <StrictMode>
      <RecommendPage requestId={requestId} token={token} />
    </StrictMode>,
  )
}
