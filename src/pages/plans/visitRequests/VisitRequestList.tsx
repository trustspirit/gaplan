import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import dayjs from 'dayjs'
import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'
import { planVisitRequestDetailPath } from '@/router/routes'
import { requestSummary, type RequestSummary } from '@/utils/visitRequestSummary'
import { Badge } from '@/components/ui'
import type { VisitRequest } from '@/types'
import styles from './VisitRequestList.module.scss'

interface Props {
  requests: VisitRequest[]
}

/**
 * 추천 요청 목록. 받는 중인 요청은 카드로 맨 위에 — 들어가지 않고도 응답·확정 진행과 다음 할 일을 본다.
 * 마감된 요청은 접어 둔다(가끔 다시 열어 보는 기록).
 */
export function VisitRequestList({ requests }: Props) {
  const { t } = useTranslation()
  const today = dayjs().format('YYYY-MM-DD')
  const open = requests.filter((r) => r.status === 'open')
  const closed = requests.filter((r) => r.status !== 'open')

  return (
    <div className={styles.list}>
      {open.length > 0 ? (
        <ul className={styles.cards} aria-label={t('visitRequest.list.openLabel')}>
          {open.map((r) => (
            <li key={r.id}>
              <OpenCard request={r} summary={requestSummary(r, today)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.none}>{t('visitRequest.list.noneOpen')}</p>
      )}

      {closed.length > 0 && (
        <details className={styles.closed}>
          <summary className={styles.closedSummary}>
            {t('visitRequest.list.closedCount', { count: closed.length })}
          </summary>
          <ul className={styles.closedRows}>
            {closed.map((r) => {
              const s = requestSummary(r, today)
              return (
                <li key={r.id}>
                  <Link to={planVisitRequestDetailPath(r.id)} className={styles.closedRow}>
                    <span className={styles.closedTitle}>{r.title}</span>
                    <span className={styles.closedMeta}>
                      {t('visitRequest.progress', {
                        responded: s.responded,
                        units: s.units,
                        decided: s.decided,
                        sundays: s.sundays,
                      })}
                    </span>
                    <ChevronRight size={16} aria-hidden className={styles.chevron} />
                  </Link>
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </div>
  )
}

function OpenCard({ request, summary: s }: { request: VisitRequest; summary: RequestSummary }) {
  const { t } = useTranslation()
  const due =
    s.dueInDays === null
      ? null
      : s.dueInDays < 0
        ? { text: t('visitRequest.list.duePassed'), tone: 'late' as const }
        : s.dueInDays === 0
          ? { text: t('visitRequest.list.dueToday'), tone: 'soon' as const }
          : {
              text: t('visitRequest.list.dueIn', {
                date: dayjs(request.dueDate!).format('M/D'),
                days: s.dueInDays,
              }),
              tone: s.dueInDays <= 3 ? ('soon' as const) : null,
            }
  // 다음 할 일 한 줄 — 확정이 모두 끝났으면 그렇다고, 아니면 가장 가까운 미확정 일요일
  const next =
    s.decided === s.sundays
      ? t('visitRequest.list.allDecided')
      : s.nextOpenSunday
        ? t('visitRequest.list.nextOpen', {
            date: dayjs(s.nextOpenSunday).format(t('recommend.dateFormat')),
            count: s.sundays - s.decided - s.missedSundays,
          })
        : null

  return (
    <Link to={planVisitRequestDetailPath(request.id)} className={styles.card}>
      <span className={styles.cardHead}>
        <span className={styles.cardTitle}>{request.title}</span>
        <Badge variant="success">{t('visitRequest.statusOpen')}</Badge>
      </span>
      <span className={styles.cardSub}>{request.seventyName}</span>

      <span className={styles.meters}>
        <Meter label={t('visitRequest.statResponded')} value={s.responded} total={s.units} />
        <Meter label={t('visitRequest.statDecided')} value={s.decided} total={s.sundays} />
      </span>

      <span className={styles.cardFoot}>
        {next && <span className={styles.next}>{next}</span>}
        {s.missedSundays > 0 && (
          <span className={clsx(styles.flag, styles.flagLate)}>
            {t('visitRequest.list.missed', { count: s.missedSundays })}
          </span>
        )}
        {due && <span className={clsx(styles.flag, due.tone && styles[`flag_${due.tone}`])}>{due.text}</span>}
      </span>
    </Link>
  )
}

function Meter({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <span className={styles.meter}>
      <span className={styles.meterText}>
        <span>{label}</span>
        <strong>
          {value}
          <span className={styles.meterTotal}>/{total}</span>
        </strong>
      </span>
      <span
        className={styles.meterBar}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
      >
        <span className={styles.meterFill} style={{ width: `${pct}%` }} />
      </span>
    </span>
  )
}
