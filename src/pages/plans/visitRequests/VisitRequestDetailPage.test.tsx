import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import type { VisitRecommendation, VisitRequest } from '@/types'
import { decideVisitRequestDate, issueSeventyDecideLink, ensureUnitTokens, fetchSundayStatus, setUnitSundayPlan, setUnitSundays } from '@/services/visitRequestService'
import { VisitRequestDetailPage } from './VisitRequestDetailPage'

let request: VisitRequest
let recommendations: VisitRecommendation[]

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k),
    i18n: { language: 'ko' },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))
vi.mock('jotai', () => ({ useAtomValue: () => null, useSetAtom: () => vi.fn(), atom: vi.fn() }))
vi.mock('@/hooks/useTopBar', () => ({ useTopBar: vi.fn() }))
vi.mock('@/hooks/useLeaders', () => ({ useLeaders: () => ({ leaders: [], loading: false }) }))
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/hooks/useVisitRequests', () => ({
  useVisitRequest: () => ({ request, recommendations, loading: false, error: false }),
}))
vi.mock('@/services/visitRequestService', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/services/visitRequestService')>()
  return {
    alreadyVisitingWard: real.alreadyVisitingWard,
    decideVisitRequestDate: vi.fn(),
    deleteVisitRequest: vi.fn(),
    setVisitRequestStatus: vi.fn(),
    ensureUnitTokens: vi.fn().mockResolvedValue(undefined),
    setUnitSundays: vi.fn().mockResolvedValue(undefined),
    setUnitSundayPlan: vi.fn().mockResolvedValue(undefined),
    fetchSundayStatus: vi.fn().mockResolvedValue({ status: {}, lastVisitRegion: null }),
    updateVisitRequestText: vi.fn(),
    issueSeventyDecideLink: vi.fn().mockResolvedValue('feedface00112233feedface00112233'),
  }
})

beforeEach(() => {
  vi.mocked(decideVisitRequestDate).mockReset()
  vi.mocked(decideVisitRequestDate).mockResolvedValue()
  vi.mocked(toast.error).mockClear()
  vi.mocked(setUnitSundayPlan).mockClear()
  request = {
    id: 'r1',
    title: '1월 방문',
    seventyUid: 's1',
    seventyName: '김칠십',
    sundays: ['2027-01-10', '2027-01-17'],
    unitTokens: { u1: '0123456789abcdef', u2: 'fedcba9876543210' },
    status: 'open',
    units: [
      { id: 'u1', ko: '서울 스테이크', en: 'Seoul', wards: [{ id: 'w1', ko: '녹번 와드', en: 'N' }] },
      { id: 'u2', ko: '서울동 스테이크', en: 'Seoul E', wards: [{ id: 'w2', ko: '교문 와드', en: 'G' }] },
    ],
    decisions: {
      '2027-01-17': { unitId: 'u2', wardId: 'w2', wardName: '교문 와드', scheduleId: 'vr_r1_2027-01-17' },
    },
    createdBy: 's1',
    createdAt: '2026-11-01',
  }
  recommendations = [
    { unitId: 'u1', submitterName: '홍회장', submittedAt: '2026-11-02', picks: [{ date: '2027-01-10', wardId: 'w1', wardName: '녹번 와드' }] },
  ]
})

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/plans/recommendations/r1']}>
      <Routes>
        <Route path="/plans/recommendations/:requestId" element={<VisitRequestDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('VisitRequestDetailPage', () => {
  it('gives each stake its own link', () => {
    renderPage()
    const hrefs = screen.getAllByRole('link', { name: /visitRequest.matrix.openLink/ }).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual([
      expect.stringMatching(/\/recommend\/r1\/0123456789abcdef$/),
      expect.stringMatching(/\/recommend\/r1\/fedcba9876543210$/),
    ])
  })

  it('lets the seventy choose the Sundays for one stake, not ones decided elsewhere', async () => {
    const user = userEvent.setup()
    renderPage()
    // 서울 스테이크(u1): 1/10은 표의 칸을 눌러 넣고 뺄 수 있고, 1/17은 서울동으로 확정돼 고를 수 없다
    const u1Row = screen.getByRole('row', { name: /^서울 스테이크/ })
    const toggles = within(u1Row).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))
    expect(toggles).toHaveLength(1)
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true')
    await user.click(toggles[0])
    await waitFor(() => expect(setUnitSundays).toHaveBeenCalledWith('r1', 'u1', []))
    expect(within(u1Row).getByText(/visitRequest.decidedElsewhere/)).toHaveTextContent('교문 와드')
  })

  it('fills per-stake tokens on a request made before per-stake links', () => {
    request = { ...request, unitTokens: undefined }
    renderPage()
    expect(ensureUnitTokens).toHaveBeenCalled()
    expect(screen.getAllByText('visitRequest.linkPreparing')).toHaveLength(2)
  })

  it('orders candidates by visit priority with reasons', async () => {
    request = { ...request, decisions: {}, unitSundayRoles: { '2027-01-10': { primary: 'u2', backup: 'u1' } } }
    recommendations = [
      ...recommendations,
      { unitId: 'u2', submitterName: '김회장', note: '감독 새로 부름', submittedAt: '2026-11-03', picks: [{ date: '2027-01-10', wardId: 'w2', wardName: '교문 와드' }] },
    ]
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({
      status: {},
      lastVisitRegion: null,
      wardStats: { w1: { lastVisit: '2026-10-01', nextVisit: null, count12m: 1 }, w2: { lastVisit: null, nextVisit: null, count12m: 0 } },
    } as never)
    renderPage()
    const list = await screen.findByRole('list', { name: 'visitRequest.priority.listLabel' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('교문 와드'))
    const [first, second] = within(list).getAllByRole('listitem').filter((li) => li.parentElement === list)
    expect(first).toHaveTextContent('visitRequest.priority.top')
    expect(first).toHaveTextContent('visitRequest.priority.never')
    expect(first).toHaveTextContent('visitRequest.priority.primary')
    expect(first).toHaveTextContent('감독 새로 부름')
    expect(second).toHaveTextContent('녹번 와드')
    expect(second).toHaveTextContent('visitRequest.priority.backup')
  })

  it('creates the seventy confirm link and copies it; an existing link can be copied or opened', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPage()
    await user.click(screen.getByRole('button', { name: 'visitRequest.seventyLink.create' }))
    await waitFor(() => expect(issueSeventyDecideLink).toHaveBeenCalledWith('r1', false))
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/recommend\/decide\/r1\/feedface00112233feedface00112233$/))
  })

  it('never claims a new link was copied when the browser refused the copy', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    vi.mocked(toast.success).mockClear()
    request = { ...request, seventyToken: 'abcdefabcdefabcdefabcdefabcdefab' }
    renderPage()
    await user.click(screen.getByRole('button', { name: 'visitRequest.seventyLink.rotate' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.seventyLink.rotate' }))
    await waitFor(() => expect(issueSeventyDecideLink).toHaveBeenCalledWith('r1', true))
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('visitRequest.seventyLink.rotatedNotCopied'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('shows copy, open and replace once the request has a seventy link', () => {
    request = { ...request, seventyToken: 'abcdefabcdefabcdefabcdefabcdefab' }
    renderPage()
    expect(screen.getByRole('link', { name: 'visitRequest.seventyLink.open' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/recommend\/decide\/r1\/abcdefabcdefabcdefabcdefabcdefab$/),
    )
    expect(screen.getByRole('button', { name: 'visitRequest.seventyLink.rotate' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'visitRequest.seventyLink.create' })).not.toBeInTheDocument()
  })

  it('confirms a candidate only after the confirm sheet', async () => {
    const user = userEvent.setup()
    renderPage()
    const row = screen.getByText(/녹번 와드/).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'visitRequest.decide' }))
    expect(decideVisitRequestDate).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.decide' }))
    await waitFor(() =>
      expect(decideVisitRequestDate).toHaveBeenCalledWith('r1', '2027-01-10', { unitId: 'u1', wardId: 'w1' }),
    )
  })

  it('undoes a decided Sunday only after opening "change" — confirm and cancel never show together', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.queryByRole('button', { name: 'visitRequest.undecide' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'visitRequest.change' }))
    await user.click(screen.getByRole('button', { name: 'visitRequest.undecide' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.undecide' }))
    await waitFor(() => expect(decideVisitRequestDate).toHaveBeenCalledWith('r1', '2027-01-17', null))
  })

  it('confirming one Sunday leaves another Sunday\'s open "change" view alone', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'visitRequest.change' }))
    expect(screen.getByRole('button', { name: 'visitRequest.undecide' })).toBeInTheDocument()
    const row = screen.getByText(/녹번 와드/).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'visitRequest.decide' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.decide' }))
    await waitFor(() => expect(decideVisitRequestDate).toHaveBeenCalledWith('r1', '2027-01-10', { unitId: 'u1', wardId: 'w1' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'visitRequest.undecide' })).toBeInTheDocument()
  })

  it('switches a decided Sunday to another recommended ward with a "change" confirmation', async () => {
    const user = userEvent.setup()
    recommendations = [
      ...recommendations,
      { unitId: 'u1', submitterName: '홍회장', submittedAt: '2026-11-02', picks: [{ date: '2027-01-17', wardId: 'w1', wardName: '녹번 와드' }] },
    ].slice(1)
    renderPage()
    expect(screen.queryByRole('button', { name: 'visitRequest.changeTo' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'visitRequest.change' }))
    await user.click(screen.getByRole('button', { name: 'visitRequest.changeTo' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('visitRequest.confirmChangeTitle')
    expect(dialog).toHaveTextContent('"from":"서울동 스테이크 교문 와드"')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.changeTo' }))
    await waitFor(() =>
      expect(decideVisitRequestDate).toHaveBeenCalledWith('r1', '2027-01-17', { unitId: 'u1', wardId: 'w1' }),
    )
  })

  it('reloads visit stats when a decided Sunday switches ward, not only when dates change', async () => {
    const view = renderPage()
    await waitFor(() => expect(fetchSundayStatus).toHaveBeenCalled())
    const before = vi.mocked(fetchSundayStatus).mock.calls.length
    request = {
      ...request,
      decisions: { '2027-01-17': { unitId: 'u1', wardId: 'w1', wardName: '녹번 와드', scheduleId: 'vr_r1_2027-01-17' } },
    }
    view.rerender(
      <MemoryRouter initialEntries={['/plans/recommendations/r1']}>
        <Routes>
          <Route path="/plans/recommendations/:requestId" element={<VisitRequestDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => expect(vi.mocked(fetchSundayStatus).mock.calls.length).toBe(before + 1))
  })

  it('names the ward already booked when the seventy is visiting elsewhere that Sunday', async () => {
    vi.mocked(decideVisitRequestDate).mockRejectedValue(new Error('already-visiting:신촌 와드'))
    const user = userEvent.setup()
    renderPage()
    const row = screen.getByText(/녹번 와드/).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'visitRequest.decide' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'visitRequest.decide' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('visitRequest.alreadyVisiting:{"ward":"신촌 와드"}'),
    )
  })

  it('refills the recommended Sundays right away when no stake has answered', async () => {
    recommendations = []
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'visitRequest.balance.fill' }))
    await waitFor(() => expect(setUnitSundayPlan).toHaveBeenCalled())
    const [id, plan] = vi.mocked(setUnitSundayPlan).mock.calls[0]
    expect(id).toBe('r1')
    // 1/17은 서울동(u2)으로 확정 — 그 스테이크 링크에 남는다
    expect(plan.unitSundays.u2).toContain('2027-01-17')
    expect(plan.unitSundays.u1).not.toContain('2027-01-17')
    expect(plan.roles['2027-01-10'].primary).toBeDefined()
  })

  it('reads the whole month and pushes back a stake with a conference on a Sunday outside the request', async () => {
    recommendations = []
    const free = { busy: [], notes: [], unitBlocks: {}, councilRegionId: null }
    vi.mocked(fetchSundayStatus).mockResolvedValueOnce({
      status: {
        '2027-01-10': free,
        '2027-01-17': free,
        // 요청에 없는 1/24에 서울동(u2) 스테이크 대회
        '2027-01-24': { ...free, unitBlocks: { u2: '스테이크 대회' } },
      },
      lastVisitRegion: null,
      wardStats: {},
    })
    const user = userEvent.setup()
    renderPage()
    expect(vi.mocked(fetchSundayStatus).mock.calls.at(-1)![1]).toEqual([
      '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31',
    ])
    await user.click(await screen.findByRole('button', { name: 'visitRequest.balance.fill' }))
    await waitFor(() => expect(setUnitSundayPlan).toHaveBeenCalled())
    const [, plan] = vi.mocked(setUnitSundayPlan).mock.calls[0]
    // 평소에는 서울동(교문 와드)이 앞서지만, 1월에 대회가 있어 서울(u1)이 1순위
    expect(plan.roles['2027-01-10'].primary).toBe('u1')
  })

  it('asks before refilling when a stake has already answered', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'visitRequest.balance.fill' }))
    expect(setUnitSundayPlan).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('visitRequest.refillConfirmMessage')
    await user.click(within(dialog).getByRole('button', { name: 'visitRequest.balance.refill' }))
    await waitFor(() => expect(setUnitSundayPlan).toHaveBeenCalled())
  })

  it('marks the primary and backup stake in the stake table', () => {
    request = {
      ...request,
      unitSundays: { u1: ['2027-01-10'], u2: ['2027-01-10', '2027-01-17'] },
      unitSundayRoles: { '2027-01-10': { primary: 'u1', backup: 'u2' } },
    }
    const { container } = renderPage()
    expect(screen.getByRole('row', { name: /^서울 스테이크/ }).querySelector('[data-role="primary"]')).not.toBeNull()
    expect(screen.getByRole('row', { name: /^서울동 스테이크/ }).querySelector('[data-role="backup"]')).not.toBeNull()
    expect(container.querySelectorAll('[data-role]')).toHaveLength(2)
    expect(screen.getByRole('list', { name: 'visitRequest.matrix.legendLabel' })).toHaveTextContent('visitRequest.matrix.cell.primary')
  })

  it('says which stakes were asked about a Sunday that has no recommendation yet', () => {
    recommendations = []
    request = { ...request, unitSundays: { u1: ['2027-01-10'], u2: ['2027-01-10', '2027-01-17'] } }
    renderPage()
    expect(screen.getByText(/visitRequest.noCandidatesAsked/)).toHaveTextContent('서울 스테이크, 서울동 스테이크')
  })

  it('keeps refill off until the Sunday status and visit history arrive', () => {
    vi.mocked(fetchSundayStatus).mockReturnValueOnce(new Promise(() => {}))
    renderPage()
    expect(screen.getByRole('button', { name: 'visitRequest.balance.fill' })).toBeDisabled()
  })
})

