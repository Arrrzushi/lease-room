import { subjectOf } from '../engine/engine'
import type { SubjectId, Verdict } from '../engine/types'

export type Lang = 'en' | 'hi'

export const roomName = (id: SubjectId, lang: Lang) => (lang === 'hi' ? subjectOf(id).nameHi : subjectOf(id).name)

export const VERDICT: Record<Verdict, { en: string; hi: string; means: string }> = {
  open: { en: 'Door open', hi: 'दरवाज़ा खुला', means: 'Fair as written' },
  ajar: { en: 'Door ajar', hi: 'दरवाज़ा अधखुला', means: 'Ask about this' },
  shut: { en: 'Door shut', hi: 'दरवाज़ा बंद', means: 'One-sided' },
  missing: { en: 'Not built', hi: 'बना ही नहीं', means: 'Not in the agreement' },
}
