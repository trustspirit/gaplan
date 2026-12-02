import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { AppUser, VisitRequest } from '@/types'
import { createVisitRequest, fetchSundayStatus } from '@/services/visitRequestService'
import { VisitRequestPanel } from './VisitRequestPanel'

let me: Partial<AppUser>
let requests: VisitRequest[] = []

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))
vi.mock('jotai', () => ({ useAtomValue: () => me, useSetAtom: () => vi.fn(), atom: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/hooks/useUsers', () => ({ useUsers: () => ({ users: [] }) }))
vi.mock('@/hooks/useVisitRequests', () => ({
  useVisitRequests: () => ({ requests, loading: false, error: false }),
}))
vi.mock('@/services/visitRequestService', () => ({
  createVisitRequest: vi.fn().mockResolvedValue('new1'),
  fetchSundayStatus: vi.fn().mockResolvedValue({ status: {}, lastVisitRegion: null }),
}))

function regionTags() {
  return screen.queryAllByRole('button', { name: /visitRequest.regionSwitch/ })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-15T09:00:00+09:00'))
  me = { uid: 's1', role: 'seventy', name: '김칠십', regionIds: ['seoul', 'seoul-south'] }
  requests = []
})
afterEach(() => vi.useRealTimers())

function renderPanel() {
  render(
    <MemoryRouter>
      <VisitRequestPanel />
    </MemoryRouter>,
  )
}

describe('VisitRequestPanel', () => {
  it('preselects the free Sundays of the next quarter and alternates CCs', async () => {
    renderPanel()
    // 2027년 1분기: 일요일 13개 중 금식 주일 3개를 뺀 10개
    await waitFor(() => expect(regionTags()).toHaveLength(10))
    const names = regionTags().map((b) => b.textContent)
    expect(names.slice(0, 4)).toEqual(['서울', '서울남', '서울', '서울남'])
    expect(screen.getByRole('textbox', { name: 'visitRequest.title' })).toHaveValue(
      'visitRequest.quarterTitle:{"year":2027,"q":1}',
    )
  })

  it('starts with the other CC when the last visit before the quarter was to the first one', async () => {
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({ status: {}, lastVisitRegion: 'seoul' })
    renderPanel()
    await waitFor(() => expect(regionTags()).toHaveLength(10))
    expect(regionTags()[0]).toHaveTextContent('서울남')
    expect(screen.getByText(/visitRequest.regionLast/)).toBeInTheDocument()
  })

  it('keeps an afternoon coordinating council Sunday open and fixed to that CC', async () => {
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({
      status: {
        '2027-01-17': { busy: [], notes: [], unitBlocks: {}, councilRegionId: 'seoul' },
      },
      lastVisitRegion: null,
    })
    renderPanel()
    // 1/10 서울남, 1/17 서울(고정), 1/24 서울남 — 고정된 날 앞뒤로 번갈아 간다
    await waitFor(() => expect(screen.getByText('visitRequest.councilShort')).toBeInTheDocument())
    const fixed = screen.getByTitle(/visitRequest.councilPinned/)
    expect(fixed).toHaveTextContent('서울')
    expect(regionTags()).toHaveLength(9) // 고정된 날은 바꾸는 단추가 아니다
    expect(regionTags().slice(0, 2).map((b) => b.textContent)).toEqual(['서울남', '서울남'])
    expect(screen.queryByText(/visitRequest.regionRepeat/)).not.toBeInTheDocument()
  })

  it('lists why each left-out Sunday cannot be picked', async () => {
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({
      status: {
        '2027-01-10': {
          busy: [{ kind: 'schedule', scheduleType: 'ward_visit', label: '상당 와드', publicLabel: false }],
          notes: [], unitBlocks: {}, councilRegionId: null,
        },
        '2027-02-14': { busy: [], notes: [], unitBlocks: { 'seoul-stake': '서울 스테이크 대회' }, councilRegionId: null },
      },
      lastVisitRegion: null,
    })
    renderPanel()
    const items = () => [...screen.getByRole('list').querySelectorAll('li')].map((li) => li.textContent ?? '')
    await waitFor(() => expect(items().some((x) => x.includes('상당 와드'))).toBe(true))
    expect(items().some((x) => x.includes('schedule.type.ward_visit') && x.includes(' · 상당 와드'))).toBe(true)
    expect(items().filter((x) => x.includes('visitRequest.reason.fast'))).toHaveLength(3)
    expect(items().some((x) => x.includes('서울 스테이크(서울 스테이크 대회)'))).toBe(true)
  })

  it('warns when two Sundays in a row get the same CC, and can re-alternate', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(regionTags()).toHaveLength(10))
    await user.click(regionTags()[1]) // 서울남 → 서울: 앞 일요일과 같아진다
    expect(screen.getByRole('alert')).toHaveTextContent('visitRequest.regionRepeat')
    await user.click(screen.getByRole('button', { name: 'visitRequest.regionRotate' }))
    expect(screen.queryByText(/visitRequest.regionRepeat/)).not.toBeInTheDocument()
  })

  it('sends the CC of each Sunday with the request', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(regionTags()).toHaveLength(10))
    await user.click(screen.getByRole('button', { name: 'visitRequest.create' }))
    await waitFor(() => expect(createVisitRequest).toHaveBeenCalled())
    const input = vi.mocked(createVisitRequest).mock.calls[0][0]
    expect(Object.keys(input.sundayRegions ?? {})).toEqual(input.sundays)
    expect(input.sundayRegions?.['2027-01-10']).toBe('seoul')
    expect(input.regions).toEqual([
      { id: 'seoul', name: '서울 CC' },
      { id: 'seoul-south', name: '서울남 CC' },
    ])
    expect(input.units.every((u) => u.regionId === 'seoul' || u.regionId === 'seoul-south')).toBe(true)
  })

  it('shows the most overdue wards of the CC under each picked Sunday', async () => {
    me = { ...me, regionIds: ['busan'] }
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({
      status: {},
      lastVisitRegion: null,
      wardStats: {
        'busan-gwangan': { lastVisit: '2026-11-01', nextVisit: null, count12m: 1 },
        'busan-gupo': { lastVisit: '2025-01-05', nextVisit: null, count12m: 0 },
      },
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('visitRequest.picksTitle')).toBeInTheDocument())
    expect(fetchSundayStatus).toHaveBeenLastCalledWith('s1', expect.any(Array), undefined, { withWardStats: true })
    // 10개 일요일마다 3곳씩
    expect(screen.getAllByText(/^recommend\.tone/)).toHaveLength(30)
    // 방문 기록이 있는 두 와드는 기록 없는 와드들 뒤로 밀린다 — 첫 일요일에는 나오지 않는다
    const firstRow = screen.getAllByRole('listitem').find((li) => li.textContent?.includes('recommend.toneNever'))!
    expect(firstRow).not.toHaveTextContent('광안 와드')
    expect(firstRow).not.toHaveTextContent('구포 지부')
  })

  it('saves the recommended stakes for each Sunday with the request', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(regionTags()).toHaveLength(10))
    await user.click(screen.getByRole('button', { name: 'visitRequest.create' }))
    await waitFor(() => expect(createVisitRequest).toHaveBeenCalled())
    const input = vi.mocked(createVisitRequest).mock.calls.at(-1)![0]
    expect(Object.keys(input.unitSundays ?? {}).sort()).toEqual(input.units.map((u) => u.id).sort())
    const roles = input.unitSundayRoles ?? {}
    expect(Object.keys(roles).sort()).toEqual([...input.sundays].sort())
    for (const date of input.sundays) {
      const { primary, backup } = roles[date]
      expect(input.unitSundays?.[primary!]).toContain(date)
      if (backup) expect(input.unitSundays?.[backup]).toContain(date)
      // 그날 CC 차례의 스테이크만
      const cc = input.sundayRegions?.[date]
      expect(input.units.find((u) => u.id === primary)?.regionId).toBe(cc)
    }
  })

  it('shows the primary and backup stake under each picked Sunday', async () => {
    me = { ...me, regionIds: ['busan'] }
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({ status: {}, lastVisitRegion: null, wardStats: {} })
    renderPanel()
    await waitFor(() => expect(screen.getByText('visitRequest.picksTitle')).toBeInTheDocument())
    expect(screen.getAllByText(/^visitRequest\.pickRoles/)).toHaveLength(10)
  })

  it('does not assign CCs to a seventy with a single CC', async () => {
    me = { ...me, regionIds: ['busan'] }
    renderPanel()
    await waitFor(() => expect(screen.getByText(/visitRequest.sundaysHint/)).toHaveTextContent('"count":10'))
    expect(regionTags()).toHaveLength(0)
  })

  it('puts open requests on top with progress and keeps the new-request form folded', async () => {
    const user = userEvent.setup()
    const base = {
      seventyUid: 's1', seventyName: '김칠십', units: [{ id: 'u1', ko: 'A', en: 'A', wards: [] }, { id: 'u2', ko: 'B', en: 'B', wards: [] }],
      createdBy: 's1', createdAt: '2026-11-01',
    }
    requests = [
      {
        ...base, id: 'r1', title: '1분기 방문', status: 'open', dueDate: '2026-11-17',
        sundays: ['2026-11-08', '2026-11-22', '2026-11-29'], respondedUnitIds: ['u1'],
        decisions: { '2026-11-29': { unitId: 'u1', wardId: 'w', wardName: 'W' } },
      },
      { ...base, id: 'r0', title: '지난 분기', status: 'closed', sundays: ['2026-08-02'], decisions: {} },
    ]
    renderPanel()
    const open = screen.getByRole('list', { name: 'visitRequest.list.openLabel' })
    expect(open).toHaveTextContent('1분기 방문')
    expect(open).not.toHaveTextContent('지난 분기')
    expect(screen.getAllByRole('progressbar').map((b) => b.getAttribute('aria-valuenow'))).toEqual(['1', '1'])
    expect(open).toHaveTextContent('visitRequest.list.nextOpen:{"date":')
    expect(open).toHaveTextContent('"count":1')
    expect(open).toHaveTextContent('visitRequest.list.missed:{"count":1}')
    expect(open).toHaveTextContent('visitRequest.list.dueIn:{"date":"11/17","days":2}')
    expect(screen.getByText('visitRequest.list.closedCount:{"count":1}')).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: 'visitRequest.create' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /visitRequest.list.new/ }))
    expect(screen.getByRole('button', { name: 'visitRequest.create' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'visitRequest.list.hideForm' }))
    expect(screen.queryByRole('button', { name: 'visitRequest.create' })).not.toBeInTheDocument()
  })
})
