// Where the server mounted the SPA ("" at the root, "/app" while the legacy pages
// still own / and /problem). The server writes it into <meta name="learn-deep-base">.
export function appBase() {
  return document.querySelector('meta[name="learn-deep-base"]')?.content ?? '';
}
