/**
 * 렌더러 함수(publicScheduleRenderer·seventyDecideRenderer)가 메타를 고쳐 내줄 엔트리 HTML을 호스팅에서 받는다.
 *
 * 인스턴스에 일정 시간 묶어 두지 않는다 — 엔트리 HTML은 해시가 붙은 /assets/*.js를 가리키는데, 새 호스팅
 * 릴리스는 예전 파일을 지우고 그 주소를 catch-all이 index.html(text/html)로 답한다. 묶어 둔 예전 HTML을
 * 내주면 모듈 스크립트가 MIME 오류로 멈춰 빈 화면이 된다. 매번 받는 비용은 호스팅 CDN 왕복 하나다.
 * 받지 못할 때만(호스팅 장애) 마지막으로 받은 것을 쓴다.
 */
const HOSTING_URL = 'https://gaplan-fccfe.web.app'

const lastGood = new Map<string, string>()

async function fetchOnce(path: string): Promise<string> {
  const r = await fetch(`${HOSTING_URL}${path}`, { signal: AbortSignal.timeout(4000) })
  if (!r.ok) throw new Error(`${path} -> ${r.status}`)
  return r.text()
}

/** 한 번 더 시도하고, 그래도 안 되면 마지막으로 받은 것. 아무것도 없으면 던진다 */
export async function loadEntryHtml(path: string, fetcher: (p: string) => Promise<string> = fetchOnce): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const html = await fetcher(path)
      lastGood.set(path, html)
      return html
    } catch {
      // 다음 시도로
    }
  }
  const stale = lastGood.get(path)
  if (stale) return stale
  throw new Error(`${path} fetch failed`)
}

/** 호스팅에서 문서를 받지 못했을 때 — 몇 초 뒤 스스로 다시 연다(no-store로 CDN이 이 실패를 물고 있지 않게) */
export function retryPageHtml(title: string, message: string): string {
  return (
    `<!doctype html><html lang="ko"><head><meta charset="UTF-8"/>` +
    `<meta http-equiv="refresh" content="5"/><title>${title}</title></head>` +
    `<body><p>${message}</p></body></html>`
  )
}

/** 테스트용 */
export function resetEntryHtmlForTest(): void {
  lastGood.clear()
}
