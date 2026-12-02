/** 추천 요청 목록 카드의 진행 상황. 로그인 앱 전용 — 회장 추천 링크가 싣는 utils/visitRequest와 따로 둔다. */
import dayjs from 'dayjs'

export interface RequestSummary {
  responded: number
  units: number
  decided: number
  sundays: number
  /** 아직 확정하지 않은 일요일 중 오늘 이후 가장 가까운 날. 없으면 null */
  nextOpenSunday: string | null
  /** 확정하지 않은 채 지나간 일요일 수 */
  missedSundays: number
  /** 마감일까지 남은 날(오늘 마감이면 0, 지났으면 음수). 마감일이 없으면 null */
  dueInDays: number | null
}

/** 요청 목록 카드에 보일 진행 상황 — 상세 화면에 들어가지 않고도 다음 할 일을 알 수 있게 */
export function requestSummary(
  r: {
    sundays: string[]
    units: { id: string }[]
    decisions?: Record<string, unknown>
    respondedUnitIds?: string[]
    dueDate?: string | null
  },
  today: string,
): RequestSummary {
  const unitIds = new Set(r.units.map((u) => u.id))
  const open = [...r.sundays].sort().filter((d) => !r.decisions?.[d])
  return {
    responded: new Set((r.respondedUnitIds ?? []).filter((id) => unitIds.has(id))).size,
    units: unitIds.size,
    decided: r.sundays.length - open.length,
    sundays: r.sundays.length,
    nextOpenSunday: open.find((d) => d >= today) ?? null,
    missedSundays: open.filter((d) => d < today).length,
    dueInDays: r.dueDate ? dayjs(r.dueDate).diff(dayjs(today), 'day') : null,
  }
}
