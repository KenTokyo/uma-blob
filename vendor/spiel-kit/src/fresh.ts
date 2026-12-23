// Is a newer build of this page online? A build names its files after their content, so: ask for the
// page again and see whether it names a file this one did not load. No version file, no server needed.
const HASHED = /-[\w-]{8}\.(js|css)(\?|$)/;
const named = (d: Document) =>
  Array.from(d.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]'), (e) => e.getAttribute('src') ?? e.getAttribute('href') ?? '').filter((u) => HASHED.test(u));

const mine = new Set(named(document));

export async function newerOnline(): Promise<boolean> {
  // a development server reloads by itself
  if (!mine.size) return false;
  try {
    const r = await fetch(location.pathname, { cache: 'no-store', headers: { accept: 'text/html' } });
    if (!r.ok) return false;
    return named(new DOMParser().parseFromString(await r.text(), 'text/html')).some((u) => !mine.has(u));
  } catch {
    return false;
  }
}
