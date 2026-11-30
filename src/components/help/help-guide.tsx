'use client';

import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Section } from '@/components/layout/section';
import { Input } from '@/components/ui/input';
import { fill } from '@/lib/i18n/fill';
import { type HelpBlock, type HelpSection, type HelpTopic, idHelp } from '@/lib/i18n/id-help';
import { useDebouncedValue } from '@/lib/use-debounced';

/** Every word of a topic, lower case, so a search matches the question and the answer alike. */
function textOf(section: HelpSection, topic: HelpTopic): string {
  const parts: string[] = [section.title, topic.q];
  for (const block of topic.body) {
    if ('p' in block) parts.push(block.p);
    else if ('steps' in block) parts.push(...block.steps);
    else if ('list' in block) parts.push(...block.list);
    else if ('terms' in block) for (const t of block.terms) parts.push(t.term, t.text);
    else if ('note' in block) parts.push(block.note);
    else parts.push(block.example);
  }
  return parts.join(' ').toLowerCase();
}

function Block({ block }: { block: HelpBlock }) {
  if ('p' in block) return <p>{block.p}</p>;
  if ('steps' in block) {
    return (
      <ol className="grid list-decimal gap-1.5 pl-5 marker:font-bold marker:text-primary-text">
        {block.steps.map((step) => (
          <li key={step} className="pl-1">
            {step}
          </li>
        ))}
      </ol>
    );
  }
  if ('list' in block) {
    return (
      <ul className="grid list-disc gap-1.5 pl-5 marker:text-primary-text">
        {block.list.map((item) => (
          <li key={item} className="pl-1">
            {item}
          </li>
        ))}
      </ul>
    );
  }
  if ('terms' in block) {
    return (
      <dl className="grid gap-2.5">
        {block.terms.map((term) => (
          <div key={term.term} className="grid gap-0.5 rounded-xl bg-muted/50 px-3 py-2">
            <dt className="font-heading text-sm font-semibold text-foreground">{term.term}</dt>
            <dd>{term.text}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if ('note' in block) {
    return (
      <div className="rounded-xl border-l-4 border-primary bg-primary/5 px-3 py-2">
        <p className="font-heading text-xs font-semibold uppercase tracking-wide text-primary-text">
          {idHelp.noteLabel}
        </p>
        <p>{block.note}</p>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2">
      <p className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {idHelp.exampleLabel}
      </p>
      <p className="tabular-nums text-foreground">{block.example}</p>
    </div>
  );
}

/**
 * Questions open in place: each is a native <details>, so a keyboard opens it with Enter or Space and
 * a screen reader hears whether it is open. While a search is typed, the matching topics are shown
 * open and the others are hidden.
 */
export function HelpGuide({
  sections,
  description,
  contact,
}: {
  sections: HelpSection[];
  description: string;
  contact: string;
}) {
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim().toLowerCase(), 150);
  const words = useMemo(() => query.split(/\s+/).filter(Boolean), [query]);

  const shown = useMemo(
    () =>
      sections
        .map((section) => ({
          section,
          topics:
            words.length === 0
              ? section.topics
              : section.topics.filter((topic) => {
                  const text = textOf(section, topic);
                  return words.every((w) => text.includes(w));
                }),
        }))
        .filter((s) => s.topics.length > 0),
    [sections, words],
  );
  const matches = shown.reduce((n, s) => n + s.topics.length, 0);

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title={idHelp.title} description={description} />

      <div className="grid gap-2">
        <label className="grid gap-1 text-sm font-medium" htmlFor="help-search">
          {idHelp.search}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="help-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={idHelp.searchHint}
            className="pl-10"
          />
        </div>
        {words.length > 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {matches > 0 ? fill(idHelp.results, { n: matches }) : idHelp.noResults}
          </p>
        ) : null}
      </div>

      {words.length === 0 ? (
        <nav aria-labelledby="help-contents">
          <h2 id="help-contents" className="mb-2 text-base">
            {idHelp.contents}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {sections.map((s) => (
              <li key={s.id}>
                <a
                  href={`#bantuan-${s.id}`}
                  className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm font-medium clay-flat hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {shown.map(({ section, topics }) => (
        <Section
          key={section.id}
          id={`bantuan-${section.id}`}
          title={section.title}
          description={section.summary}
          className="scroll-mt-24"
        >
          <div className="grid gap-2">
            {topics.map((topic) => (
              <details
                // remounts when a search starts or ends, so the open state follows the search
                key={`${words.length > 0 ? 'found' : 'all'}:${topic.q}`}
                open={words.length > 0}
                className="group rounded-2xl bg-background/60 ring-1 ring-border open:ring-primary/40"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">{topic.q}</span>
                  <ChevronDown
                    className="size-5 shrink-0 text-primary-text transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="grid gap-3 px-4 pb-4 text-sm leading-relaxed text-muted-foreground">
                  {topic.body.map((block, i) => (
                    // blocks never move: the index is their identity
                    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of text blocks
                    <Block key={i} block={block} />
                  ))}
                </div>
              </details>
            ))}
          </div>
        </Section>
      ))}

      <p className="text-center text-sm text-muted-foreground">{contact}</p>
    </div>
  );
}
