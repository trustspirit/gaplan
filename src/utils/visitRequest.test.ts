import dayjs from 'dayjs'
import { describe, it, expect } from 'vitest'
import {
  upcomingSundays,
  quarterSundays,
  monthSundays,
  upcomingQuarters,
  quarterKey,
  unitsSnapshotForRegions,
  requestProgress,
  recommendUrl,
  wardRecency,
} from './visitRequest'
import { candidatesForSunday, prioritizeCandidates } from './visitDecision'
import { requestSummary } from './visitRequestSummary'
import type { VisitRecommendation } from '@/types'

describe('upcomingSundays', () => {
  it('평일 기준으로 다음 일요일부터 센다', () => {
    // 2026-11-18은 수요일
    expect(upcomingSundays(3, dayjs('2026-11-18'))).toEqual(['2026-11-22', '2026-11-29', '2026-12-06'])
  })

  it('오늘이 일요일이면 오늘은 빼고 다음 주 일요일부터', () => {
    expect(upcomingSundays(1, dayjs('2026-11-15'))).toEqual(['2026-11-22'])
  })
})

describe('unitsSnapshotForRegions', () => {
  it('담당 CC의 스테이크와 와드를 찍는다', () => {
    const units = unitsSnapshotForRegions(['seoul'])
    const seoul = units.find((u) => u.id === 'seoul-stake')!
    expect(seoul.ko).toBe('서울 스테이크')
    expect(seoul.wards.map((w) => w.ko)).toContain('녹번 와드')
    expect(units.every((u) => u.wards.length > 0)).toBe(true)
  })

  it('CC가 여럿이면 모두 합친다', () => {
    const ids = unitsSnapshotForRegions(['seoul', 'busan']).map((u) => u.id)
    expect(ids).toContain('seoul-stake')
    expect(ids).toContain('busan-stake')
  })
})

const recs: VisitRecommendation[] = [
  {
    unitId: 'a', submitterName: 'A 회장', submittedAt: '2026-11-02T00:00:00Z',
    picks: [{ date: '2027-01-10', wardId: 'a1', wardName: 'A1 와드' }],
  },
  {
    unitId: 'b', submitterName: 'B 회장', submittedAt: '2026-11-01T00:00:00Z', note: '감독 새로 부름',
    picks: [
      { date: '2027-01-10', wardId: 'b1', wardName: 'B1 와드' },
      { date: '2027-01-17', wardId: 'b2', wardName: 'B2 와드' },
    ],
  },
]

describe('candidatesForSunday / rankCandidates', () => {
  it('그 일요일에 들어온 추천만 모은다', () => {
    expect(candidatesForSunday(recs, '2027-01-10').map((c) => c.wardId)).toEqual(['a1', 'b1'])
    expect(candidatesForSunday(recs, '2027-01-17').map((c) => c.note)).toEqual(['감독 새로 부름'])
    expect(candidatesForSunday(recs, '2027-01-24')).toEqual([])
  })

  const base = { date: '2027-01-10', today: '2027-01-01', wardStats: {} }

  it('확정이 없고 기록이 같으면 먼저 낸 추천이 위로', () => {
    const ranked = prioritizeCandidates(candidatesForSunday(recs, '2027-01-10'), { ...base, decisions: {} })
    expect(ranked.map((c) => c.unitId)).toEqual(['b', 'a'])
    expect(ranked.map((c) => c.rank)).toEqual([1, 2])
    expect(ranked[0].reasons).toContainEqual({ kind: 'never' })
  })

  it('이미 확정된 방문이 많은 스테이크는 아래로, 이유에 적는다', () => {
    const ranked = prioritizeCandidates(candidatesForSunday(recs, '2027-01-10'), {
      ...base,
      decisions: { '2027-01-17': { unitId: 'b', wardId: 'b2', wardName: 'B2 와드' } },
    })
    expect(ranked.map((c) => c.unitId)).toEqual(['a', 'b'])
    expect(ranked[0].reasons).toContainEqual({ kind: 'stakeFirst' })
    expect(ranked[1].reasons).toContainEqual({ kind: 'stakeDecided', count: 1 })
  })

  it('방문이 오래된 와드가 위로 — 같으면 1순위 스테이크', () => {
    const cands = candidatesForSunday(recs, '2027-01-10')
    const byStale = prioritizeCandidates(cands, {
      ...base,
      decisions: {},
      wardStats: {
        a1: { lastVisit: '2026-01-01', nextVisit: null },
        b1: { lastVisit: '2026-12-01', nextVisit: null },
      },
    })
    expect(byStale.map((c) => c.unitId)).toEqual(['a', 'b'])
    expect(byStale[0].reasons[0]).toEqual({ kind: 'stale', months: 12 })
    expect(byStale[1].reasons[0]).toEqual({ kind: 'recent' })

    const byRole = prioritizeCandidates(cands, { ...base, decisions: {}, roles: { primary: 'a', backup: 'b' } })
    expect(byRole.map((c) => c.unitId)).toEqual(['a', 'b'])
    expect(byRole[0].reasons).toContainEqual({ kind: 'primary' })
    expect(byRole[1].reasons).toContainEqual({ kind: 'backup' })
  })

  it('다른 날 방문이 잡힌 와드는 맨 아래로 — 확정은 막지 않는다', () => {
    const ranked = prioritizeCandidates(candidatesForSunday(recs, '2027-01-10'), {
      ...base,
      decisions: {},
      wardStats: { b1: { lastVisit: null, nextVisit: '2027-02-07' } },
    })
    expect(ranked.map((c) => [c.unitId, c.scheduledElsewhere])).toEqual([['a', false], ['b', true]])
    expect(ranked[1].reasons[0]).toEqual({ kind: 'scheduled', date: '2027-02-07' })
  })

  it('이 일요일에 확정된 와드 자신은 잡힘으로 보지 않는다', () => {
    const ranked = prioritizeCandidates(candidatesForSunday(recs, '2027-01-10'), {
      ...base,
      decisions: { '2027-01-10': { unitId: 'b', wardId: 'b1', wardName: 'B1' } },
      wardStats: { b1: { lastVisit: null, nextVisit: '2027-01-10' } },
    })
    expect(ranked.find((c) => c.unitId === 'b')!.scheduledElsewhere).toBe(false)
  })

  it('이 일요일에 확정된 와드라도 다른 날에도 잡혀 있으면 겹침으로 알린다', () => {
    const ranked = prioritizeCandidates(candidatesForSunday(recs, '2027-01-10'), {
      ...base,
      decisions: { '2027-01-10': { unitId: 'b', wardId: 'b1', wardName: 'B1' } },
      wardStats: { b1: { lastVisit: null, nextVisit: '2027-01-03' } },
    })
    const b = ranked.find((c) => c.unitId === 'b')!
    expect(b.scheduledElsewhere).toBe(true)
    expect(b.reasons[0]).toEqual({ kind: 'scheduled', date: '2027-01-03' })
  })
})

describe('requestProgress', () => {
  it('응답한 스테이크와 확정한 일요일을 센다 — 요청에 없는 스테이크의 추천은 세지 않는다', () => {
    expect(
      requestProgress(
        {
          units: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
          sundays: ['2027-01-10', '2027-01-17'],
          decisions: { '2027-01-10': {} },
        },
        [{ unitId: 'a' }, { unitId: 'zzz' }],
      ),
    ).toEqual({ respondedUnits: 1, totalUnits: 3, decidedSundays: 1, totalSundays: 2 })
  })
})

describe('recommendUrl', () => {
  it('공개 추천 경로를 만든다', () => {
    expect(recommendUrl('r1', 'abcd', 'https://x.app')).toBe('https://x.app/recommend/r1/abcd')
  })
})

describe('wardRecency', () => {
  const today = '2026-11-15'
  it('통계 화면과 같은 구간으로 나눈다', () => {
    expect(wardRecency({ lastVisit: '2026-10-04' }, today).tone).toBe('fresh')
    expect(wardRecency({ lastVisit: '2026-08-02' }, today).tone).toBe('aging')
    expect(wardRecency({ lastVisit: '2026-03-01' }, today)).toMatchObject({ tone: 'stale', monthsSince: 8 })
    expect(wardRecency({ lastVisit: null }, today).tone).toBe('never')
    expect(wardRecency(undefined, today).tone).toBe('never')
  })
})

describe('quarters', () => {
  it('lists the Sundays of a quarter after today', () => {
    const all = quarterSundays({ year: 2027, q: 1 }, dayjs('2026-11-15'))
    expect(all[0]).toBe('2027-01-03')
    expect(all[all.length - 1]).toBe('2027-03-28')
    expect(all).toHaveLength(13)
    expect(quarterSundays({ year: 2026, q: 4 }, dayjs('2026-12-20'))).toEqual(['2026-12-27'])
  })

  it('starts from this quarter while it still has Sundays left', () => {
    expect(upcomingQuarters(2, dayjs('2026-11-15')).map(quarterKey)).toEqual(['2026-Q4', '2027-Q1'])
    expect(upcomingQuarters(1, dayjs('2026-12-27')).map(quarterKey)).toEqual(['2027-Q1'])
  })
})

describe('monthSundays', () => {
  it('lists every Sunday of the months the dates fall in', () => {
    expect(monthSundays(['2027-01-17', '2027-02-14', '2027-01-10'])).toEqual([
      '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31',
      '2027-02-07', '2027-02-14', '2027-02-21', '2027-02-28',
    ])
  })

  it('returns nothing for no dates', () => {
    expect(monthSundays([])).toEqual([])
  })
})

describe('requestSummary', () => {
  const r = {
    sundays: ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24'],
    units: [{ id: 'a' }, { id: 'b' }],
    decisions: { '2027-01-10': {} },
    respondedUnitIds: ['a', 'zzz'],
    dueDate: '2027-01-08',
  }

  it('응답·확정을 세고, 다음 미확정 일요일과 지나간 미확정 일요일을 찾는다', () => {
    expect(requestSummary(r, '2027-01-05')).toEqual({
      responded: 1, units: 2, decided: 1, sundays: 4,
      nextOpenSunday: '2027-01-17', missedSundays: 1, dueInDays: 3,
    })
  })

  it('마감일이 지나면 음수, 없으면 null — 남은 일요일이 없으면 null', () => {
    const s = requestSummary({ ...r, dueDate: null }, '2027-02-01')
    expect(s.dueInDays).toBeNull()
    expect(s.nextOpenSunday).toBeNull()
    expect(requestSummary(r, '2027-01-10').dueInDays).toBe(-2)
  })
})
