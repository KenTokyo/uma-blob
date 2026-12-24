export function hasUpdate(current: string, remote: unknown): boolean {
  return typeof remote === 'string' && remote.trim().length > 0 && remote !== current;
}

export function reloadUrl(href: string, nonce: string): string {
  const url = new URL(href);
  url.searchParams.set('_uma', nonce);
  return url.href;
}

// Both buttons share one navigation lock, even if tapped in quick succession.
let loading = false;
export function reloadFresh(button: HTMLButtonElement) {
  if (loading) return;
  loading = true;
  button.disabled = true;
  button.textContent = 'Lade neue Fassung …';
  const nonce = Date.now().toString(36) + Math.random().toString(36).slice(2);
  window.location.replace(reloadUrl(window.location.href, nonce));
}

async function readVersion(): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('./version.json', { cache: 'no-store', signal: controller.signal });
    if (response.ok) return (await response.json())?.id;
  } catch {
    // Offline, timeout or an incomplete deployment: try again later.
  } finally {
    window.clearTimeout(timer);
  }
}

export function startUpdates(host: HTMLElement, current: string, resize: () => void) {
  let checking = false;
  let shown = false;

  async function check() {
    if (checking || loading || document.hidden) return;
    checking = true;
    const remote = await readVersion();
    checking = false;
    if (!hasUpdate(current, remote) || loading || shown) return;
    shown = true;
    const notice = document.createElement('button');
    notice.type = 'button';
    notice.className = 'update-notice';
    notice.textContent = 'Neue Fassung – jetzt laden';
    notice.addEventListener('click', () => reloadFresh(notice));
    document.body.appendChild(notice);
    host.classList.add('update-ready');
    resize();
  }

  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  window.setInterval(check, 25_000);
  void check();
}
