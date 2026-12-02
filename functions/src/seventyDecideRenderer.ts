import { onRequest } from 'firebase-functions/v2/https'
import * as admin from 'firebase-admin'
import { loadEntryHtml, retryPageHtml } from './hostingEntryHtml'
import { PUBLIC_MAX_INSTANCES } from './publicLimits'
import { seventyTokenMatches, type VisitRequestDoc } from './visitRequestLogic'
import { decideLinkMeta, decidePathParams, DEFAULT_DECIDE_META, withDecideMeta } from './decideLinkMeta'

const HOSTING_URL = 'https://gaplan-fccfe.web.app'
const ID_RE = /^[\w-]+$/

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
      loadEntryHtml('/recommend.html').catch(() => null),
      requestForLink(req.path).catch(() => null),
    ])
    if (!html) {
      res.status(503).set('Cache-Control', 'no-store').set('Content-Type', 'text/html; charset=utf-8')
        .send(retryPageHtml('GA Plan', '화면을 불러오지 못했습니다. 잠시 후 자동으로 다시 엽니다.'))
      return
    }
    const meta = request ? decideLinkMeta(request, lang) : DEFAULT_DECIDE_META
    res.set('Content-Type', 'text/html; charset=utf-8')
    // 브라우저도 공유 캐시도 담아 두지 않는다 — 담아 둔 문서는 새 호스팅 릴리스에서 지워진 /assets를
    // 가리켜 빈 화면이 된다(hostingEntryHtml.ts). 토큰이 든 주소이기도 하다.
    res.set('Cache-Control', 'no-cache')
    res.send(withDecideMeta(html, meta, `${HOSTING_URL}${req.path}`))
  },
)
