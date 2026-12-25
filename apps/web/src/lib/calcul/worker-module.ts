/**
 * Le navigateur sait-il lancer un Worker module (`new Worker(url, { type: "module" })`) ? Essai de construction
 * unique, au premier appel, mémorisé pour la page (Compute Engine, B8.2c-R).
 *
 * - Sans `Worker` : non.
 * - Un navigateur qui ne connaît pas les Workers modules ne lit pas l'option `type` (Chrome / Edge < 80,
 *   Safari < 15) ou refuse la construction (Firefox < 114) : non.
 * - Sinon : oui. Le Worker d'essai lit un script vide (adresse `blob:` locale, aucun réseau) et il est arrêté aussitôt.
 *
 * C'est une détection au départ, pas un repli après panne : un client qui reçoit « non » passe d'emblée par
 * l'exécution directe ; un client qui reçoit « oui » ne rejoue jamais une panne sur le fil principal.
 */

/** Constructeur essayé (injectable pour les essais). */
export type ConstructeurWorker = new (url: string | URL, options?: WorkerOptions) => { terminate(): void };

export function essayerWorkerModule(Constructeur: ConstructeurWorker | undefined = typeof Worker === "undefined" ? undefined : Worker): boolean {
  if (Constructeur === undefined) return false;
  let typeLu = false;
  const options = { get type(): WorkerType { typeLu = true; return "module"; } };
  let url = "data:text/javascript,";
  let blob: string | null = null;
  try {
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined") {
      blob = URL.createObjectURL(new Blob([""], { type: "text/javascript" }));
      url = blob;
    }
    new Constructeur(url, options as WorkerOptions).terminate();
  } catch {
    return false;
  } finally {
    if (blob !== null) URL.revokeObjectURL(blob);
  }
  return typeLu;
}

let memo: boolean | undefined;
/** Résultat de l'essai, mémorisé pour la page. */
export function workerModuleDisponible(): boolean {
  return (memo ??= essayerWorkerModule());
}
