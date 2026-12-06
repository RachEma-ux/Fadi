/**
 * A login may return only to an explicit dossier route, or to a published 3D presentation (`/presentation/<token>`, cas 4
 * lot C2 étape 5), or to an issued Planche sheet (`/feuille-emise/<token>`, `/feuille-en-vigueur/<token>`, C2 D6), never
 * to a supplied origin or arbitrary app route.
 */
export function safeDossierReturnTo(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const presentation = /^\/presentation\/[A-Za-z0-9_-]{32}$/.exec(value);
  if (presentation && presentation[0] === value) return value;
  const feuille = /^\/feuille-(?:emise|en-vigueur)\/[A-Za-z0-9_-]{32}$/.exec(value);
  if (feuille && feuille[0] === value) return value;
  const match = /^\/projets\/([a-zA-Z0-9._-]{1,128})$/.exec(value);
  if (!match || match[0] !== value || match[1] === "." || match[1] === "..") return null;
  return value;
}

export function dossierReconnectHref(projectId: string): string {
  const returnTo = safeDossierReturnTo(`/projets/${encodeURIComponent(projectId)}`);
  return `/connexion?renouveler=1${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`;
}
