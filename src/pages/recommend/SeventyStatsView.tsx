import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HttpsCallable } from 'firebase/functions'
import { publicCallable } from '@/services/publicFunctions'
import { Button } from '@/components/ui/Button/Button'
import { Select } from '@/components/ui/Select/Select'
import { StatsBoard } from '@/components/domain/stats/StatsBoard'
import { REGIONS } from '@/constants/regions'
import { computeVisitStats, type StatsFilters } from '@/utils/visitStats'
import { computeVisitInsights } from '@/utils/visitInsights'
import type { Schedule } from '@/types'
import styles from './SeventyStatsView.module.scss'

type Link = { requestId: string; token: string }
interface StatsSchedule {
  id: string
  type: string
  status: string
  date: string
  unitId: string | null
  wardId: string | null
  wardName: string | null
  targetKind: string | null
  own: boolean
}
interface StatsResponse { today: string; regionIds: string[]; schedules: StatsSchedule[] }

let statsFn: HttpsCallable<Link, StatsResponse> | null = null
const getStats = () => (statsFn ??= publicCallable<Link, StatsResponse>('getVisitStatsForSeventy'))

/** 탭을 오가도 방금 본 숫자를 바로 그린다 — 다시 받는 동안 빈 화면을 보이지 않게. 링크(토큰)마다 따로 */
const lastSeen = new Map<string, StatsResponse>()

/** 로그인 통계의 actingSeventyUid 자리에 쓰는 표시 — 서버는 다른 칠십인의 uid를 주지 않는다(own만) */
const SELF = 'self'

/**
 * 칠십인 확정 링크의 통계. 로그인 통계 화면과 같은 계산·같은 본문(StatsBoard)이고, 기간은 12개월로 고정이다.
 * 와드를 눌러 방문 계획으로 가는 길은 없다(로그인 화면에만 있다).
 */
export default function SeventyStatsView({ requestId, token }: Link) {
  const { t } = useTranslation()
  const cacheKey = `${requestId}/${token}`
  const [data, setData] = useState<StatsResponse | null>(() => lastSeen.get(cacheKey) ?? null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [regionId, setRegionId] = useState<string>('all')

  useEffect(() => {
    let active = true
    setFailed(false)
    getStats()({ requestId, token })
      .then((res) => {
        if (!active) return
        lastSeen.set(cacheKey, res.data)
        setData(res.data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [requestId, token, cacheKey, reloadKey])

  const regions = useMemo(
    () => REGIONS.filter((r) => data?.regionIds.includes(r.id)),
    [data],
  )

  const computed = useMemo(() => {
    if (!data) return null
    const schedules = data.schedules.map((s) => ({
      ...s,
      unitId: s.unitId ?? undefined,
      wardId: s.wardId ?? undefined,
      wardName: s.wardName ?? undefined,
      targetKind: s.targetKind ?? undefined,
      seventyUid: s.own ? SELF : undefined,
    })) as unknown as Schedule[]
    const filters: StatsFilters = { regionId, period: '12m' }
    const allowed = data.regionIds
    const opts = { actingSeventyUid: SELF }
    return {
      stats: computeVisitStats(schedules, filters, allowed, data.today, opts),
      insights: computeVisitInsights(schedules, filters, allowed, data.today, opts),
    }
  }, [data, regionId])

  return (
    <div className={styles.view}>
      <div className={styles.bar}>
        <p className={styles.period}>{t('visitRequest.seventyPage.statsPeriod')}</p>
        {regions.length > 1 && (
          <Select
            wrapperClassName={styles.region}
            value={regionId}
            onChange={(e) => setRegionId(e.target.value)}
            aria-label={t('stats.regionFilter')}
            placeholder={false}
            options={[
              { value: 'all', label: t('stats.allRegions') },
              ...regions.map((r) => ({ value: r.id, label: r.name })),
            ]}
          />
        )}
      </div>
      {failed && (
        // 앞서 받은 숫자가 있어도 알린다 — 최신이 아닐 수 있다
        <div className={styles.failed} role="alert">
          <span>{t('stats.loadFailed')}</span>
          <Button size="sm" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
            {t('visitRequest.seventyPage.retry')}
          </Button>
        </div>
      )}
      {!(failed && !data) && (
        <StatsBoard
          data={computed}
          priorityDesc={t('visitRequest.seventyPage.statsPriorityDesc')}
          wardGridDesc={t('visitRequest.seventyPage.statsWardGridDesc')}
        />
      )}
    </div>
  )
}
