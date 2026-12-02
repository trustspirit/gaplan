import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import dayjs from 'dayjs'
import clsx from 'clsx'
import type { HttpsCallable } from 'firebase/functions'
import { publicCallable } from '@/services/publicFunctions'
import { requestProgress } from '@/utils/visitRequest'
import { Button } from '@/components/ui/Button/Button'
import { Skeleton } from '@/components/ui/Skeleton/Skeleton'
import { SundayDecisionBoard, type DecisionPick } from '@/pages/plans/visitRequests/SundayDecisionBoard'
import type { SeventyDecideRequest } from '@/types'
import styles from './SeventyDecidePage.module.scss'

// 통계는 탭을 열 때 받는다 — 확정만 하는 칠십인은 그림 라이브러리까지 받지 않는다
const SeventyStatsView = lazy(() => import('./SeventyStatsView'))

type Link = { requestId: string; token: string }
type DecideCall = Link & { date: string } & ({ unitId: string; wardId: string } | { clear: true })

let getFn: HttpsCallable<Link, SeventyDecideRequest> | null = null
let decideFn: HttpsCallable<DecideCall, { success: boolean }> | null = null
const getRequest = () => (getFn ??= publicCallable<Link, SeventyDecideRequest>('getVisitRequestForSeventy'))
const decideRequest = () =>
  (decideFn ??= publicCallable<DecideCall, { success: boolean }>('decideVisitRequestBySeventy'))

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; invalid: boolean }
  | { kind: 'ready'; data: SeventyDecideRequest }

type View = 'decide' | 'stats'

/** 주소의 ?view=stats — 통계를 보다가 뒤로 가기·탭으로 확정 화면에 돌아올 수 있게 주소에 남긴다 */
function viewFromUrl(): View {
  return new URLSearchParams(window.location.search).get('view') === 'stats' ? 'stats' : 'decide'
}

function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(viewFromUrl)
  useEffect(() => {
    const onPop = () => setView(viewFromUrl())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go = useCallback((v: View) => {
    if (v === viewFromUrl()) return
    const url = new URL(window.location.href)
    if (v === 'stats') url.searchParams.set('view', 'stats')
    else url.searchParams.delete('view')
    window.history.pushState(null, '', url)
    setView(v)
    window.scrollTo(0, 0)
  }, [])
  return [view, go]
}

/**
 * 칠십인 확정 링크(`/recommend/decide/{requestId}/{token}`). 로그인 없이 일요일마다 추천 하나를 확정한다.
 * 보드는 로그인 상세 화면과 같은 것(SundayDecisionBoard) — 우선순위·사유·확인 창까지 같다.
 * 머리의 탭으로 지난 12개월 통계(SeventyStatsView)를 오간다.
 * 불러오는 동안에도 고정된 글(머리 표시·탭·안내·라벨)은 그대로 그리고 데이터 자리만 스켈레톤으로 둔다.
 */
export default function SeventyDecidePage({ requestId, token }: Link) {
  const { t } = useTranslation()
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [view, setView] = useView()

  const load = useCallback(async () => {
    try {
      const res = await getRequest()({ requestId, token })
      setState({ kind: 'ready', data: res.data })
    } catch (err) {
      const invalid = (err as { code?: string })?.code === 'functions/permission-denied'
      // 확정 뒤 다시 받다가 실패하면 보던 화면을 그대로 둔다
      setState((prev) => (prev.kind === 'ready' && !invalid ? prev : { kind: 'error', invalid }))
    }
  }, [requestId, token])

  useEffect(() => {
    void load()
  }, [load])

  const decide = async (date: string, pick: DecisionPick) => {
    await decideRequest()(
      pick ? { requestId, token, date, unitId: pick.unitId, wardId: pick.wardId } : { requestId, token, date, clear: true },
    )
    // 확정은 방문 기록·다음 방문을 바꾼다 — 우선순위를 새로 세우려면 다시 받는다
    await load()
  }

  if (state.kind === 'error' && state.invalid) {
    return (
      <div className={styles.page}>
        <div className={styles.status} role="alert">
          <p>{t('visitRequest.seventyPage.invalid')}</p>
        </div>
      </div>
    )
  }

  const data = state.kind === 'ready' ? state.data : null
  return (
    <div className={styles.page}>
      <Toaster position="top-center" richColors />
      <Header data={data} failed={state.kind === 'error'} view={view} onView={setView} />
      <main className={styles.main} aria-busy={state.kind === 'loading' || undefined}>
        {state.kind === 'error' && (
          // 요청을 못 받았다 — 통계 탭에서도 보이게 탭과 상관없이 위에 둔다
          <div className={styles.status} role="alert">
            <p>{t('visitRequest.seventyPage.loadFailed')}</p>
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              {t('visitRequest.seventyPage.retry')}
            </Button>
          </div>
        )}
        {view === 'stats' ? (
          <Suspense fallback={null}>
            <SeventyStatsView requestId={requestId} token={token} />
          </Suspense>
        ) : state.kind === 'error' ? null : (
          <>
            <p className={styles.intro}>{t('visitRequest.seventyPage.intro')}</p>
            {data ? (
              <SundayDecisionBoard
                request={data}
                recommendations={data.recommendations}
                sundayStatus={data.sundayStatus}
                wardStats={data.wardStats}
                decide={decide}
              />
            ) : (
              <div className={styles.boardSkeleton} aria-label={t('recommend.loading')} role="status">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height="180px" />
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function Header({
  data,
  failed,
  view,
  onView,
}: {
  data: SeventyDecideRequest | null
  /** 요청을 못 받았으면 스켈레톤 대신 빈칸 — 계속 불러오는 것처럼 보이지 않게 */
  failed: boolean
  view: View
  onView: (v: View) => void
}) {
  const { t } = useTranslation()
  const progress = data ? requestProgress(data, data.recommendations) : null
  const line = (width: string, height: string) =>
    failed ? <span className={styles.headBlank}>—</span> : (
      <Skeleton width={width} height={height} className={styles.headSkeleton} aria-hidden="true" />
    )
  return (
    <header className={styles.header}>
      <div className={styles.headInner}>
        <span className={styles.eyebrow}>{t('visitRequest.seventyPage.title')}</span>
        {data ? (
          <h1 className={styles.title}>{data.title}</h1>
        ) : (
          <div className={styles.title}>{line('min(420px, 80%)', '31px')}</div>
        )}
        <div className={styles.meta}>
          {data ? (
            <>
              <span>{data.seventyName}</span>
              {data.dueDate && (
                <span>{t('recommend.dueBy', { date: dayjs(data.dueDate).format(t('recommend.dateFormat')) })}</span>
              )}
            </>
          ) : (
            line('180px', '18px')
          )}
        </div>
        <dl className={styles.progress}>
          <div>
            <dt>{t('visitRequest.statResponded')}</dt>
            <dd>
              {progress ? (
                <>
                  <strong>{progress.respondedUnits}</strong> / {progress.totalUnits}
                </>
              ) : (
                line('56px', '34px')
              )}
            </dd>
          </div>
          <div>
            <dt>{t('visitRequest.statDecided')}</dt>
            <dd>
              {progress ? (
                <>
                  <strong>{progress.decidedSundays}</strong> / {progress.totalSundays}
                </>
              ) : (
                line('56px', '34px')
              )}
            </dd>
          </div>
        </dl>
        <nav className={styles.tabs} aria-label={t('visitRequest.seventyPage.tabsLabel')}>
          {(['decide', 'stats'] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={clsx(styles.tab, view === v && styles.tabActive)}
              aria-current={view === v ? 'page' : undefined}
              onClick={() => onView(v)}
            >
              {v === 'decide' ? t('visitRequest.seventyPage.tabDecide') : t('visitRequest.seventyPage.tabStats')}
            </button>
          ))}
        </nav>
      </div>
    </header>
  )
}
