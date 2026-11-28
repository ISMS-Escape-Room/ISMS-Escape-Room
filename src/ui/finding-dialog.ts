import { sectionTitle, TYPE_LABELS } from '../content';
import { findingState, isCheckedClean, submitAnswer, useSectionHint } from '../engine/game';
import { findingPoints } from '../engine/scoring';
import type { Content, NcType } from '../types';
import type { App } from './app';
import { ClausePicker } from './clause-picker';
import { balls, h } from './dom';
import { replayClass } from './fx';

const TYPE_HELP: Record<NcType, string> = {
  major: 'Вимоги немає зовсім або її порушують усюди',
  minor: 'Вимога є, але в одному місці недопрацювали',
  ofi: 'Порушення поки немає, але є ризик або що поліпшити',
};

let dialogSeq = 0;

interface DialogShell {
  dlg: HTMLDialogElement;
  head: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
  titleId: string;
}

function createShell(title: string, onClose: () => void): DialogShell {
  const titleId = `dlg-title-${++dialogSeq}`;
  const head = h('div', { class: 'dlg__head' }, h('h2', { id: titleId, class: 'dlg__title' }, title));
  const body = h('div', { class: 'dlg__body' });
  const foot = h('div', { class: 'dlg__foot' });
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': titleId }, head, body, foot);
  dlg.addEventListener('close', () => {
    dlg.remove();
    onClose();
  });
  // Клік поза вікном не закриває його: щоб випадково не втратити введене
  document.body.appendChild(dlg);
  return { dlg, head, body, foot, titleId };
}

type StampKind = 'ok' | 'rev' | 'clean';
const STAMP_TEXT: Record<StampKind, string> = { ok: 'Зафіксовано', rev: 'Розкрито', clean: 'Без зауважень' };

function quoteBlock(content: Content, fragmentId: string, stamp?: StampKind, animate = false): HTMLElement {
  const loc = content.fragmentById.get(fragmentId)!;
  return h(
    'figure',
    { class: `quote${stamp && animate ? ' is-stamped' : ''}` },
    h('blockquote', null, loc.quote),
    h('figcaption', null, loc.source),
    stamp ? h('span', { class: `stamp stamp--${stamp}${animate ? ' stamp--animate' : ''}`, 'aria-hidden': 'true' }, STAMP_TEXT[stamp]) : null,
  );
}

/** Картка «Коментар аудитора» з чотирма частинами (FR-05). */
export function commentCard(content: Content, findingId: string): HTMLElement {
  const f = content.findingById.get(findingId)!;
  const main = content.clauseById.get(f.acceptedClauses[0]);
  const others = f.acceptedClauses.slice(1);
  return h(
    'dl',
    { class: 'comment' },
    h('dt', null, h('span', { class: 'comment__n' }, '1'), 'Що не так'),
    h('dd', null, f.explanation.issue),
    h('dt', null, h('span', { class: 'comment__n' }, '2'), 'Яку вимогу порушено'),
    h(
      'dd',
      null,
      main ? h('p', { class: 'comment__clause' }, h('strong', { class: 'mono' }, main.id), ' ', main.title) : null,
      h('p', null, f.explanation.requirement),
      others.length ? h('p', { class: 'muted small' }, `Також зараховувалися пункти: ${others.join(', ')}`) : null,
    ),
    h('dt', null, h('span', { class: 'comment__n' }, '3'), 'Чому такий тип'),
    h('dd', null, h('p', { class: 'comment__clause' }, h('span', { class: `type-pill type-pill--${f.type}` }, TYPE_LABELS[f.type])), h('p', null, f.explanation.typeReason)),
    h('dt', null, h('span', { class: 'comment__n' }, '4'), 'Коригувальна дія'),
    h('dd', null, f.explanation.correctiveAction),
  );
}

function resultBanner(content: Content, app: App, findingId: string, fresh: boolean): HTMLElement {
  const f = content.findingById.get(findingId)!;
  const fs = findingState(app.state!, findingId);
  const pts = findingPoints(fs, content.config.scoring);
  const found = fs.status === 'found';
  const title = found
    ? fresh
      ? `Знахідку зафіксовано: +${balls(pts)}`
      : `Знахідку зафіксовано (${balls(pts)})`
    : `Знахідку розкрито після ${content.config.scoring.maxAttempts} хибних спроб: 0 балів`;
  return h(
    'div',
    { class: `banner ${found ? 'banner--ok' : 'banner--revealed'}`, role: fresh ? 'status' : null },
    h('span', { class: 'banner__icon', 'aria-hidden': 'true' }, found ? '✓' : '!'),
    h('div', { class: 'banner__text' }, h('strong', null, title)),
    h(
      'div',
      { class: 'banner__code', 'aria-label': `Символ коду ${f.code.symbol}, позиція ${f.code.position}` },
      h('span', { class: 'banner__code-label' }, `Символ коду · поз. ${f.code.position}`),
      h('span', { class: 'banner__code-symbol mono' }, f.code.symbol),
    ),
  );
}

/** Показує коментар аудитора для вже закритої знахідки. */
export function openCommentDialog(app: App, findingId: string, returnFocus?: HTMLElement | null): void {
  const content = app.content;
  const loc = content.findingLocation.get(findingId)!;
  const shell = createShell('Коментар аудитора', () => returnFocus?.focus());
  const closedAs: StampKind = findingState(app.state!, findingId).status === 'found' ? 'ok' : 'rev';
  shell.body.append(resultBanner(content, app, findingId, false), quoteBlock(content, loc.fragmentId, closedAs), commentCard(content, findingId));
  const rationale = findingState(app.state!, findingId).rationale;
  if (rationale) shell.body.append(h('div', { class: 'own-note' }, h('p', { class: 'own-note__label' }, 'Ваше обґрунтування'), h('p', null, rationale)));
  shell.foot.append(h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'btn btn--primary', onclick: () => shell.dlg.close(), autofocus: true }, 'Закрити'));
  shell.dlg.showModal();
}

/**
 * Модальне вікно класифікації (FR-04). Для вже закритої знахідки
 * одразу показує коментар аудитора.
 */
export function openFragmentDialog(app: App, fragmentId: string, onChange: () => void, returnFocus?: HTMLElement | null): void {
  const content = app.content;
  const cfg = content.config;
  const frag = content.fragmentById.get(fragmentId);
  if (!frag || !app.state) return;

  if (frag.findingId && findingState(app.state, frag.findingId).status !== 'open') {
    openCommentDialog(app, frag.findingId, returnFocus);
    return;
  }

  const shell = createShell('Фіксація знахідки', () => returnFocus?.focus());
  const { dlg, head, body, foot } = shell;

  const closeBtn = () => h('button', { type: 'button', class: 'btn btn--primary', onclick: () => dlg.close() }, 'Закрити');

  if (!frag.findingId && isCheckedClean(app.state, fragmentId)) {
    body.append(
      quoteBlock(content, fragmentId, 'clean'),
      h('div', { class: 'banner banner--neutral' }, h('span', { class: 'banner__icon', 'aria-hidden': 'true' }, '–'), h('div', { class: 'banner__text' }, h('strong', null, 'Ви вже перевіряли цей фрагмент: невідповідності тут немає.'))),
    );
    const btn = closeBtn();
    foot.append(h('span', { class: 'spacer' }), btn);
    dlg.showModal();
    btn.focus();
    return;
  }

  // Спроби як «життя»: щит на кожну, хибна відповідь розбиває один
  const pips = Array.from({ length: cfg.scoring.maxAttempts }, () => h('i', { class: 'pip' }));
  const attemptsText = h('span', { class: 'sr-only' });
  const attemptsInfo = h('span', { class: 'dlg__meta lives' }, h('span', { class: 'lives__label', 'aria-hidden': 'true' }, 'Спроби'), h('span', { class: 'lives__pips', 'aria-hidden': 'true' }, pips), attemptsText);
  head.append(attemptsInfo);
  let shownUsed = -1;
  const updateAttempts = () => {
    const used = frag.findingId ? findingState(app.state!, frag.findingId).attempts.length : 0;
    pips.forEach((p, i) => {
      p.classList.toggle('is-spent', i < used);
      if (shownUsed >= 0 && i === used - 1 && used > shownUsed) replayClass(p, 'is-breaking', 700);
    });
    shownUsed = used;
    attemptsText.textContent = `Спроба ${used + 1} з ${cfg.scoring.maxAttempts}`;
  };
  updateAttempts();

  // --- поле «Пункт стандарту»
  const clauseLabelId = `${shell.titleId}-clause`;
  const room = content.rooms.find((r) => r.id === frag.roomId);
  const picker = new ClausePicker(content.clauses, cfg.sections, `${shell.titleId}-pk`, clauseLabelId, room?.sections ?? null);

  // --- поле «Тип»
  let chosenType: NcType | null = null;
  const typeName = `${shell.titleId}-type`;
  const typeOptions = (['major', 'minor', 'ofi'] as NcType[]).map((t) =>
    h(
      'label',
      { class: 'choice' },
      h('input', {
        type: 'radio',
        name: typeName,
        value: t,
        onchange: () => {
          chosenType = t;
        },
      }),
      h('span', { class: 'choice__body' }, h('span', { class: 'choice__title' }, TYPE_LABELS[t]), h('span', { class: 'choice__help' }, TYPE_HELP[t])),
    ),
  );

  // --- обґрунтування
  const max = cfg.rationaleMaxLength;
  const counter = h('span', { class: 'field__counter', 'aria-live': 'off' }, `0 / ${max}`);
  const rationale = h('textarea', {
    id: `${shell.titleId}-why`,
    class: 'input textarea',
    rows: 3,
    maxlength: max,
    placeholder: 'Чому це невідповідність? Потрапить до звіту, на бали не впливає.',
  });
  if (frag.findingId) rationale.value = findingState(app.state, frag.findingId).rationale;
  counter.textContent = `${rationale.value.length} / ${max}`;
  rationale.addEventListener('input', () => {
    counter.textContent = `${rationale.value.length} / ${max}`;
  });

  const feedback = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' });
  const hintBox = h('div', { class: 'hintbox', hidden: true });

  const form = h(
    'form',
    { class: 'classify', novalidate: true },
    quoteBlock(content, fragmentId),
    h('div', { class: 'field' }, h('span', { id: clauseLabelId, class: 'field__label' }, 'Пункт стандарту'), picker.el),
    h('fieldset', { class: 'field field--choices' }, h('legend', { class: 'field__label' }, 'Тип невідповідності'), h('div', { class: 'choices' }, typeOptions)),
    h('div', { class: 'field' }, h('div', { class: 'field__row' }, h('label', { class: 'field__label', for: rationale.id }, 'Обґрунтування ', h('span', { class: 'muted' }, '(необов’язково)')), counter), rationale),
    hintBox,
    feedback,
  );
  body.append(form);

  const setFeedback = (kind: 'error' | 'warn' | 'info', text: string) => {
    feedback.className = `feedback feedback--${kind}`;
    feedback.textContent = text;
  };

  // --- підказка «Який розділ стандарту»
  const price = cfg.scoring.sectionHintPenalty;
  const hintBtn = h('button', { type: 'button', class: 'btn btn--ghost' }, `Підказка · −${price}`);

  const showSectionScope = (sectionId: string) => {
    const label = sectionTitle(content, sectionId);
    picker.setScope(sectionId, label);
    hintBox.hidden = false;
    hintBox.replaceChildren(h('p', null, h('strong', null, 'Підказка: '), `шукайте в розділі «${label}». Список пунктів звужено.`));
    hintBtn.disabled = true;
  };

  if (frag.findingId && findingState(app.state, frag.findingId).sectionHint) {
    showSectionScope(content.findingById.get(frag.findingId)!.hints.section);
  }

  hintBtn.addEventListener('click', () => {
    hintBox.hidden = false;
    const yes = h('button', { type: 'button', class: 'btn btn--small btn--primary' }, `Так, використати (−${price})`);
    const no = h('button', { type: 'button', class: 'btn btn--small' }, 'Ні');
    hintBox.replaceChildren(
      h('p', null, h('strong', null, 'Підказка «Який розділ стандарту»'), ` коштує ${balls(price)}. Вона назве розділ стандарту й звузить список пунктів.`),
      h('div', { class: 'hintbox__actions' }, yes, no),
    );
    yes.focus();
    no.addEventListener('click', () => {
      hintBox.hidden = true;
      hintBtn.focus();
    });
    yes.addEventListener('click', () => {
      const { state, result } = useSectionHint(app.state!, content, fragmentId);
      app.commit(state);
      onChange();
      if (result.kind === 'section') {
        showSectionScope(result.sectionId);
        picker.focus();
      } else if (result.kind === 'clean') {
        showCleanResult(`Тут невідповідності немає. Підказка коштувала ${balls(cfg.scoring.cleanFragmentHintPenalty)}.`);
      }
    });
  });

  const submitBtn = h('button', { type: 'button', class: 'btn btn--primary', onclick: () => submit() }, 'Зафіксувати знахідку');
  const cancelBtn = h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Скасувати');
  foot.append(hintBtn, h('span', { class: 'spacer' }), cancelBtn, submitBtn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });

  function showCleanResult(text: string) {
    replayClass(dlg, 'is-shaking', 500);
    body.replaceChildren(
      quoteBlock(content, fragmentId, 'clean', true),
      h('div', { class: 'banner banner--error', role: 'status' }, h('span', { class: 'banner__icon', 'aria-hidden': 'true' }, '×'), h('div', { class: 'banner__text' }, h('strong', null, text))),
    );
    head.querySelector('.dlg__meta')?.remove();
    const btn = closeBtn();
    foot.replaceChildren(h('span', { class: 'spacer' }), btn);
    btn.focus();
  }

  function showFinding(findingId: string) {
    head.querySelector('.dlg__title')!.textContent = 'Коментар аудитора';
    head.querySelector('.dlg__meta')?.remove();
    const found = findingState(app.state!, findingId).status === 'found';
    if (!found) replayClass(dlg, 'is-shaking', 500);
    body.replaceChildren(resultBanner(content, app, findingId, true), quoteBlock(content, fragmentId, found ? 'ok' : 'rev', true), commentCard(content, findingId));
    const btn = closeBtn();
    foot.replaceChildren(h('span', { class: 'spacer' }), btn);
    body.scrollTop = 0;
    btn.focus();
  }

  function submit() {
    if (!picker.value || !chosenType) {
      const missing = !picker.value && !chosenType ? 'пункт стандарту і тип невідповідності' : !picker.value ? 'пункт стандарту' : 'тип невідповідності';
      setFeedback('warn', `Оберіть ${missing}.`);
      return;
    }
    const { state, result } = submitAnswer(app.state!, content, fragmentId, picker.value, chosenType, rationale.value);
    app.commit(state);
    onChange();
    switch (result.kind) {
      case 'false-finding':
        showCleanResult(`Тут невідповідності немає. Хибна знахідка: −${balls(result.penalty)}.`);
        break;
      case 'already-checked':
        showCleanResult('Ви вже перевіряли цей фрагмент: невідповідності тут немає.');
        break;
      case 'correct':
      case 'revealed':
      case 'closed':
        showFinding(result.findingId);
        break;
      case 'wrong': {
        const what = result.clauseOk
          ? 'Пункт правильний, тип — ні.'
          : result.typeOk
            ? 'Тип правильний, пункт — ні.'
            : 'Ні пункт, ні тип не підходять.';
        const left = result.attemptsLeft === 1 ? 'Залишилась остання спроба.' : `Залишилось спроб: ${result.attemptsLeft}.`;
        setFeedback('error', `${what} −${cfg.scoring.wrongAttemptPenalty} від балів за цю знахідку. ${left}`);
        replayClass(feedback, 'is-flash', 600);
        replayClass(dlg, 'is-shaking', 500);
        updateAttempts();
        break;
      }
    }
  }

  dlg.showModal();
  picker.focus();
}
