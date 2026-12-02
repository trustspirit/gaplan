import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useVisitStats } from '@/hooks/useVisitStats'
import { useTopBar } from '@/hooks/useTopBar'
import { Button } from '@/components/ui'
import { StatsFilterBar } from '@/components/domain/stats/StatsFilterBar'
import { StatsBoard } from '@/components/domain/stats/StatsBoard'
import { REGIONS } from '@/constants/regions'
import { useEffectiveScope } from '@/hooks/useEffectiveScope'
import { ROUTES } from '@/router/routes'
import type { StatsFilters } from '@/utils/visitStats'
import styles from './StatsPage.module.scss'

/**
 * 방문·접견 통계. 이 페이지가 답하는 질문은 넷이다:
 *   CC별로 방문이 고르게 갔는가 / 스테이크·와드별로 고르게 갔는가 /
 *   방문 계획을 세울 때 어디부터 갈 것인가 / 스테이크 회장 접견을 했는가.
 * 예전에는 방문 횟수만 세는 막대그래프였다 — 횟수로는 "어디가 빠졌는지"가 보이지 않는다.
 */
export function StatsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const scope = useEffectiveScope()
  useTopBar({ subtext: t('stats.subtext'), helpInfoKey: 'pageHelp.stats' })

  const allowedRegions = useMemo(() => {
    if (scope.regionIds === null) return REGIONS
    const ids = new Set(scope.regionIds)
    return REGIONS.filter((r) => ids.has(r.id))
  }, [scope])

  const showAllOption = scope.regionIds === null || allowedRegions.length > 1

  const [filters, setFilters] = useState<StatsFilters>({
    regionId: showAllOption ? 'all' : (allowedRegions[0]?.id ?? 'all'),
    period: '6m',
  })

  const { stats, insights, loading, error, reload } = useVisitStats(filters)

  // 와드를 누르면 그 와드를 들고 방문 계획으로 간다.
  const planVisit = (ward: { name: string }) =>
    navigate(ROUTES.planVisits, { state: { wardName: ward.name } })

  return (
    <div className={styles.page}>
      <StatsFilterBar
        filters={filters}
        regions={allowedRegions}
        showAllOption={showAllOption}
        onChange={setFilters}
      />

      {error && !loading ? (
        <div className={styles.errorBanner} role="alert">
          <span>{t('stats.loadFailed')}</span>
          <Button variant="secondary" size="sm" onClick={reload}>
            {t('common.retry')}
          </Button>
        </div>
      ) : (
        <StatsBoard data={loading ? null : { stats, insights }} onSelectWard={planVisit} />
      )}
    </div>
  )
}
