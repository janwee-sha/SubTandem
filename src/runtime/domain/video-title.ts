const PATH_PREFIX = /^(?:[/\\]|[a-z]:[/\\]|(?:\.{1,2}|~[^/\s]*)\/)/i;
const URL_PREFIX = /^(?:[a-z][a-z\d+.-]*:\/|(?:blob|data|file|https?|magnet):\S)/i;

export function isVideoTitle(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const title = value.trim();
  return (
    title.length > 0 && !title.includes("\0") && !PATH_PREFIX.test(title) && !URL_PREFIX.test(title)
  );
}
