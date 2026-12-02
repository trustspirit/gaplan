import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SeventyDecideRequest } from '@/types'
import SeventyDecidePage from './SeventyDecidePage'

const getMock = vi.fn()
const decideMock = vi.fn()
const statsMock = vi.fn()

vi.mock('@/services/publicFunctions', () => ({
  publicCallable: (name: string) =>
    name === 'getVisitRequestForSeventy' ? getMock : name === 'getVisitStatsForSeventy' ? statsMock : decideMock,
}))
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
    i18n: { language: 'ko' },
  }),
}))

function data(over: Partial<SeventyDecideRequest> = {}): SeventyDecideRequest {
  return {
    title: '1월 방문',
    seventyName: '김칠십',
    dueDate: null,
    status: 'open',
    sundays: ['2027-01-10'],
    units: [
      { id: 'u1', ko: '서울 스테이크', en: 'S', wards: [{ id: 'w1', ko: '녹번 와드', en: 'N' }] },
      { id: 'u2', ko: '서울동 스테이크', en: 'E', wards: [{ id: 'w2', ko: '교문 와드', en: 'G' }] },
    ],
    sundayRegions: {},
    regions: [],
    unitSundayRoles: { '2027-01-10': { primary: 'u2', backup: 'u1' } },
    decisions: {},
    recommendations: [
      { unitId: 'u1', submitterName: '홍', submittedAt: '2026-11-01', picks: [{ date: '2027-01-10', wardId: 'w1', wardName: '녹번 와드' }] },
      { unitId: 'u2', submitterName: '김', note: '꼭 부탁', submittedAt: '2026-11-02', picks: [{ date: '2027-01-10', wardId: 'w2', wardName: '교문 와드' }] },
    ],
    sundayStatus: {},
    wardStats: { w1: { lastVisit: '2026-10-01', nextVisit: null, count12m: 1 } },
    ...over,
  }
}

beforeEach(() => {
  getMock.mockReset()
  decideMock.mockReset()
  statsMock.mockReset()
  window.history.replaceState(null, '', '/recommend/decide/r1/abc')
})

describe('SeventyDecidePage', () => {
  it('shows the fixed labels while loading, with skeletons only where data goes', () => {
    getMock.mockReturnValue(new Promise(() => {}))
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    expect(screen.getByText('visitRequest.seventyPage.title')).toBeInTheDocument()
    expect(screen.getByText('visitRequest.seventyPage.intro')).toBeInTheDocument()
    expect(screen.getByText('visitRequest.statDecided')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'recommend.loading' })).toBeInTheDocument()
  })

  it('opens the stats tab and comes back to confirming, keeping the view in the address', async () => {
    getMock.mockResolvedValue({ data: data() })
    statsMock.mockResolvedValue({ data: { today: '2026-12-02', regionIds: [], schedules: [] } })
    const user = userEvent.setup()
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })

    await user.click(screen.getByRole('button', { name: 'visitRequest.seventyPage.tabStats' }))
    expect(window.location.search).toBe('?view=stats')
    expect(await screen.findByText('visitRequest.seventyPage.statsPeriod')).toBeInTheDocument()
    await waitFor(() => expect(statsMock).toHaveBeenCalledWith({ requestId: 'r1', token: 'abc' }))
    expect(screen.queryByRole('list', { name: 'visitRequest.priority.listLabel' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'visitRequest.seventyPage.tabDecide' }))
    expect(window.location.search).toBe('')
    expect(screen.getByRole('list', { name: 'visitRequest.priority.listLabel' })).toBeInTheDocument()
  })

  it('goes back to confirming with the browser back button', async () => {
    getMock.mockResolvedValue({ data: data() })
    statsMock.mockResolvedValue({ data: { today: '2026-12-02', regionIds: [], schedules: [] } })
    const user = userEvent.setup()
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })
    await user.click(screen.getByRole('button', { name: 'visitRequest.seventyPage.tabStats' }))
    await screen.findByText('visitRequest.seventyPage.statsPeriod')

    window.history.back()
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })).toBeInTheDocument()
  })

  it('shows the board in priority order with reasons, without signing in', async () => {
    getMock.mockResolvedValue({ data: data() })
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    const list = await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })
    expect(getMock).toHaveBeenCalledWith({ requestId: 'r1', token: 'abc' })
    const rows = within(list).getAllByRole('listitem').filter((li) => li.parentElement === list)
    expect(rows[0]).toHaveTextContent('교문 와드')
    expect(rows[0]).toHaveTextContent('visitRequest.priority.never')
    expect(rows[0]).toHaveTextContent('꼭 부탁')
    expect(rows[1]).toHaveTextContent('녹번 와드')
  })

  it('confirms through the link and reloads', async () => {
    const user = userEvent.setup()
    getMock.mockResolvedValue({ data: data() })
    decideMock.mockResolvedValue({ data: { success: true } })
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    const list = await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })
    const first = within(list).getAllByRole('listitem')[0]
    await user.click(within(first).getByRole('button', { name: 'visitRequest.decide' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.decide' }))
    await waitFor(() =>
      expect(decideMock).toHaveBeenCalledWith({ requestId: 'r1', token: 'abc', date: '2027-01-10', unitId: 'u2', wardId: 'w2' }),
    )
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2))
  })

  it('still lets the seventy confirm a ward already visited on another day — only flags it', async () => {
    getMock.mockResolvedValue({
      data: data({ wardStats: { w1: { lastVisit: null, nextVisit: '2027-02-07', count12m: 0 } } }),
    })
    render(<SeventyDecidePage requestId="r1" token="abc" />)
    const list = await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })
    const rows = within(list).getAllByRole('listitem').filter((li) => li.parentElement === list)
    expect(rows[1]).toHaveTextContent('녹번 와드')
    expect(rows[1]).toHaveTextContent('visitRequest.priority.scheduled')
    expect(within(rows[1]).getByRole('button', { name: 'visitRequest.decide' })).toBeEnabled()
  })

  it('says the link is invalid when the server refuses the token', async () => {
    getMock.mockRejectedValue({ code: 'functions/permission-denied' })
    render(<SeventyDecidePage requestId="r1" token="bad" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('visitRequest.seventyPage.invalid')
    expect(screen.queryByRole('button', { name: 'visitRequest.seventyPage.retry' })).not.toBeInTheDocument()
  })
})
