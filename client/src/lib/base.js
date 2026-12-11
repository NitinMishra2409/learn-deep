// Where the server mounted the SPA: "" at the root (the default). The server writes it into
// <meta name="learn-deep-base">; a non-empty value only appears when it is mounted under a prefix.
export function appBase() {
  return document.querySelector('meta[name="learn-deep-base"]')?.content ?? '';
}
