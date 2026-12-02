import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import clsx from 'clsx'
import dayjs from 'dayjs'
import { CalendarClock, ChevronRight } from 'lucide-react'
import type { WardPriority } from '@/utils/visitInsights'
import type { RecencyReason } from '@/utils/wardPriority'
import styles from './VisitPriorityList.module.scss'

interface Props {
  wards: WardPriority[]
  onSelect?: (ward: WardPriority) => void
}

export const PRIORITY_COLLAPSED_COUNT = 12

/**
 * 방문 계획을 세울 때 어디부터 갈지(정렬은 computeVisitInsights — 확정 보드와 같은 기준, wardPriority.ts).
 * 방문 이력이 없는 곳이 먼저, 그다음은 마지막 방문이 오래된 순서이고, 이미 방문이 잡힌 와드는 예정일을
 * 달고 맨 뒤로 간다. 최근성은 확정 보드의 사유와 같은 말(visitRequest.priority.*)로 쓴다.
 * onSelect가 없으면(칠십인 확정 링크의 통계) 줄은 누를 수 없는 행이다.
 */
export function VisitPriorityList({ wards, onSelect }: Props) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)

  if (wards.length === 0) return <p className={styles.empty}>{t('stats.noData')}</p>

  const shown = expanded ? wards : wards.slice(0, PRIORITY_COLLAPSED_COUNT)

  return (
    <>
      <ol className={styles.list}>
        {shown.map((w, i) => {
          const body = (
            <>
              <span className={styles.rank}>{i + 1}</span>
              <span className={styles.names}>
                <span className={styles.name}>{w.name}</span>
                <span className={styles.unit}>{w.unitName}</span>
              </span>
              {w.nextVisitDate && (
                <span className={styles.planned}>
                  <CalendarClock size={12} aria-hidden="true" />
                  {t('stats.planned', { date: dayjs(w.nextVisitDate).format('M.D') })}
                </span>
              )}
              <span className={styles.since}>
                <strong className={TONE_CLASS[w.recency.kind]}>{recencyText(w.recency, t)}</strong>
                {w.lastVisitDate && (
                  <span className={styles.date}>{dayjs(w.lastVisitDate).format('YYYY.M.D')}</span>
                )}
              </span>
              {onSelect && <ChevronRight size={15} className={styles.chevron} aria-hidden="true" />}
            </>
          )
          return (
            <li key={w.id}>
              {onSelect ? (
                <button type="button" className={styles.row} onClick={() => onSelect(w)}>
                  {body}
                </button>
              ) : (
                <div className={clsx(styles.row, styles.static)}>{body}</div>
              )}
            </li>
          )
        })}
      </ol>
      {wards.length > PRIORITY_COLLAPSED_COUNT && (
        <button type="button" className={styles.more} onClick={() => setExpanded((v) => !v)}>
          {expanded ? t('stats.showLess') : t('stats.showAll', { count: wards.length })}
        </button>
      )}
    </>
  )
}

const TONE_CLASS: Record<RecencyReason['kind'], string> = {
  never: styles.toneStale,
  stale: styles.toneStale,
  aging: styles.toneAging,
  recent: styles.toneFresh,
}

/** 확정 보드의 사유와 같은 문구 */
function recencyText(r: RecencyReason, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return r.kind === 'stale' || r.kind === 'aging'
    ? t(`visitRequest.priority.${r.kind}`, { months: r.months })
    : t(`visitRequest.priority.${r.kind}`)
}
