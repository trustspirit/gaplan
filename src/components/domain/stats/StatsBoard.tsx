import { useTranslation } from 'react-i18next'
import { Card, CardHeader, CardBody } from '@/components/ui/Card/Card'
import { StatCard } from '@/components/ui/StatCard/StatCard'
import { Skeleton } from '@/components/ui/Skeleton/Skeleton'
import { MonthlyTrendChart } from './MonthlyTrendChart'
import { RegionCoverageChart } from './RegionCoverageChart'
import { WardCoverageGrid } from './WardCoverageGrid'
import { VisitPriorityList } from './VisitPriorityList'
import { InterviewStatusTable } from './InterviewStatusTable'
import { coveragePercent, type VisitInsights } from '@/utils/visitInsights'
import type { VisitStats } from '@/utils/visitStats'
import styles from '@/pages/admin/StatsPage.module.scss'

interface Props {
  /** 불러오는 중이면 null — 머리글·라벨·설명은 그대로 그리고 숫자와 그림 자리만 스켈레톤 */
  data: { stats: VisitStats; insights: VisitInsights } | null
  /** 와드를 누르면(로그인 화면: 방문 계획으로). 없으면 누를 수 없다 */
  onSelectWard?: (ward: { name: string }) => void
  /** 우선순위 카드 설명 — 누를 수 없는 화면은 "누르면 이동" 문장을 뺀 것을 넘긴다 */
  priorityDesc?: string
  /** 와드 칸 카드 설명 — 위와 같은 이유 */
  wardGridDesc?: string
}

/**
 * 방문·접견 통계 본문. 로그인 통계(StatsPage)와 칠십인 확정 링크의 통계가 같이 쓴다.
 * 공개 엔트리(recommend.html)도 싣기 때문에 ui 배럴이 아니라 파일 경로로 가져온다.
 */
export function StatsBoard({ data, onSelectWard, priorityDesc, wardGridDesc }: Props) {
  const { t } = useTranslation()
  const summary = data?.insights.summary
  const num = (v: number | undefined, width = '48px') =>
    v === undefined ? <Skeleton width={width} height="28px" aria-hidden="true" /> : v
  const busy = (height: string) => <Skeleton height={height} aria-hidden="true" />

  return (
    <div className={styles.board} aria-busy={data ? undefined : true}>
      <div className={styles.summary}>
        <StatCard
          label={t('stats.summaryVisits')}
          value={num(summary?.visits)}
          unit={summary ? t('stats.summaryVisitsUnit') : undefined}
        />
        <StatCard
          label={t('stats.summaryCoverage')}
          value={num(summary && coveragePercent(summary.wardsVisited, summary.wardsTotal))}
          unit={summary ? '%' : undefined}
          note={summary && t('stats.summaryCoverageNote', { visited: summary.wardsVisited, total: summary.wardsTotal })}
        />
        <StatCard
          label={t('stats.summaryNever')}
          value={num(summary?.wardsNeverVisited)}
          unit={summary ? t('stats.summaryNeverUnit') : undefined}
          note={t('stats.summaryNeverNote')}
          tone={summary && summary.wardsNeverVisited > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label={t('stats.summaryInterview')}
          value={num(summary && coveragePercent(summary.interviewUnitsDone, summary.interviewUnitsTotal))}
          unit={summary ? '%' : undefined}
          note={summary && t('stats.summaryInterviewNote', { done: summary.interviewUnitsDone, total: summary.interviewUnitsTotal })}
        />
      </div>

      <div className={styles.grid}>
        <Card>
          <CardHeader title={t('stats.regionCoverageTitle')} />
          <CardBody>
            <p className={styles.desc}>{t('stats.regionCoverageDesc')}</p>
            {data ? <RegionCoverageChart regions={data.insights.regions} /> : busy('120px')}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('stats.monthlyTrend')} />
          <CardBody>{data ? <MonthlyTrendChart data={data.stats.monthlyTrend} /> : busy('240px')}</CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={t('stats.wardGridTitle')} />
        <CardBody>
          <p className={styles.desc}>{wardGridDesc ?? t('stats.wardGridDesc')}</p>
          {data ? <WardCoverageGrid units={data.insights.units} onSelect={onSelectWard} /> : busy('200px')}
        </CardBody>
      </Card>

      <div className={styles.grid}>
        <Card>
          <CardHeader title={t('stats.priorityTitle')} />
          <CardBody>
            <p className={styles.desc}>{priorityDesc ?? t('stats.priorityDesc')}</p>
            {data ? <VisitPriorityList wards={data.insights.priority} onSelect={onSelectWard} /> : busy('264px')}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('stats.interviewTitle')} />
          <CardBody>
            <p className={styles.desc}>{t('stats.interviewDesc')}</p>
            {data ? <InterviewStatusTable rows={data.insights.interviews} /> : busy('200px')}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
