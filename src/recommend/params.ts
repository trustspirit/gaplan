/** `/recommend/{requestId}/{token}`의 두 조각. 라우터 없이 읽는다(이 엔트리는 react-router를 싣지 않는다). */
export function recommendParams(pathname: string): { requestId?: string; token?: string } {
  const m = pathname.match(/^\/recommend\/([^/]+)\/([^/]+)\/?$/)
  if (!m) return {}
  const requestId = safeDecode(m[1])
  const token = safeDecode(m[2])
  return requestId !== null && token !== null ? { requestId, token } : {}
}

/** 칠십인 확정 링크 `/recommend/decide/{requestId}/{token}`. 아니면 null */
export function seventyDecideParams(pathname: string): { requestId: string; token: string } | null {
  const m = pathname.match(/^\/recommend\/decide\/([^/]+)\/([^/]+)\/?$/)
  if (!m) return null
  const requestId = safeDecode(m[1])
  const token = safeDecode(m[2])
  // 깨진 주소도 확정 화면으로 보낸다 — 거기서 "올바르지 않은 링크"라고 말한다(빈 화면 대신)
  return { requestId: requestId ?? '', token: token ?? '' }
}

/** 메신저가 망가뜨린 %-인코딩(예: %E0%A4%A)은 URIError를 던진다 — 모듈 맨 위에서 불려 화면 전체가 멈추지 않게 */
function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}
