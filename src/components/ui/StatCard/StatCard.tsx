import { useId, type ReactNode } from 'react'
import clsx from 'clsx'
import styles from './StatCard.module.scss'

interface StatCardProps {
  label: string
  /** 숫자. 불러오는 중에는 스켈레톤을 넣어 라벨은 그대로 보인다 */
  value: ReactNode
  unit?: string
  note?: string
  tone?: 'neutral' | 'warning'
  children?: ReactNode
  className?: string
}

export function StatCard({
  label,
  value,
  unit,
  note,
  tone = 'neutral',
  children,
  className,
}: StatCardProps) {
  const labelId = useId()
  return (
    <div className={clsx(styles.card, className)} role="group" aria-labelledby={labelId}>
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      {/* div — 불러오는 중에는 value에 스켈레톤(div)이 온다 */}
      <div className={styles.value}>
        {value}
        {unit && <span className={styles.unit}>{unit}</span>}
      </div>
      {children}
      {note && <p className={clsx(styles.note, styles[tone])}>{note}</p>}
    </div>
  )
}
