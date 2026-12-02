/**
 * 일요일별 확정 보드의 판정 — 후보 모으기·방문 우선순위·확정 실패 해석.
 * utils/visitRequest와 따로 둔다: 그 모듈은 회장 추천 링크도 싣는데, 여기 함수들은 확정 화면에서만 쓴다.
 */
import { wardRecency } from './visitRequest'
import type { VisitRecommendation, VisitRequestDecision } from '@/types'

export interface SundayCandidate {
  unitId: string
  wardId: string
  wardName: string
  submitterName: string
  note: string
  submittedAt: string
}

/** 한 일요일에 들어온 추천들. 스테이크마다 일요일 하나에 와드 하나뿐이라 겹치지 않는다. */
export function candidatesForSunday(
  recommendations: VisitRecommendation[],
  date: string,
): SundayCandidate[] {
  return recommendations.flatMap((rec) =>
    rec.picks
      .filter((p) => p.date === date)
      .map((p) => ({
        unitId: rec.unitId,
        wardId: p.wardId,
        wardName: p.wardName,
        submitterName: rec.submitterName,
        note: rec.note ?? '',
        submittedAt: rec.submittedAt,
      })),
  )
}

/** 후보를 위(또는 아래)로 보낸 이유 하나. 문구는 화면이 kind로 i18n(visitRequest.priority.<kind>)에서 고른다 */
export type CandidateReason =
  | { kind: 'never' }
  | { kind: 'stale'; months: number }
  | { kind: 'aging'; months: number }
  | { kind: 'recent' }
  | { kind: 'primary' }
  | { kind: 'backup' }
  | { kind: 'stakeFirst' }
  | { kind: 'stakeDecided'; count: number }
  | { kind: 'scheduled'; date: string }

export interface PrioritizedCandidate extends SundayCandidate {
  /** 1부터 — 1이 먼저 방문할 와드 */
  rank: number
  /** 이 와드를 이 일요일에 먼저 가야 할 이유(앞쪽이 강한 이유) */
  reasons: CandidateReason[]
  /**
   * 이 와드에 이미 다른 날 방문이 잡혀 있다. 확정은 할 수 있다(서버는 같은 날 칠십인의 다른 방문만 막는다) —
   * 한 와드에 방문이 겹치니 맨 아래로 내리고 흐리게 보인다.
   */
  scheduledElsewhere: boolean
}

/**
 * 칠십인 확정 화면에서 한 일요일의 후보를 방문 우선순위로 세우고 그 이유를 붙인다.
 * 순서는 제안일 뿐 — 칠십인은 어느 후보든 고를 수 있다.
 *
 * 1. 이미 다른 날 방문이 잡힌 와드는 맨 아래(확정은 할 수 있지만 한 와드에 방문이 겹친다).
 * 2. 이 요청에서 확정이 적은 스테이크 — 한 스테이크에 방문이 몰리지 않게.
 * 3. 와드 방문 기록 없음 → 마지막 방문이 오래된 순(통계 화면의 방문 우선순위와 같다).
 * 4. 이 일요일의 1순위 → 예비 스테이크(추천 배정).
 * 5. 먼저 낸 추천.
 */
export function prioritizeCandidates(
  candidates: SundayCandidate[],
  ctx: {
    date: string
    decisions: Record<string, VisitRequestDecision>
    roles?: { primary?: string; backup?: string }
    wardStats: Record<string, { lastVisit: string | null; nextVisit: string | null }>
    today: string
  },
): PrioritizedCandidate[] {
  const decidedPerUnit = new Map<string, number>()
  for (const [d, dec] of Object.entries(ctx.decisions)) {
    if (d === ctx.date) continue // 이 일요일 자체의 확정은 균형에 넣지 않는다
    decidedPerUnit.set(dec.unitId, (decidedPerUnit.get(dec.unitId) ?? 0) + 1)
  }
  const anyDecided = decidedPerUnit.size > 0
  const roleRank = (unitId: string) =>
    ctx.roles?.primary === unitId ? 0 : ctx.roles?.backup === unitId ? 1 : 2
  // 이 일요일 자체로 잡힌 방문(확정된 후보)은 "다른 날 잡힘"이 아니다
  const scheduledElsewhere = (c: SundayCandidate) => {
    const next = ctx.wardStats[c.wardId]?.nextVisit ?? null
    const mine = ctx.decisions[ctx.date]?.wardId === c.wardId
    return next && !mine ? next : null
  }

  const enriched = candidates.map((c) => {
    const stat = ctx.wardStats[c.wardId]
    const recency = wardRecency(stat, ctx.today)
    const decided = decidedPerUnit.get(c.unitId) ?? 0
    const scheduled = scheduledElsewhere(c)
    const reasons: CandidateReason[] = []
    if (scheduled) reasons.push({ kind: 'scheduled', date: scheduled })
    if (recency.tone === 'never') reasons.push({ kind: 'never' })
    else if (recency.tone === 'stale') reasons.push({ kind: 'stale', months: Math.max(1, recency.monthsSince ?? 0) })
    else if (recency.tone === 'aging') reasons.push({ kind: 'aging', months: Math.max(1, recency.monthsSince ?? 0) })
    else reasons.push({ kind: 'recent' })
    const role = roleRank(c.unitId)
    if (role === 0) reasons.push({ kind: 'primary' })
    else if (role === 1) reasons.push({ kind: 'backup' })
    if (decided > 0) reasons.push({ kind: 'stakeDecided', count: decided })
    else if (anyDecided) reasons.push({ kind: 'stakeFirst' })
    return { c, decided, scheduled, role, lastVisit: stat?.lastVisit ?? null, reasons }
  })

  enriched.sort(
    (a, b) =>
      Number(!!a.scheduled) - Number(!!b.scheduled) ||
      a.decided - b.decided ||
      byLastVisit(a.lastVisit, b.lastVisit) ||
      a.role - b.role ||
      a.c.submittedAt.localeCompare(b.c.submittedAt),
  )
  return enriched.map((e, i) => ({ ...e.c, rank: i + 1, reasons: e.reasons, scheduledElsewhere: !!e.scheduled }))
}

/** 방문 기록 없음(null)이 가장 앞, 그다음 오래된 순 */
function byLastVisit(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  return a.localeCompare(b)
}

/** 확정(decideVisitRequestDate·decideVisitRequestBySeventy)이 겹치는 방문 때문에 거절했으면 그 와드 이름을, 아니면 null. */
export function alreadyVisitingWard(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : ''
  const m = /^already-visiting:(.*)$/.exec(msg)
  return m ? m[1] : null
}
