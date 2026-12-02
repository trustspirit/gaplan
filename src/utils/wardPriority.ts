/**
 * 와드 방문 우선순위의 공통 기준 — 통계의 "방문 우선순위"(날짜와 무관)와 확정 보드의 일요일별 순위가 같이 쓴다.
 *
 *   - 다른 날 방문이 이미 잡힌 와드는 뒤로(한 와드에 방문이 겹친다)
 *   - 방문 기록 없음 → 마지막 방문이 오래된 순
 *   - 최근성은 wardRecency의 구간(60일·120일)으로 말한다
 *
 * 확정 보드는 그 위에 그 일요일에만 의미 있는 기준(1순위/예비 스테이크, 이 요청에서의 스테이크 균형)을 더한다.
 */
import { wardRecency } from './visitRequest'

export type RecencyReason =
  | { kind: 'never' }
  | { kind: 'stale'; months: number }
  | { kind: 'aging'; months: number }
  | { kind: 'recent' }

/** 마지막 방문으로 본 이유 하나 */
export function recencyReason(lastVisit: string | null, today: string): RecencyReason {
  const r = wardRecency({ lastVisit }, today)
  if (r.tone === 'never') return { kind: 'never' }
  if (r.tone === 'stale') return { kind: 'stale', months: Math.max(1, r.monthsSince ?? 0) }
  if (r.tone === 'aging') return { kind: 'aging', months: Math.max(1, r.monthsSince ?? 0) }
  return { kind: 'recent' }
}

/** 방문 기록 없음(null)이 가장 앞, 그다음 오래된 순 */
export function byLastVisit(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  return a.localeCompare(b)
}

/** 다른 날 방문이 잡힌 와드를 뒤로 */
export function byNotScheduled(a: string | null, b: string | null): number {
  return Number(!!a) - Number(!!b)
}
