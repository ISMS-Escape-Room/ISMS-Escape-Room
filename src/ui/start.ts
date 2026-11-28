import { roomProgress } from '../engine/game';
import type { App } from './app';
import { brandLockup } from './brand';
import { confirmDialog } from './confirm';
import { balls, formatDateTime, h, svg } from './dom';

// Сузір'я Стожари на банері: зірки мерехтять з різною затримкою
const STAR = 'M0,-1 L0.24,-0.24 L1,0 L0.24,0.24 L0,1 L-0.24,0.24 L-1,0 L-0.24,-0.24 Z';
const CONSTELLATION_STARS: [number, number, number, number][] = [
  [34, 58, 9, 0], [86, 30, 7, 0.6], [128, 64, 11, 1.2], [70, 92, 6, 0.3], [170, 100, 8, 0.9], [118, 128, 9, 1.6], [196, 44, 5, 2.1],
];
const CONSTELLATION = `<svg class="constellation" viewBox="0 0 230 160" aria-hidden="true" focusable="false">
  <g class="constellation__lines">
    <polyline points="34,58 86,30 128,64 70,92 34,58"/><polyline points="128,64 170,100 118,128 70,92"/><line x1="86" y1="30" x2="196" y2="44"/>
  </g>
  ${CONSTELLATION_STARS.map(([x, y, r, d]) => `<path class="twinkle" style="animation-delay:${d}s" transform="translate(${x} ${y}) scale(${r})" d="${STAR}"/>`).join('')}
</svg>`;

export function renderStart(app: App): HTMLElement {
  const { config, rooms } = app.content;
  const s = config.scoring;
  const saved = app.state;
  const totalFindings = rooms.reduce((n, r) => n + r.findings.length, 0);

  const nameInput = h('input', {
    id: 'player-name',
    class: 'input',
    type: 'text',
    autocomplete: 'name',
    maxlength: 80,
    required: true,
    'aria-describedby': 'player-name-help player-name-error',
    value: saved?.playerName ?? '',
    'data-autofocus': saved ? null : true,
  });
  const nameError = h('p', { id: 'player-name-error', class: 'field__error', 'aria-live': 'polite' });

  const onStart = async (e: Event) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (name.length < 2) {
      nameError.textContent = 'Вкажіть ім’я та прізвище — вони потрібні для підсумкового звіту.';
      nameInput.setAttribute('aria-invalid', 'true');
      nameInput.focus();
      return;
    }
    if (saved) {
      const ok = await confirmDialog({
        title: 'Почати нову перевірку?',
        text: 'Збережений прогрес буде видалено. Щоб повернутися до нього, натисніть «Продовжити».',
        confirm: 'Почати заново',
        danger: true,
      });
      if (!ok) return;
    }
    app.begin(name);
  };

  const best = app.best.load();
  const bestBlock = best
    ? h(
        'div',
        { class: 'best' },
        h('span', { class: 'best__label' }, 'Ваш рекорд'),
        h('span', { class: 'best__score mono' }, balls(best.score)),
        h('span', { class: 'best__meta' }, `${best.rank} · рівень ${best.level}\u00a0% · ${formatDateTime(best.finishedAt)}`),
      )
    : null;

  let resumeBlock: HTMLElement | null = null;
  if (saved) {
    const closed = rooms.reduce((n, r) => n + roomProgress(saved, r).closed, 0);
    const where = saved.finishedAt
      ? 'перевірку завершено, звіт готовий'
      : `кімната ${saved.roomIndex + 1} з ${rooms.length}, закрито ${closed} з ${totalFindings} знахідок`;
    resumeBlock = h(
      'div',
      { class: 'resume' },
      h('p', { class: 'resume__label' }, 'Збережений прогрес'),
      h('p', { class: 'resume__text' }, h('strong', null, saved.playerName), ' — ', where),
      h(
        'button',
        { type: 'button', class: 'btn btn--primary btn--block', onclick: () => app.resume(), 'data-autofocus': true },
        saved.finishedAt ? 'Відкрити звіт' : 'Продовжити',
      ),
    );
  }

  const form = h(
    'form',
    { class: 'panel start-form', novalidate: true, onsubmit: onStart },
    h('h2', { class: 'panel__title' }, 'Реєстрація аудитора'),
    bestBlock,
    resumeBlock,
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'player-name', class: 'field__label' }, 'Ім’я та прізвище'),
      nameInput,
      h('p', { id: 'player-name-help', class: 'field__help' }, 'Потрібне лише для звіту. Зберігається тільки у вашому браузері.'),
      nameError,
    ),
    h('button', { type: 'submit', class: saved ? 'btn btn--block' : 'btn btn--primary btn--block' }, saved ? 'Почати нову перевірку' : 'Почати'),
    app.store.persistent
      ? null
      : h('p', { class: 'notice notice--warn' }, 'Браузер не дозволяє зберігати дані сайту. Гра працюватиме, але прогрес зникне після перезавантаження сторінки.'),
  );

  const memo = h(
    'article',
    { class: 'memo' },
    h(
      'header',
      { class: 'memo__head' },
      h('p', { class: 'memo__kind' }, 'Службова записка'),
      h(
        'dl',
        { class: 'memo__meta' },
        h('dt', null, 'Кому'),
        h('dd', null, 'Внутрішньому аудитору ISMS'),
        h('dt', null, 'Від'),
        h('dd', null, 'Служба внутрішнього аудиту'),
        h('dt', null, 'Тема'),
        h('dd', null, 'Перевірка документації ISMS перед сертифікаційним аудитом'),
      ),
    ),
    h(
      'div',
      { class: 'memo__body' },
      h(
        'p',
        null,
        `За місяць до ${config.company} прийде орган із сертифікації за ISO/IEC 27001:2022. Вам доручено перевірити документи ISMS і знайти невідповідності раніше, ніж їх знайдуть зовнішні аудитори.`,
      ),
      h(
        'p',
        null,
        `Документи розкладено по ${rooms.length} кімнатах — за групами розділів стандарту. У кожному документі можна виділити будь-який фрагмент і зафіксувати знахідку: вказати пункт стандарту та тип невідповідності.`,
      ),
      h(
        'p',
        null,
        'Кожна знахідка дає символ коду. Коли всі знахідки кімнати закрито, введіть зібраний код у двері, щоб перейти далі. Після останньої кімнати ви отримаєте звіт про свої навички аудитора.',
      ),
    ),
    h(
      'table',
      { class: 'table table--compact memo__rooms' },
      h('caption', { class: 'sr-only' }, 'Кімнати'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, '№'), h('th', { scope: 'col' }, 'Кімната'), h('th', { scope: 'col' }, 'Розділи стандарту'), h('th', { scope: 'col', class: 'num' }, 'Документів'))),
      h(
        'tbody',
        null,
        rooms.map((r, i) =>
          h('tr', null, h('td', { class: 'mono' }, String(i + 1)), h('td', null, r.title), h('td', null, r.clauses), h('td', { class: 'num' }, String(r.documents.length))),
        ),
      ),
    ),
  );

  const rules = h(
    'section',
    { class: 'panel', 'aria-labelledby': 'rules-title' },
    h('h2', { id: 'rules-title', class: 'panel__title' }, 'Як нараховуються бали'),
    h(
      'table',
      { class: 'table table--compact' },
      h(
        'tbody',
        null,
        rulesRow('Правильна знахідка', `+${s.base}`),
        rulesRow('Кожна хибна спроба на цьому фрагменті', `−${s.wrongAttemptPenalty} від ${s.base}`),
        rulesRow('Підказка «Який розділ стандарту»', `−${s.sectionHintPenalty} від ${s.base}`),
        rulesRow('Підказка «Де шукати»', `−${s.whereHintCost}`),
        rulesRow('Хибна знахідка (фрагмент без невідповідності)', `−${s.falseFindingPenalty}`),
        rulesRow(`Розкриття після ${s.maxAttempts} хибних спроб`, '0 за знахідку'),
      ),
    ),
    h('p', { class: 'muted small' }, 'Бали за знахідку й загальний рахунок не бувають від’ємними. Підсумкова оцінка навичок рахується окремо — за повнотою, точністю класифікації, точністю суджень і самостійністю.'),
    h(
      'p',
      { class: 'small start-game' },
      h('strong', null, 'Звання, зірки й досягнення. '),
      `За бали ви ростете від стажера до провідного аудитора, за кожну кімнату отримуєте до трьох зірок, а за серії точних відповідей і чисту роботу — досягнення.`,
    ),
  );

  const types = h(
    'section',
    { class: 'panel', 'aria-labelledby': 'types-title' },
    h('h2', { id: 'types-title', class: 'panel__title' }, 'Типи невідповідностей'),
    h(
      'dl',
      { class: 'typelist' },
      h('dt', null, 'Значна'),
      h('dd', null, 'Вимога не виконується взагалі або системно; є сумнів, що ISMS досягає своїх цілей.'),
      h('dt', null, 'Незначна'),
      h('dd', null, 'Одиничний частковий пропуск у виконанні вимоги, який не руйнує процес.'),
      h('dt', null, 'Спостереження'),
      h('dd', null, 'Вимогу виконано, але є ризик майбутньої невідповідності або можливість поліпшення.'),
    ),
  );

  return h(
    'div',
    { class: 'page page--start' },
    h(
      'header',
      { class: 'appbar' },
      h('div', { class: 'appbar__inner' }, brandLockup(config.companyShort, 'Портал внутрішнього аудиту')),
    ),
    h(
      'section',
      { class: 'hero' },
      h(
        'div',
        { class: 'hero__inner' },
        h(
          'div',
          { class: 'hero__text' },
          h('p', { class: 'eyebrow' }, 'Навчальна гра · ISO/IEC 27001:2022'),
          h('h1', { class: 'hero__title', tabindex: -1 }, 'ISMS Escape Room'),
          h('p', { class: 'hero__lead' }, `${rooms.length} кімнат, ${rooms.reduce((n, r) => n + r.documents.length, 0)} документів, ${totalFindings} невідповідностей. Ви — внутрішній аудитор.`),
        ),
        h('div', { class: 'hero__side' }, svg(CONSTELLATION), h('p', { class: 'hero__slogan' }, 'Жовтий зігріє')),
      ),
    ),
    h(
      'main',
      { class: 'start', id: 'main' },
      h('div', { class: 'start__grid' }, h('div', { class: 'start__main' }, memo), h('div', { class: 'start__side' }, form, rules, types)),
    ),
    h(
      'footer',
      { class: 'footer' },
      h(
        'p',
        null,
        `${config.company}, його працівники й документи вигадані; збіги з реальними організаціями та людьми випадкові. Вимоги ISO/IEC 27001:2022 подано власним коротким переказом, а не цитатою стандарту. Ім’я та результати зберігаються лише у вашому браузері.`,
      ),
      h('p', { class: 'muted' }, `Версія контенту ${config.contentVersion}`),
    ),
  );
}

function rulesRow(label: string, value: string): HTMLTableRowElement {
  return h('tr', null, h('td', null, label), h('td', { class: 'num mono' }, value));
}
