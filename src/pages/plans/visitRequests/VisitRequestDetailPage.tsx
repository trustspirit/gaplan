import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import dayjs from 'dayjs'
import clsx from 'clsx'
import { ChevronLeft } from 'lucide-react'
import { useAtomValue } from 'jotai'
import { useVisitRequest } from '@/hooks/useVisitRequests'
import { authUserAtom } from '@/store/authAtom'
import { getShareSettings, setShareLang, setShareTemplate, type ShareSettings } from '@/services/userSettingsService'
import { useLeaders } from '@/hooks/useLeaders'
import type { ShareLang } from '@/utils/shareTemplate'
import { useTopBar } from '@/hooks/useTopBar'
import {
  decideVisitRequestDate,
  deleteVisitRequest,
  ensureUnitTokens,
  fetchSundayStatus,
  setUnitSundayPlan,
  setVisitRequestStatus,
  updateVisitRequestText,
  translateVisitRequest,
  aiUnavailable,
} from '@/services/visitRequestService'
import { englishIsCurrent, englishSource, presidentsOfUnits } from '../../../../functions/src/requestEnglish'
import { recommendUnitSundays } from '../../../../functions/src/visitPlanBalance'
import { ROUTES } from '@/router/routes'
import { GUIDANCE_MAX, monthSundays, requestProgress } from '@/utils/visitRequest'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmSheet,
  ErrorState,
  Input,
  LoadingState,
  Textarea,
} from '@/components/ui'
import { GuidanceField } from './GuidanceField'
import { SundayDecisionBoard } from './SundayDecisionBoard'
import { SeventyDecideLink } from './SeventyDecideLink'
import { StakeLinkList } from './StakeLinkList'
import { PlanBalance } from './PlanBalance'
import type { WardVisitStat } from '@/types'
import type { SundayStatus } from '../../../../functions/src/visitSundayAvailability'
import styles from './VisitRequestDetailPage.module.scss'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function VisitRequestDetailPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { requestId } = useParams<{ requestId: string }>()
  const { request, recommendations, loading, error } = useVisitRequest(requestId)
  useTopBar({ subtext: request?.title })

  const [wardStats, setWardStats] = useState<Record<string, WardVisitStat>>({})
  const [sundayStatus, setSundayStatus] = useState<Record<string, SundayStatus>>({})
  // 요청 일요일이 든 달의 모든 일요일의 스테이크 막힘 — 그 달 스테이크 대회가 있는 스테이크를 추천에서 뒤로 민다
  const [monthUnitBlocks, setMonthUnitBlocks] = useState<Record<string, Record<string, string>>>({})
  const [statusLoad, setStatusLoad] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [statusSaving, setStatusSaving] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [textDraft, setTextDraft] = useState<{ title: string; note: string; guidance: string } | null>(null)
  const [textSaving, setTextSaving] = useState(false)
  const [confirmRefill, setConfirmRefill] = useState(false)
  // 스테이크별 링크 보내기 설정(언어별 안내문, 스테이크별 언어) — 사람마다 하나, 모든 요청에 쓴다
  const authUser = useAtomValue(authUserAtom)
  const uid = authUser?.uid
  const [share, setShare] = useState<ShareSettings>({ templates: { ko: null, en: null }, langs: {} })
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    getShareSettings(uid)
      .then((s) => !cancelled && setShare(s))
      .catch(() => {}) // 못 받으면 기본 안내문·한국어로 보낸다
    return () => {
      cancelled = true
    }
  }, [uid])
  const saveShareTemplates = async (next: Record<ShareLang, string | null>) => {
    if (!uid) return
    const changed = (['ko', 'en'] as const).filter((l) => next[l] !== share.templates[l])
    await Promise.all(changed.map((l) => setShareTemplate(uid, l, next[l])))
    setShare((prev) => ({ ...prev, templates: next }))
  }
  const changeShareLang = (unitId: string, lang: ShareLang) => {
    if (!uid) return
    const before = share.langs
    const langs = { ...before }
    if (lang === 'en') langs[unitId] = 'en'
    else delete langs[unitId]
    setShare((prev) => ({ ...prev, langs }))
    setShareLang(uid, unitId, lang).catch(() => {
      setShare((prev) => ({ ...prev, langs: before }))
      toast.error(t('visitRequest.shareTemplate.saveFailed'))
    })
  }
  // 안내문의 {회장} — 스테이크/지방부 회장 명단에서 이름을 찾는다
  const { leaders } = useLeaders()
  const presidents = useMemo(
    () => presidentsOfUnits(request?.units ?? [], leaders),
    [leaders, request?.units],
  )
  // 영어로 보내는 스테이크가 있으면 요청 값을 영어로 옮겨 둔다(원문이 바뀌면 다시). 요청마다 한 번만 묻는다.
  const englishSrc = useMemo(
    () => (request ? englishSource(request, presidents) : null),
    [request, presidents],
  )
  const english = englishSrc && englishIsCurrent(request?.english, englishSrc) ? request?.english ?? null : null
  const needsEnglish = !!request?.units.some((u) => share.langs[u.id] === 'en')
  const [englishPending, setEnglishPending] = useState(false)
  const askedEnglish = useRef<string | null>(null)
  useEffect(() => {
    if (!request || !englishSrc || !needsEnglish || english || !uid) return
    const key = `${request.id}:${JSON.stringify(englishSrc)}`
    if (askedEnglish.current === key) return
    askedEnglish.current = key
    setEnglishPending(true)
    translateVisitRequest(request.id)
      .catch((err) => {
        if (!aiUnavailable(err)) toast.error(t('visitRequest.englishFailed'))
      })
      .finally(() => setEnglishPending(false))
  }, [request, englishSrc, needsEnglish, english, uid, t])
  const [refilling, setRefilling] = useState(false)

  const reqId = request?.id
  const seventyUid = request?.seventyUid
  const sundaysKey = request?.sundays.join(',') ?? ''
  // 날짜와 와드 — 확정된 일요일의 와드만 바꿔도 방문 기록(다음 방문)이 달라지므로 다시 받는다
  const decisionKey = request
    ? Object.entries(request.decisions ?? {})
        .map(([d, dec]) => `${d}:${dec.wardId}`)
        .sort()
        .join(',')
    : ''
  useEffect(() => {
    if (!reqId || !seventyUid || !sundaysKey) return
    let cancelled = false
    // 일요일 상황과 와드 방문 기록(회장들이 보는 것과 같은 집계). 참고용이라 실패해도 화면은 그대로 쓴다.
    // 그 달의 다른 일요일(요청에 없는 날)도 함께 묻는다 — 스테이크 대회를 놓치지 않게.
    // 화면의 일요일 상황은 요청 일요일만 남긴다. 서버 한도(60)를 넘으면 요청 일요일만 묻는다.
    const requested = sundaysKey.split(',')
    const months = monthSundays(requested)
    const asked = months.length <= 60 ? [...new Set([...months, ...requested])].sort() : requested
    fetchSundayStatus(seventyUid, asked, reqId, { withWardStats: true })
      .then((s) => {
        if (cancelled) return
        setSundayStatus(Object.fromEntries(requested.filter((d) => s.status[d]).map((d) => [d, s.status[d]])))
        setMonthUnitBlocks(Object.fromEntries(Object.entries(s.status).map(([d, st]) => [d, st.unitBlocks])))
        setWardStats(s.wardStats ?? {})
        setStatusLoad('ready')
      })
      .catch(() => !cancelled && setStatusLoad('failed'))
    return () => {
      cancelled = true
    }
    // 확정이 바뀌면 "다음 방문"이 달라지므로 다시 받는다.
  }, [reqId, decisionKey, seventyUid, sundaysKey])

  // 스테이크별 링크 이전에 만든 요청 — 스테이크별 토큰을 한 번 채운다(공용 링크는 더 열리지 않는다).
  const needsTokens = !!request && !request.unitTokens
  useEffect(() => {
    if (!needsTokens || !request) return
    ensureUnitTokens(request).catch(() => toast.error(t('visitRequest.linkPrepareFailed')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsTokens, reqId])

  if (loading) {
    return (
      <div className={styles.page}>
        <LoadingState shape="list" rows={4} />
      </div>
    )
  }
  if (error || !request) {
    return (
      <div className={styles.page}>
        <ErrorState title={error ? t('visitRequest.loadFailed') : t('visitRequest.notFound')} />
      </div>
    )
  }

  const progress = requestProgress(request, recommendations)

  const handleSaveText = async () => {
    if (!textDraft || !textDraft.title.trim()) return
    setTextSaving(true)
    try {
      await updateVisitRequestText(request.id, {
        title: textDraft.title.trim(),
        note: textDraft.note.trim(),
        guidance: textDraft.guidance.trim().slice(0, GUIDANCE_MAX),
      })
      toast.success(t('visitRequest.textSaved'))
      setTextDraft(null)
    } catch {
      toast.error(t('visitRequest.textSaveFailed'))
    } finally {
      setTextSaving(false)
    }
  }

  /** 복사했으면 true. quiet면 토스트는 부른 쪽이 띄운다 */
  const handleCopy = async (text: string, opts?: { quiet?: boolean }): Promise<boolean> => {
    const ok = await copyText(text)
    if (!opts?.quiet) {
      if (ok) toast.success(t('visitRequest.copied'))
      else toast.error(t('visitRequest.copyFailed'))
    }
    return ok
  }

  const handleStatus = async () => {
    const next = request.status === 'open' ? 'closed' : 'open'
    setStatusSaving(true)
    try {
      await setVisitRequestStatus(request.id, next)
      toast.success(next === 'closed' ? t('visitRequest.closed') : t('visitRequest.reopened'))
    } catch {
      toast.error(t(next === 'closed' ? 'visitRequest.closeFailed' : 'visitRequest.reopenFailed'))
    } finally {
      setStatusSaving(false)
    }
  }

  /** 지금 방문 기록·일요일 상황으로 추천 배정을 다시 만든다. 칠십인이 막힌 날은 빼고, 확정된 날은 그대로 둔다. */
  const refill = async () => {
    const sundays = request.sundays.filter((d) => request.decisions?.[d] || !sundayStatus[d]?.busy.length)
    const plan = recommendUnitSundays({
      sundays,
      request,
      wardStats,
      // 요청에 없는 같은 달 일요일도 넘긴다 — 그 달에 스테이크 대회가 있는 스테이크를 뒤로 밀려고
      unitBlocks: monthUnitBlocks,
    })
    setRefilling(true)
    try {
      await setUnitSundayPlan(request.id, { unitSundays: plan.unitSundays, roles: plan.roles })
      toast.success(t('visitRequest.refillDone'))
      setConfirmRefill(false)
    } catch {
      toast.error(t('visitRequest.unitSundaysFailed'))
    } finally {
      setRefilling(false)
    }
  }
  // 이미 응답한 스테이크가 있으면 그 스테이크의 일요일도 바뀐다 — 한 번 묻는다.
  const handleRefill = () => (recommendations.length > 0 ? setConfirmRefill(true) : void refill())

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteVisitRequest(request.id)
      toast.success(t('visitRequest.deleted'))
      navigate(ROUTES.planVisitRequests)
    } catch {
      toast.error(t('visitRequest.deleteFailed'))
      setDeleting(false)
    }
  }

  return (
    <div className={styles.page}>
      <Link to={ROUTES.planVisitRequests} className={styles.back}>
        <ChevronLeft size={16} aria-hidden />
        {t('visitRequest.back')}
      </Link>

      <header className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>{request.title}</h1>
          <div className={styles.headMeta}>
            <span>{request.seventyName}</span>
            {request.dueDate && (
              <span>{t('recommend.dueBy', { date: dayjs(request.dueDate).format(t('recommend.dateFormat')) })}</span>
            )}
            <Badge variant={request.status === 'open' ? 'success' : 'default'}>
              {request.status === 'open' ? t('visitRequest.statusOpen') : t('visitRequest.statusClosed')}
            </Badge>
          </div>
        </div>
        <dl className={styles.progress}>
          <div className={styles.progressItem}>
            <dt>{t('visitRequest.statResponded')}</dt>
            <dd>
              <strong>{progress.respondedUnits}</strong> / {progress.totalUnits}
            </dd>
          </div>
          <div className={styles.progressItem}>
            <dt>{t('visitRequest.statDecided')}</dt>
            <dd>
              <strong>{progress.decidedSundays}</strong> / {progress.totalSundays}
            </dd>
          </div>
        </dl>
        <div className={styles.headActions}>
          <Button variant="secondary" size="sm" loading={statusSaving} onClick={handleStatus}>
            {request.status === 'open' ? t('visitRequest.close') : t('visitRequest.reopen')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowDelete(true)}>
            {t('visitRequest.delete')}
          </Button>
        </div>
      </header>

      {/* 스테이크별 배정 — 분포를 보고, 칸을 눌러 고치고, 링크를 보낸다. 요청을 만든 직후 가장 먼저 할 일 */}
      <Card>
        <CardHeader title={t('visitRequest.shareTitle')} />
        <CardBody className={styles.assignBody}>
          <PlanBalance
            request={request}
            sundayStatus={sundayStatus}
            wardStats={wardStats}
            load={statusLoad}
            onRefill={handleRefill}
            refilling={refilling && !confirmRefill}
          >
            <StakeLinkList
              request={request}
              recommendations={recommendations}
              sundayStatus={sundayStatus}
              wardStats={wardStats}
              ready={statusLoad === 'ready'}
              onCopy={handleCopy}
              shareTemplates={share.templates}
              shareLangs={share.langs}
              presidents={presidents}
              english={english}
              englishPending={englishPending}
              onSaveTemplates={uid ? saveShareTemplates : undefined}
              onSetLang={uid ? changeShareLang : undefined}
            />
          </PlanBalance>
          <p className={styles.hint}>{t('visitRequest.shareHint')}</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t('visitRequest.boardTitle')} />
        <CardBody>
          <SeventyDecideLink
            requestId={request.id}
            token={request.seventyToken}
            seventyName={request.seventyName}
            onCopy={handleCopy}
          />
          <p className={styles.hint}>{t('visitRequest.boardHint')}</p>
          <SundayDecisionBoard
            request={request}
            recommendations={recommendations}
            sundayStatus={sundayStatus}
            wardStats={wardStats}
            decide={(date, pick) =>
              decideVisitRequestDate(request.id, date, pick ? { unitId: pick.unitId, wardId: pick.wardId } : null)
            }
          />
        </CardBody>
      </Card>

      {/* 회장들이 보는 문구 — 강조 사항은 요청 중에도 바꿀 수 있다 */}
      <Card>
        <CardHeader
          title={t('visitRequest.textTitle')}
          action={
            !textDraft && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setTextDraft({ title: request.title, note: request.note ?? '', guidance: request.guidance ?? '' })
                }
              >
                {t('visitRequest.editText')}
              </Button>
            )
          }
        />
        <CardBody>
          {textDraft ? (
            <div className={styles.textForm}>
              <Input
                label={t('visitRequest.title')}
                value={textDraft.title}
                maxLength={80}
                onChange={(e) => setTextDraft({ ...textDraft, title: e.target.value })}
              />
              <GuidanceField
                value={textDraft.guidance}
                onChange={(guidance) => setTextDraft({ ...textDraft, guidance })}
              />
              <Textarea
                label={t('visitRequest.note')}
                value={textDraft.note}
                rows={3}
                onChange={(e) => setTextDraft({ ...textDraft, note: e.target.value })}
              />
              <div className={styles.shareActions}>
                <Button size="sm" loading={textSaving} disabled={!textDraft.title.trim()} onClick={handleSaveText}>
                  {t('visitRequest.saveText')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setTextDraft(null)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.textView}>
              <p className={clsx(styles.guidanceText, !request.guidance && styles.hint)}>
                {request.guidance || t('visitRequest.guidanceNone')}
              </p>
              {request.note && <p className={styles.hint}>{request.note}</p>}
            </div>
          )}
        </CardBody>
      </Card>

      <ConfirmSheet
        open={confirmRefill}
        title={t('visitRequest.balance.refill')}
        message={t('visitRequest.refillConfirmMessage', { count: recommendations.length })}
        confirmLabel={t('visitRequest.balance.refill')}
        loading={refilling}
        onConfirm={refill}
        onCancel={() => !refilling && setConfirmRefill(false)}
      />
      <ConfirmSheet
        open={showDelete}
        tone="danger"
        title={t('visitRequest.delete')}
        subject={request.title}
        confirmLabel={t('visitRequest.delete')}
        message={t('visitRequest.deleteMessage')}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setShowDelete(false)}
      />
    </div>
  )
}
