/**
 * 칠십인 확정 링크(`/recommend/decide/{id}/{token}`)의 링크 미리보기(카카오톡 등). 미리보기는 JS를 돌리지
 * 않고 문서의 <title>·og 태그만 읽으므로 서버(seventyDecideRenderer)가 문서에 심는다.
 * firebase를 import하지 않는 순수 함수 — 테스트에서 바로 부른다.
 */

export interface DecideLinkMeta {
  title: string
  description: string
}

/** 토큰이 틀리거나 요청이 없을 때 — 요청 제목을 흘리지 않는다 */
export const DEFAULT_DECIDE_META: DecideLinkMeta = { title: 'GA Plan', description: '지역 칠십인 일정' }

/** 토큰이 맞는 요청의 미리보기. lang=en이면 영어로 */
export function decideLinkMeta(
  request: { title?: string; seventyName?: string } | null,
  lang: 'ko' | 'en' = 'ko',
): DecideLinkMeta {
  if (!request) return DEFAULT_DECIDE_META
  const title = (request.title ?? '').trim()
  const name = (request.seventyName ?? '').trim()
  if (lang === 'en') {
    return {
      title: title ? `Confirm visits · ${title}` : 'Confirm visits',
      description: name
        ? `Elder ${name}, confirm the ward to visit each Sunday.`
        : 'Confirm the ward to visit each Sunday.',
    }
  }
  return {
    title: title ? `방문 확정 · ${title}` : '방문 확정',
    description: name
      ? `${name} 장로님, 일요일마다 방문할 와드를 확정해 주세요.`
      : '일요일마다 방문할 와드를 확정해 주세요.',
  }
}

/** 속성값과 <title> 안에 넣을 글 — 요청 제목은 사람이 쓴 것이라 <, >, &, " 를 모두 막는다 */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** recommend.html의 제목·og 태그를 바꾼다. 태그가 없으면 그대로 둔다 */
export function withDecideMeta(html: string, meta: DecideLinkMeta, pageUrl: string): string {
  const t = escapeHtml(meta.title)
  const d = escapeHtml(meta.description)
  const u = escapeHtml(pageUrl)
  // 함수 리플레이서 — 제목에 $& 같은 패턴이 있어도 치환 문자열로 해석되지 않게
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${t}</title>`)
    .replace(/<meta property="og:title"[^>]*\/?>/, () => `<meta property="og:title" content="${t}" />`)
    .replace(/<meta property="og:description"[^>]*\/?>/, () => `<meta property="og:description" content="${d}" />`)
    .replace(/<meta property="og:url"[^>]*\/?>/, () => `<meta property="og:url" content="${u}" />`)
}

/** `/recommend/decide/{id}/{token}`의 두 조각. 아니면 null */
export function decidePathParams(path: string): { requestId: string; token: string } | null {
  const m = path.match(/^\/recommend\/decide\/([^/]+)\/([^/]+)\/?$/)
  if (!m) return null
  try {
    return { requestId: decodeURIComponent(m[1]), token: decodeURIComponent(m[2]) }
  } catch {
    return null
  }
}
