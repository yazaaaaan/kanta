import { ArrowDownToLine, ArrowUpFromLine, Boxes, Contact, IndianRupee, Tag } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { Dot, Empty, List, Page, Row, Section } from '@/components/ui'
import { markSeen, useActivity, useSeen, type ActivityKind } from '@/lib/activity'
import * as f from '@/lib/format'
import { useT } from '@/lib/i18n'
import { useSession } from '@/lib/session'

const ICON: Record<ActivityKind, typeof Tag> = { in: ArrowDownToLine, out: ArrowUpFromLine, pay: IndianRupee, rate: Tag, material: Boxes, party: Contact }
const TONE: Record<ActivityKind, 'in' | 'out' | 'money' | 'neutral'> = {
  in: 'in',
  out: 'out',
  pay: 'money',
  rate: 'money',
  material: 'neutral',
  party: 'neutral',
}

/** What the team added in the last 30 days. Opening it clears the bell. */
export function Activity() {
  const { t, lang } = useT()
  const { me } = useSession()
  const items = useActivity()
  const seen = useSeen(me?.id)

  // Which rows were new when the screen opened; they keep their marker until you leave.
  const fresh = useMemo(() => {
    if (!seen) return new Set<string>()
    const keys = new Set(seen.keys)
    return new Set(items.filter((i) => i.by && !keys.has(i.key) && i.arrived > seen.since).map((i) => i.key))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (me)
      markSeen(
        me.id,
        items.map((i) => i.key),
      )
  }, [me, items])

  return (
    <Page title={t('activity')} back="/">
      <p className="px-1 pt-1 text-sm text-steel">{t('activityHint')}</p>
      <Section>
        {items.length ? (
          <List>
            {items.map((i) => {
              const Icon = ICON[i.kind]
              return (
                <Row
                  key={i.key}
                  to={i.to}
                  left={<Dot tone={TONE[i.kind]}>{<Icon className="size-5" />}</Dot>}
                  title={i.title}
                  sub={[i.sub, `${t('addedBy')} ${i.by ?? t('you')}`].filter(Boolean).join(' · ')}
                  right={
                    fresh.has(i.key) ? (
                      <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-on-accent">{t('newBadge')}</span>
                    ) : undefined
                  }
                  rightSub={f.timeAgo(i.at, lang)}
                />
              )
            })}
          </List>
        ) : (
          <Empty title={t('activityEmpty')} />
        )}
      </Section>
    </Page>
  )
}
