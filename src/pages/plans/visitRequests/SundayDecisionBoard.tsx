import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import clsx from 'clsx'
import { Check } from 'lucide-react'
// barrel(@/components/ui)을 쓰지 않는다 — 칠십인 확정 링크(공개 엔트리)가 본 앱 사전·인증을 끌어오지 않게
import { Button } from '@/components/ui/Button/Button'
import { Select } from '@/components/ui/Select/Select'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet/ConfirmSheet'
import { wardRecency } from '@/utils/visitRequest'
import {
  alreadyVisitingWard,
  candidatesForSunday,
  prioritizeCandidates,
  type CandidateReason,
  type PrioritizedCandidate,
} from '@/utils/visitDecision'
import { hasStakePlan } from '../../../../functions/src/visitPlanBalance'
import {
  isFirstSunday,
  isGeneralConferenceSunday,
  type SundayStatus,
} from '../../../../functions/src/visitSundayAvailability'
import { REGIONS, getRegionColor } from '@/constants/regions'
import type { VisitRecommendation, VisitRequest, WardVisitStat } from '@/types'
import styles from './SundayDecisionBoard.module.scss'

/** 확정 보드가 읽는 요청 값 — 로그인 화면(VisitRequest)과 칠십인 확정 링크(getVisitRequestForSeventy)가 함께 맞춘다 */
export type DecisionRequest = Pick<
  VisitRequest,
  'units' | 'sundays' | 'decisions' | 'sundayRegions' | 'regions' | 'unitSundays' | 'unitSundayRoles'
>

export type DecisionPick = { unitId: string; wardId: string; unitName: string; wardName: string } | null

interface BoardProps {
  request: DecisionRequest
  recommendations: VisitRecommendation[]
  sundayStatus: Record<string, SundayStatus>
  wardStats: Record<string, WardVisitStat>
  /** 확정(pick) 또는 확정 취소(null). 실패하면 던진다 — 보드가 알린다 */
  decide: (date: string, pick: DecisionPick) => Promise<void>
}

/**
 * 일요일별 확정 보드. 일요일마다 들어온 추천을 방문 우선순위로 세우고 사유를 붙인다.
 * 확정은 확인 창을 한 번 거친다. 로그인 상세 화면과 칠십인 확정 링크가 같이 쓴다.
 */
export function SundayDecisionBoard({ request, recommendations, sundayStatus, wardStats, decide }: BoardProps) {
  const { t } = useTranslation()
  const [pending, setPending] = useState<{ date: string; pick: DecisionPick } | null>(null)
  const [deciding, setDeciding] = useState(false)
  // 일요일마다 확정할 때마다 늘린다 — 같은 와드로 다시 확정해도 그 행의 "변경" 영역이 닫히게.
  // 일요일별로 둔다: 하나를 확정했다고 다른 일요일에서 고르던 것까지 닫으면 안 된다.
  const [decidedTimes, setDecidedTimes] = useState<Record<string, number>>({})
  const unitById = new Map(request.units.map((u) => [u.id, u]))
  const unitName = (id: string) => unitById.get(id)?.ko ?? id
  const today = dayjs().format('YYYY-MM-DD')
  const dateLabel = (date: string) => dayjs(date).format(`${t('recommend.dateFormat')} (ddd)`)
  const recencyText = (stat: WardVisitStat | undefined) => {
    const r = wardRecency(stat, today)
    if (r.tone === 'never') return t('recommend.toneNever')
    if (r.tone === 'fresh') return t('recommend.toneFresh')
    return t('recommend.toneStale', { months: Math.max(1, r.monthsSince ?? 0) })
  }

  // 이미 확정된 일요일을 다른 와드로 바꾸는 중이면 그 확정
  const replacing = pending?.pick ? request.decisions?.[pending.date] : undefined

  const handleDecide = async () => {
    if (!pending) return
    setDeciding(true)
    try {
      await decide(pending.date, pending.pick)
      toast.success(pending.pick ? t('visitRequest.decideDone') : t('visitRequest.undecideDone'))
      setPending(null)
      const date = pending.date
      setDecidedTimes((prev) => ({ ...prev, [date]: (prev[date] ?? 0) + 1 }))
    } catch (e) {
      const ward = alreadyVisitingWard(e)
      toast.error(ward !== null ? t('visitRequest.alreadyVisiting', { ward }) : t('visitRequest.decideFailed'))
    } finally {
      setDeciding(false)
    }
  }

  return (
    <>
      <ol className={styles.board}>
        {[...request.sundays].sort().map((date) => (
          <SundayRow
            key={date}
            request={request}
            date={date}
            label={dateLabel(date)}
            special={
              isGeneralConferenceSunday(date)
                ? t('recommend.generalConferenceSunday')
                : isFirstSunday(date)
                  ? t('recommend.fastSunday')
                  : null
            }
            status={sundayStatus[date]}
            candidates={prioritizeCandidates(candidatesForSunday(recommendations, date), {
              date,
              decisions: request.decisions ?? {},
              roles: request.unitSundayRoles?.[date],
              wardStats,
              today,
            })}
            unitName={unitName}
            wardStats={wardStats}
            recencyText={recencyText}
            onDecide={(pick) => setPending({ date, pick })}
            resetKey={decidedTimes[date] ?? 0}
          />
        ))}
      </ol>
      <ConfirmSheet
        open={!!pending}
        tone={pending?.pick ? 'primary' : 'danger'}
        title={
          pending?.pick
            ? t(replacing ? 'visitRequest.confirmChangeTitle' : 'visitRequest.confirmDecideTitle')
            : t('visitRequest.confirmUndecideTitle')
        }
        message={
          pending
            ? pending.pick
              ? replacing
                ? t('visitRequest.confirmChangeMessage', {
                    date: dateLabel(pending.date),
                    from: `${unitName(replacing.unitId)} ${replacing.wardName}`,
                    unit: pending.pick.unitName,
                    ward: pending.pick.wardName,
                  })
                : t('visitRequest.confirmDecideMessage', {
                    date: dateLabel(pending.date),
                    unit: pending.pick.unitName,
                    ward: pending.pick.wardName,
                  })
              : t('visitRequest.confirmUndecideMessage', { date: dateLabel(pending.date) })
            : undefined
        }
        confirmLabel={
          pending?.pick
            ? t(replacing ? 'visitRequest.changeTo' : 'visitRequest.decide')
            : t('visitRequest.undecide')
        }
        loading={deciding}
        onConfirm={handleDecide}
        onCancel={() => !deciding && setPending(null)}
      />
    </>
  )
}

/** 사유 칩의 색 — 방문 기록은 통계 화면과 같은 색, 스테이크 사정은 무채색 */
const REASON_CLASS: Record<CandidateReason['kind'], string | undefined> = {
  never: styles.toneStale,
  stale: styles.toneStale,
  aging: styles.toneAging,
  recent: styles.toneFresh,
  primary: styles.reasonRole,
  backup: styles.reasonRole,
  stakeFirst: styles.reasonRole,
  stakeDecided: undefined,
  scheduled: styles.reasonBlocked,
}

function reasonText(r: CandidateReason, t: TFunction): string {
  switch (r.kind) {
    case 'stale':
    case 'aging':
      return t(`visitRequest.priority.${r.kind}`, { months: r.months })
    case 'stakeDecided':
      return t('visitRequest.priority.stakeDecided', { count: r.count })
    case 'scheduled':
      return t('visitRequest.priority.scheduled', { date: dayjs(r.date).format('M/D') })
    default:
      return t(`visitRequest.priority.${r.kind}`)
  }
}

function SundayRow({
  request,
  date,
  label,
  special,
  candidates,
  unitName,
  wardStats,
  recencyText,
  onDecide,
  status,
  resetKey,
}: {
  status: SundayStatus | undefined
  request: DecisionRequest
  date: string
  label: string
  special: string | null
  candidates: PrioritizedCandidate[]
  unitName: (id: string) => string
  wardStats: Record<string, WardVisitStat>
  recencyText: (s: WardVisitStat | undefined) => string
  onDecide: (pick: DecisionPick) => void
  /** 바뀌면 "변경" 영역을 닫는다 */
  resetKey: number
}) {
  const { t } = useTranslation()
  const decision = request.decisions?.[date]
  const [otherOpen, setOtherOpen] = useState(false)
  // 확정된 일요일은 결과만 보이고, "변경"을 눌러야 후보가 펼쳐진다 — 확정과 확정 취소가 함께 보이지 않게
  const [changing, setChanging] = useState(false)
  const showPicks = !decision || changing
  useEffect(() => {
    setChanging(false)
    setOtherOpen(false)
  }, [decision?.unitId, decision?.wardId, resetKey])
  const [otherUnit, setOtherUnit] = useState('')
  const [otherWard, setOtherWard] = useState('')
  // CC 차례가 정해진 일요일이면 그 CC의 단위만 — 회장들도 그 CC만 추천할 수 있었다.
  const turn = request.sundayRegions?.[date]
  const turnName = turn ? (request.regions?.find((r) => r.id === turn)?.name ?? turn) : null
  const turnColor = turn ? getRegionColor(turn) : null
  const turnUnits = turn ? request.units.filter((u) => !u.regionId || u.regionId === turn) : request.units
  const otherWards = useMemo(
    () => request.units.find((u) => u.id === otherUnit)?.wards ?? [],
    [request.units, otherUnit],
  )
  // 이 일요일을 물어본 스테이크 — 추천이 아직 없을 때 누구를 기다리는지 보인다
  const asked = hasStakePlan(request)
    ? request.units.filter((u) => request.unitSundays?.[u.id]?.includes(date))
    : []

  return (
    <li className={clsx(styles.sunday, decision && styles.sundayDecided)}>
      <div className={styles.sundayHead}>
        <span className={styles.sundayDate}>{label}</span>
        {special && <span className={styles.fast}>{special}</span>}
        {turnName && turnColor && (
          <span
            className={styles.regionTurn}
            style={{ background: turnColor.bg, color: turnColor.text, borderColor: turnColor.border }}
          >
            {t('visitRequest.boardRegion', { region: turnName })}
          </span>
        )}
        {decision && (
          <>
            <span className={styles.decidedText}>
              {t('visitRequest.decidedLabel')} · {unitName(decision.unitId)} {decision.wardName}
            </span>
            {!changing && (
              <Button variant="secondary" size="sm" className={styles.actionBtn} onClick={() => setChanging(true)}>
                {t('visitRequest.change')}
              </Button>
            )}
          </>
        )}
      </div>

      {status?.councilRegionId && (
        <p className={styles.unitBlockLine}>
          {t('visitRequest.boardCouncil', {
            region: REGIONS.find((r) => r.id === status.councilRegionId)?.name ?? status.councilRegionId,
          })}
        </p>
      )}
      {status && status.busy.length > 0 && (
        <p className={styles.busyLine}>
          {t('visitRequest.boardBusy', {
            reasons: status.busy
              .map((b) => [t(`visitRequest.busyKind.${b.kind}`), b.label].filter(Boolean).join(' '))
              .join(', '),
          })}
        </p>
      )}
      {status && Object.keys(status.unitBlocks).length > 0 && (
        <p className={styles.unitBlockLine}>
          {t('visitRequest.boardUnitBlocks', {
            units: Object.entries(status.unitBlocks)
              .map(([id, title]) => (title ? `${unitName(id)}(${title})` : unitName(id)))
              .join(', '),
          })}
        </p>
      )}

      {showPicks && candidates.length === 0 && !decision && (
        <p className={styles.noCandidates}>
          {asked.length > 0
            ? t('visitRequest.noCandidatesAsked', { units: asked.map((u) => u.ko).join(', ') })
            : t('visitRequest.noCandidates')}
        </p>
      )}

      {showPicks && candidates.length > 0 && (
        <ol className={styles.candidates} aria-label={t('visitRequest.priority.listLabel')}>
          {candidates.map((c) => {
            const chosen = decision?.unitId === c.unitId && decision.wardId === c.wardId
            const top = c.rank === 1 && candidates.length > 1 && !c.scheduledElsewhere
            return (
              <li
                key={c.unitId}
                className={clsx(
                  styles.candidate,
                  top && styles.candidateTop,
                  c.scheduledElsewhere && styles.candidateBlocked,
                  chosen && styles.candidateChosen,
                )}
              >
                <span className={styles.candRank} aria-label={t('visitRequest.priority.rank', { rank: c.rank })}>
                  {c.rank}
                </span>
                <div className={styles.candText}>
                  <span className={styles.candWard}>
                    {unitName(c.unitId)} <strong>{c.wardName}</strong>
                    {top && <span className={styles.topTag}>{t('visitRequest.priority.top')}</span>}
                  </span>
                  <ul className={styles.reasons} aria-label={t('visitRequest.priority.reasonsLabel')}>
                    {c.reasons.map((r) => (
                      <li key={r.kind} className={clsx(styles.reason, REASON_CLASS[r.kind])}>
                        {reasonText(r, t)}
                      </li>
                    ))}
                  </ul>
                  {c.note && (
                    <p className={styles.candNote}>
                      {t('visitRequest.priority.note', { name: c.submitterName, note: c.note })}
                    </p>
                  )}
                </div>
                {chosen ? (
                  <Check size={18} aria-label={t('visitRequest.decidedLabel')} className={styles.chosenMark} />
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    className={styles.actionBtn}
                    onClick={() =>
                      onDecide({
                        unitId: c.unitId,
                        wardId: c.wardId,
                        unitName: unitName(c.unitId),
                        wardName: c.wardName,
                      })
                    }
                  >
                    {decision ? t('visitRequest.changeTo') : t('visitRequest.decide')}
                  </Button>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {showPicks && (!otherOpen ? (
        <button type="button" className={styles.otherToggle} onClick={() => setOtherOpen(true)}>
          {decision ? t('visitRequest.pickOtherChange') : t('visitRequest.pickOther')}
        </button>
      ) : (
        <div className={styles.otherForm}>
          <Select
            label={t('visitRequest.pickOtherUnit')}
            value={otherUnit}
            onChange={(e) => {
              setOtherUnit(e.target.value)
              setOtherWard('')
            }}
            options={turnUnits.map((u) => ({ value: u.id, label: u.ko }))}
          />
          <Select
            label={t('visitRequest.pickOtherWard')}
            value={otherWard}
            disabled={!otherUnit}
            onChange={(e) => setOtherWard(e.target.value)}
            options={otherWards.map((w) => ({
              value: w.id,
              label: `${w.ko} — ${recencyText(wardStats[w.id])}`,
            }))}
          />
          <Button
            size="sm"
            className={styles.actionBtn}
            disabled={!otherUnit || !otherWard}
            onClick={() =>
              onDecide({
                unitId: otherUnit,
                wardId: otherWard,
                unitName: unitName(otherUnit),
                wardName: otherWards.find((w) => w.id === otherWard)?.ko ?? '',
              })
            }
          >
            {decision ? t('visitRequest.changeTo') : t('visitRequest.decide')}
          </Button>
        </div>
      ))}

      {decision && changing && (
        <div className={styles.changeFoot}>
          <Button variant="ghost" size="sm" className={styles.actionBtn} onClick={() => setChanging(false)}>
            {t('visitRequest.changeClose')}
          </Button>
          <Button variant="secondary" size="sm" className={clsx(styles.actionBtn, styles.undecideBtn)} onClick={() => onDecide(null)}>
            {t('visitRequest.undecide')}
          </Button>
        </div>
      )}
    </li>
  )
}
