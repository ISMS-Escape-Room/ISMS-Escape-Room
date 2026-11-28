import { h } from './dom';

interface ConfirmOptions {
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
  danger?: boolean;
}

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const titleId = 'confirm-title';
    const opener = document.activeElement as HTMLElement | null;
    let result = false;

    const dlg = h(
      'dialog',
      { class: 'dlg dlg--small', 'aria-labelledby': titleId },
      h('div', { class: 'dlg__head' }, h('h2', { id: titleId, class: 'dlg__title' }, opts.title)),
      h('div', { class: 'dlg__body' }, h('p', null, opts.text)),
      h(
        'div',
        { class: 'dlg__foot' },
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, opts.cancel ?? 'Скасувати'),
        h(
          'button',
          {
            type: 'button',
            class: opts.danger ? 'btn btn--danger' : 'btn btn--primary',
            onclick: () => {
              result = true;
              dlg.close();
            },
          },
          opts.confirm,
        ),
      ),
    );

    dlg.addEventListener('close', () => {
      dlg.remove();
      opener?.focus?.();
      resolve(result);
    });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}
