import { META_LABELS, metaFragmentId } from '../content';
import type { Config, DocKind, DocSection, DocumentData, Fragment, MetaKey } from '../types';
import { brandMark } from './brand';
import { h } from './dom';

export const KIND_LABELS: Record<DocKind, string> = {
  policy: 'Політика',
  regulation: 'Положення',
  order: 'Наказ',
  methodology: 'Методика',
  register: 'Реєстр',
  statement: 'Декларація',
  plan: 'План',
  procedure: 'Процедура',
  protocol: 'Протокол',
  log: 'Журнал',
};

export interface RenderedDocument {
  el: HTMLElement;
  /** id фрагмента → елемент, на який клікають */
  fragments: Map<string, HTMLElement>;
  /** id розділу (або 'meta') → блок, який підсвічує підказка «Де шукати» */
  sections: Map<string, HTMLElement>;
}

function fragmentAttrs(id: string, extra?: string) {
  return {
    class: extra ? `frag ${extra}` : 'frag',
    tabindex: 0,
    'data-frag': id,
    'aria-haspopup': 'dialog',
  };
}

export function renderDocument(config: Config, doc: DocumentData): RenderedDocument {
  const fragments = new Map<string, HTMLElement>();
  const sections = new Map<string, HTMLElement>();

  // Шапка: реквізити документа — теж фрагменти, бо невідповідність буває й тут
  const metaRows: HTMLElement[] = [];
  for (const key of Object.keys(META_LABELS) as MetaKey[]) {
    if (!(key in doc.meta)) continue;
    const value = doc.meta[key];
    const id = metaFragmentId(doc.id, key);
    const row = h(
      'tr',
      fragmentAttrs(id, 'frag--row'),
      h('th', { scope: 'row' }, META_LABELS[key]),
      h('td', { class: key === 'number' || key === 'version' || key === 'date' ? 'mono' : null }, value ?? '—'),
    );
    fragments.set(id, row);
    metaRows.push(row);
  }
  const metaBlock = h('table', { class: 'doc-meta' }, h('caption', { class: 'sr-only' }, 'Реквізити документа'), h('tbody', null, metaRows));
  const metaWrap = h('div', { class: 'doc-section doc-section--meta', 'data-section': 'meta' }, metaBlock);
  sections.set('meta', metaWrap);

  const body = doc.sections.map((section) => {
    const block = renderSection(section, fragments);
    sections.set(section.id, block);
    return block;
  });

  const el = h(
    'article',
    { class: `paper paper--${doc.kind}`, 'aria-label': `${KIND_LABELS[doc.kind]}: ${doc.title}` },
    h(
      'header',
      { class: 'doc-head' },
      h('div', { class: 'doc-head__top' }, h('div', { class: 'doc-head__brand' }, brandMark(), h('span', null, config.company)), h('span', { class: 'doc-head__class' }, 'Для внутрішнього використання')),
      h('p', { class: 'doc-head__kind' }, KIND_LABELS[doc.kind]),
      h('h2', { class: 'doc-head__title', id: `title-${doc.id}`, tabindex: -1 }, doc.title),
      metaWrap,
    ),
    h('div', { class: 'doc-body' }, body),
    h('footer', { class: 'doc-foot' }, h('span', null, `${doc.meta.number}${doc.meta.version ? ' · версія ' + doc.meta.version : ''}`), h('span', null, 'Аркуш 1 з 1')),
  );

  return { el, fragments, sections };
}

function renderSection(section: DocSection, fragments: Map<string, HTMLElement>): HTMLElement {
  const layout = section.layout ?? (section.columns ? 'table' : 'prose');
  const heading = section.heading ? h('h3', { class: 'doc-section__title' }, section.heading) : null;
  let content: HTMLElement;

  if (layout === 'table') {
    const rows = section.fragments.map((fr) => {
      const row = h('tr', fragmentAttrs(fr.id, 'frag--row'), (fr.cells ?? []).map((c, i) => h('td', { class: cellClass(section.columns?.[i]) }, c)));
      fragments.set(fr.id, row);
      return row;
    });
    content = h(
      'div',
      { class: 'doc-table-wrap' },
      h(
        'table',
        { class: 'doc-table' },
        h('thead', null, h('tr', null, (section.columns ?? []).map((c) => h('th', { scope: 'col', class: cellClass(c) }, c)))),
        h('tbody', null, rows),
      ),
    );
  } else if (layout === 'list') {
    content = h(
      'ol',
      { class: 'doc-list' },
      section.fragments.map((fr) => h('li', null, inlineFragment(fr, fragments))),
    );
  } else {
    const parts: (HTMLElement | string)[] = [];
    section.fragments.forEach((fr, i) => {
      if (i > 0) parts.push(' ');
      parts.push(inlineFragment(fr, fragments));
    });
    content = h('p', { class: 'doc-prose' }, parts);
  }

  return h('section', { class: 'doc-section', 'data-section': section.id }, heading, content);
}

function inlineFragment(fr: Fragment, fragments: Map<string, HTMLElement>): HTMLElement {
  const span = h('span', fragmentAttrs(fr.id), fr.text ?? '');
  fragments.set(fr.id, span);
  return span;
}

const NARROW = new Set(['ID', '№', 'Імов.', 'Вплив', 'Рівень', 'Дата', 'Статус']);
function cellClass(column?: string): string | null {
  if (!column) return null;
  if (column === 'Імов.' || column === 'Вплив' || column === 'Рівень') return 'num';
  return NARROW.has(column) ? 'nowrap' : null;
}
