import { type Locale, localHref } from '@/lib/marketing-locale';
import { For } from 'solid-js';
import { canonicalOrigin } from '@/lib/app-origin';
import { CampaignLink } from '@/lib/attribution-link';
import type { Question } from './search-details-schema';

export {
  collectionPageSchema,
  faqSchema,
  freeOffer,
  proOffer,
  softwareSchema,
  studioSchema,
  techArticleSchema,
  type Question,
} from './search-details-schema';

export function StructuredData(props: { nodes: object[]; locale?: Locale }) {
  const locale = () => props.locale ?? "en";
  const json = () => JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': props.locale ? props.nodes.map(node => ({ ...node, inLanguage:locale() })) : props.nodes,
  }, (key, value) => {
    if ((key === 'url' || key === '@id') && typeof value === 'string' && value.startsWith(canonicalOrigin + '/')) {
      return canonicalOrigin + localHref(value.slice(canonicalOrigin.length), locale());
    }
    return value;
  }).replace(/</g, '\\u003c');
  return <script type="application/ld+json" innerHTML={json()} />;
}

export function Faq(props: { questions: readonly Question[] }) {
  return <dl class="faq-list"><For each={props.questions}>{({ question, answer }) => <div>
    <dt>{question}</dt><dd>{typeof answer === 'string' ? answer : <For each={answer}>{part =>
      typeof part === 'string' ? part : part.href === 'mailto:hi@sylphx.com'
        ? <a class="inline-link" href={part.href} rel="external">{part.text}</a>
        : <CampaignLink class="inline-link" href={part.href}>{part.text}</CampaignLink>
    }</For>}</dd>
  </div>}</For></dl>;
}
