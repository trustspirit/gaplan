import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import dayjs from 'dayjs'
import clsx from 'clsx'
import type { HttpsCallable } from 'firebase/functions'
import { publicCallable } from '@/services/publicFunctions'
import { requestProgress } from '@/utils/visitRequest'
import { Button } from '@/components/ui/Button/Button'
import { LoadingState } from '@/components/ui/State/LoadingState'
import { SundayDecisionBoard, type DecisionPick } from '@/pages/plans/visitRequests/SundayDecisionBoard'
import type { SeventyDecideRequest } from '@/types'
import styles from './SeventyDecidePage.module.scss'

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

/**
 * 칠십인 확정 링크(`/recommend/decide/{requestId}/{token}`). 로그인 없이 일요일마다 추천 하나를 확정한다.
 * 보드는 로그인 상세 화면과 같은 것(SundayDecisionBoard) — 우선순위·사유·확인 창까지 같다.
 */
export default function SeventyDecidePage({ requestId, token }: Link) {
  const { t } = useTranslation()
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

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

  return (
    <div className={styles.page}>
      <Toaster position="top-center" richColors />
      {state.kind === 'loading' && (
        <>
          <div className={styles.header} aria-hidden="true">
            <div className={clsx(styles.headInner, styles.headPlaceholder)} />
          </div>
          <main className={styles.main}>
            <LoadingState shape="card" rows={4} aria-label={t('recommend.loading')} />
          </main>
        </>
      )}
      {state.kind === 'error' && (
        <div className={styles.status} role="alert">
          <p>{state.invalid ? t('visitRequest.seventyPage.invalid') : t('visitRequest.seventyPage.loadFailed')}</p>
          {!state.invalid && (
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              {t('visitRequest.seventyPage.retry')}
            </Button>
          )}
        </div>
      )}
      {state.kind === 'ready' && <Ready data={state.data} decide={decide} />}
    </div>
  )
}

function Ready({ data, decide }: { data: SeventyDecideRequest; decide: (date: string, pick: DecisionPick) => Promise<void> }) {
  const { t } = useTranslation()
  const progress = requestProgress(data, data.recommendations)
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headInner}>
          <span className={styles.eyebrow}>{t('visitRequest.seventyPage.title')}</span>
          <h1 className={styles.title}>{data.title}</h1>
          <div className={styles.meta}>
            <span>{data.seventyName}</span>
            {data.dueDate && (
              <span>{t('recommend.dueBy', { date: dayjs(data.dueDate).format(t('recommend.dateFormat')) })}</span>
            )}
          </div>
          <dl className={styles.progress}>
            <div>
              <dt>{t('visitRequest.statResponded')}</dt>
              <dd>
                <strong>{progress.respondedUnits}</strong> / {progress.totalUnits}
              </dd>
            </div>
            <div>
              <dt>{t('visitRequest.statDecided')}</dt>
              <dd>
                <strong>{progress.decidedSundays}</strong> / {progress.totalSundays}
              </dd>
            </div>
          </dl>
        </div>
      </header>
      <main className={styles.main}>
        <p className={styles.intro}>{t('visitRequest.seventyPage.intro')}</p>
        <SundayDecisionBoard
          request={data}
          recommendations={data.recommendations}
          sundayStatus={data.sundayStatus}
          wardStats={data.wardStats}
          decide={decide}
        />
      </main>
    </>
  )
}
