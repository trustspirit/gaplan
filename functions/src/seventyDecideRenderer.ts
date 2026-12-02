import { onRequest } from 'firebase-functions/v2/https'
import * as admin from 'firebase-admin'
import { createTtlCache } from './publicScheduleRendererCache'
import { PUBLIC_MAX_INSTANCES } from './publicLimits'
import { seventyTokenMatches, type VisitRequestDoc } from './visitRequestLogic'
import { decideLinkMeta, decidePathParams, DEFAULT_DECIDE_META, withDecideMeta } from './decideLinkMeta'

const HOSTING_URL = 'https://gaplan-fccfe.web.app'
const ID_RE = /^[\w-]+$/
const htmlCache = createTtlCache<string>(5 * 60 * 1000)

/** 추천 링크 엔트리(recommend.html). 정적 파일이라 이 함수로 다시 들어오지 않는다 */
async function loadRecommendHtml(): Promise<string> {
  const cached = htmlCache.getFresh()
  if (cached) return cached
  try {
    const r = await fetch(`${HOSTING_URL}/recommend.html`, { signal: AbortSignal.timeout(5000) })
    if (!r.ok) throw new Error(`recommend.html -> ${r.status}`)
    const html = await r.text()
    htmlCache.set(html)
    return html
  } catch (e) {
    const stale = htmlCache.getStale()
    if (stale) return stale
    throw e
  }
}

/** 토큰이 맞으면 요청 제목·칠십인 이름, 아니면 null — 틀린 토큰에는 아무것도 알려 주지 않는다 */
async function requestForLink(path: string): Promise<VisitRequestDoc | null> {
  const p = decidePathParams(path)
  if (!p || !ID_RE.test(p.requestId)) return null
  const snap = await admin.firestore().collection('visitRequests').doc(p.requestId).get()
  if (!snap.exists) return null
  const doc = snap.data() as VisitRequestDoc
  return doc.seventyUid && seventyTokenMatches(doc, p.token) ? doc : null
}

/**
 * 칠십인 확정 링크(`/recommend/decide/**`, firebase.json rewrite)의 문서. 카카오톡 같은 링크 미리보기가
 * 요청 제목을 보이도록 <title>·og 태그만 바꿔 recommend.html을 그대로 내준다 — 화면은 그 엔트리가 그린다.
 */
export const seventyDecideRenderer = onRequest(
  { region: 'asia-northeast3', maxInstances: PUBLIC_MAX_INSTANCES },
  async (req, res) => {
    const lang = req.query.lang === 'en' ? 'en' : 'ko'
    const [html, request] = await Promise.all([
      loadRecommendHtml().catch(() => null),
      requestForLink(req.path).catch(() => null),
    ])
    if (!html) {
      res.status(503).set('Cache-Control', 'no-store').set('Content-Type', 'text/html; charset=utf-8')
        .send('<!doctype html><html lang="ko"><head><meta charset="UTF-8"/><title>GA Plan</title></head>' +
          '<body><p>화면을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p></body></html>')
      return
    }
    const meta = request ? decideLinkMeta(request, lang) : DEFAULT_DECIDE_META
    res.set('Content-Type', 'text/html; charset=utf-8')
    // 토큰이 든 주소라 공유 캐시에 오래 두지 않는다 — 링크를 바꾸면 곧 예전 제목이 사라지게
    res.set('Cache-Control', 'private, max-age=60')
    res.send(withDecideMeta(html, meta, `${HOSTING_URL}${req.path}`))
  },
)
