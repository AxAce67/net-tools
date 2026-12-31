export function askConfirm(message: string) {
  const ja = document.documentElement.lang.startsWith('ja');
  return new Promise<boolean>((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'm-auto w-[min(92vw,26rem)] rounded-3xl bg-card p-6 text-foreground shadow-xl backdrop:bg-black/50';
    const body = document.createElement('p');
    body.id = 'monitor-confirm';
    body.textContent = message;
    body.className = 'whitespace-pre-wrap break-words leading-7';
    dialog.setAttribute('aria-labelledby', body.id);
    const actions = document.createElement('div');
    actions.className = 'mt-5 flex justify-end gap-2';
    for (const [value, label] of [
      ['cancel', ja ? 'キャンセル' : 'Cancel'],
      ['ok', ja ? '続ける' : 'Continue'],
    ]) {
      const button = document.createElement('button');
      button.className = value === 'ok' ? 'rounded-full bg-primary px-5 py-3 text-primary-foreground' : 'quiet-action';
      button.textContent = label;
      button.onclick = () => dialog.close(value);
      actions.append(button);
    }
    dialog.append(body, actions);
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok');
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
