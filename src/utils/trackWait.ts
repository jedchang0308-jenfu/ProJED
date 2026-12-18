let pending = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let indicator: HTMLElement | undefined;

// Track the entire operation, including queueing, retries and response decoding.
export function trackWait<T>(operation: Promise<T>): Promise<T> {
  if (typeof document === 'undefined') return operation;
  if (++pending === 1) {
    timer = setTimeout(() => {
      if (!pending || !document.body) return;
      indicator = document.createElement('span');
      indicator.className = 'projet-request-wait';
      indicator.setAttribute('role', 'status');
      indicator.setAttribute('aria-label', '處理中');
      document.body.appendChild(indicator);
    }, 250);
  }
  const finish = () => {
    if (--pending !== 0) return;
    clearTimeout(timer);
    indicator?.remove();
    indicator = undefined;
  };
  void operation.then(finish, finish);
  return operation;
}
