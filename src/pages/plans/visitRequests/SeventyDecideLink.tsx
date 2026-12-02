import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Copy, ExternalLink, Link2 } from 'lucide-react'
import { Button, ConfirmSheet } from '@/components/ui'
import { issueSeventyDecideLink } from '@/services/visitRequestService'
import { seventyDecideUrl } from '@/utils/visitRequest'
import styles from './SeventyDecideLink.module.scss'

interface Props {
  requestId: string
  /** 요청 문서의 토큰 — 없으면 아직 링크가 없다 */
  token: string | undefined
  seventyName: string
  onCopy: (text: string) => void
}

/**
 * 칠십인 확정 링크 — 로그인 없이 이 요청의 일요일을 확정하는 칠십인 전용 링크.
 * 집행서기가 만들어 칠십인에게 보낸다. 링크가 새면 "새 링크로 바꾸기"로 예전 링크를 끊는다.
 */
export function SeventyDecideLink({ requestId, token, seventyName, onCopy }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const url = token ? seventyDecideUrl(requestId, token) : null

  const issue = async (rotate: boolean) => {
    setBusy(true)
    try {
      const next = await issueSeventyDecideLink(requestId, rotate)
      onCopy(seventyDecideUrl(requestId, next))
      if (rotate) toast.success(t('visitRequest.seventyLink.rotated'))
      setConfirmRotate(false)
    } catch {
      toast.error(t('visitRequest.seventyLink.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.box} aria-label={t('visitRequest.seventyLink.title')}>
      <div className={styles.text}>
        <span className={styles.title}>
          <Link2 size={16} aria-hidden />
          {t('visitRequest.seventyLink.title')}
        </span>
        <span className={styles.hint}>{t('visitRequest.seventyLink.hint', { name: seventyName })}</span>
      </div>
      <div className={styles.actions}>
        {url ? (
          <>
            <Button size="sm" onClick={() => onCopy(url)}>
              <Copy size={14} aria-hidden />
              {t('visitRequest.seventyLink.copy')}
            </Button>
            <a className={styles.open} href={url} target="_blank" rel="noreferrer">
              <ExternalLink size={14} aria-hidden />
              {t('visitRequest.seventyLink.open')}
            </a>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmRotate(true)}>
              {t('visitRequest.seventyLink.rotate')}
            </Button>
          </>
        ) : (
          <Button size="sm" loading={busy} onClick={() => issue(false)}>
            <Link2 size={14} aria-hidden />
            {t('visitRequest.seventyLink.create')}
          </Button>
        )}
      </div>
      <ConfirmSheet
        open={confirmRotate}
        tone="danger"
        title={t('visitRequest.seventyLink.rotate')}
        message={t('visitRequest.seventyLink.rotateMessage')}
        confirmLabel={t('visitRequest.seventyLink.rotate')}
        loading={busy}
        onConfirm={() => issue(true)}
        onCancel={() => !busy && setConfirmRotate(false)}
      />
    </section>
  )
}
