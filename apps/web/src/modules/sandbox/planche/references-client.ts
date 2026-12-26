/**
 * Client de l'archive des fichiers des références verrouillées (cas 4, lot C4, étape 3). Seul appelant de
 * `/sandbox/references` : la maquette reçue (OBJ, STL, IFC) y est rangée telle quelle, puis relue à chaque ouverture ;
 * le dessin n'en garde que la fiche.
 */
import type { FichierReference, FormatReference, LectureStepFabricant } from "@parcours/sandbox-planche-model";

export const ADRESSE_REFERENCES = "/sandbox/references";

/** Erreur d'archivage ou de lecture : `compte` (401), `format` (415), `taille` (413), `absent` (404), `reseau`, `serveur`. */
export class ErreurFichierReference extends Error {
  constructor(readonly code: "compte" | "format" | "taille" | "absent" | "reseau" | "serveur") {
    super(code);
  }
}

const erreurDe = (s: number): ErreurFichierReference => new ErreurFichierReference(s === 401 ? "compte" : s === 415 || s === 409 ? "format" : s === 413 ? "taille" : s === 404 ? "absent" : "serveur");

async function requeteReference(adresse: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(adresse, { ...init, credentials: "include" });
  } catch (e) {
    if (init?.signal?.aborted) throw e;
    throw new ErreurFichierReference("reseau");
  }
}

/** Range le fichier tel quel ; rend sa référence (le même fichier déjà rangé rend la référence existante). */
export async function archiverFichierReference(f: File, format: FormatReference | "pdf" | "ifczip" | "kml" | "kmz" | "prj" | "svg", signal?: AbortSignal): Promise<FichierReference> {
  const r = await requeteReference(ADRESSE_REFERENCES, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Fadi-Nom": encodeURIComponent(f.name), "X-Fadi-Format": format }, body: f, ...(signal ? { signal } : {}) });
  if (!r.ok) throw erreurDe(r.status);
  const o = ((await r.json()) as { fichier: { id: string; taille: number; empreinte: string } }).fichier;
  return { id: o.id, taille: o.taille, empreinte: o.empreinte };
}

/** Relit les octets rangés (lecture par le compte qui les a rangés). */
export async function lireFichierReference(id: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const adresse = `${ADRESSE_REFERENCES}/${encodeURIComponent(id)}`;
  const r = await requeteReference(adresse, signal ? { signal } : undefined);
  if (!r.ok) throw erreurDe(r.status);
  return r.arrayBuffer();
}

const ERREURS_STEP = ["step_fichier", "step_unite", "step_limite", "step_solides", "step_occupe", "step_indisponible"] as const;
type CodeStep = (typeof ERREURS_STEP)[number];

/** Erreur passagère de relecture STEP : la référence reste à relire, jamais marquée « introuvable ». */
export const erreurStepTemporaire = (e: unknown): "step-occupe" | "step-indisponible" | null =>
  !(e instanceof ErreurLectureStep) ? null : e.code === "step_occupe" ? "step-occupe"
    : e.code === "step_indisponible" || e.code === "reseau" ? "step-indisponible" : null;

export class ErreurLectureStep extends Error {
  constructor(readonly code: CodeStep | "compte" | "absent" | "reseau" | "serveur") {
    super(code);
  }
}

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const chemin = (x: unknown): x is readonly string[] => Array.isArray(x) && x.every((nom) => typeof nom === "string");

function maillageStep(x: unknown, cles: Set<string>): boolean {
  if (!objet(x)) return false;
  const { nom, cle, positions, triangles, pose } = x;
  if (typeof nom !== "string" || typeof cle !== "string" || cle.length === 0 || cles.has(cle)) return false;
  cles.add(cle);
  if (!Array.isArray(positions) || positions.length === 0 || positions.length % 3 !== 0 || !positions.every(Number.isFinite)) return false;
  if (!Array.isArray(triangles) || triangles.length === 0 || triangles.length % 3 !== 0) return false;
  const sommets = positions.length / 3;
  return triangles.every((i) => Number.isInteger(i) && i >= 0 && i < sommets)
    && Array.isArray(pose) && pose.length === 16 && pose.every(Number.isFinite);
}

function estLectureStep(x: unknown): x is LectureStepFabricant {
  if (!objet(x)) return false;
  const { lecture, uniteSource, chemins, ignores } = x;
  const cles = new Set<string>();
  return objet(lecture) && lecture.format === "step" && lecture.uniteFichier === 1 && lecture.axeFichier === "z" && Array.isArray(lecture.objets) && lecture.objets.length > 0
    && lecture.objets.every((o) => maillageStep(o, cles))
    && objet(lecture.matieres) && chemin(lecture.omis)
    && objet(uniteSource) && typeof uniteSource.libelle === "string" && typeof uniteSource.metresParUnite === "number" && Number.isFinite(uniteSource.metresParUnite) && uniteSource.metresParUnite > 0
    && Array.isArray(chemins) && chemins.length === lecture.objets.length && chemins.every(chemin)
    && Array.isArray(ignores) && ignores.every((i) => objet(i) && chemin(i.chemin) && typeof i.motif === "string");
}

async function requeteStep(adresse: string, init?: RequestInit): Promise<LectureStepFabricant> {
  let r: Response;
  try {
    r = await requeteReference(adresse, init);
  } catch (e) {
    if (e instanceof ErreurFichierReference) throw new ErreurLectureStep("reseau");
    throw e;
  }
  let corps: unknown = null;
  try {
    corps = await r.json();
  } catch (e) {
    init?.signal?.throwIfAborted();
    // Corps coupé en cours de lecture (revue Codex) : erreur réseau temporaire, pas une scène invalide.
    if (r.ok && !(e instanceof SyntaxError)) throw new ErreurLectureStep("reseau");
  }
  init?.signal?.throwIfAborted();
  if (!r.ok) {
    const code = objet(corps) ? corps.error : null;
    if (typeof code === "string" && (ERREURS_STEP as readonly string[]).includes(code)) throw new ErreurLectureStep(code as CodeStep);
    if (r.status === 401) throw new ErreurLectureStep("compte");
    if (r.status === 404) throw new ErreurLectureStep("absent");
    // Envoi arrêté en route : la connexion est en cause, pas le fichier.
    if (r.status === 408) throw new ErreurLectureStep("reseau");
    if (r.status === 413) throw new ErreurLectureStep("step_limite");
    // Erreurs temporaires sans code connu : jamais confondues avec une absence (revue Codex C).
    if (r.status === 429) throw new ErreurLectureStep("step_occupe");
    if (r.status === 503) throw new ErreurLectureStep("step_indisponible");
    throw new ErreurLectureStep("serveur");
  }
  if (!estLectureStep(corps)) throw new ErreurLectureStep("serveur");
  return corps;
}

/** Prévisualise la scène OCCT dérivée en mètres. Le fichier n'est archivé qu'à la pose. */
export function lireStepFabricant(f: File, signal?: AbortSignal): Promise<LectureStepFabricant> {
  return requeteStep(`${ADRESSE_REFERENCES}/lire-step`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f, ...(signal ? { signal } : {}) });
}

function attendreAvecAnnulation<T>(travail: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return travail;
  return new Promise((resolve, reject) => {
    const annuler = () => reject(signal.reason);
    if (signal.aborted) annuler();
    else signal.addEventListener("abort", annuler, { once: true });
    void travail.then(resolve, reject).then(() => signal.removeEventListener("abort", annuler));
  });
}

const ATTENTES_RELECTURE_STEP = [1_000, 2_000] as const;

async function requeteStepAvecReprises(adresse: string, signal?: AbortSignal): Promise<LectureStepFabricant> {
  const init = signal ? { signal } : undefined;
  for (const attente of ATTENTES_RELECTURE_STEP) {
    signal?.throwIfAborted();
    try {
      return await requeteStep(adresse, init);
    } catch (e) {
      if (!(e instanceof ErreurLectureStep) || e.code !== "step_occupe") throw e;
    }
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    try {
      await attendreAvecAnnulation(new Promise<void>((resolve) => { minuterie = setTimeout(resolve, attente); }), signal);
    } finally {
      clearTimeout(minuterie);
    }
  }
  signal?.throwIfAborted();
  return requeteStep(adresse, init);
}

let fileRelecturesStep = Promise.resolve();

/** Recalcule la scène depuis le STEP privé déjà archivé. */
export function relireStepReference(id: string, signal?: AbortSignal): Promise<LectureStepFabricant> {
  const travail = fileRelecturesStep.then(() => requeteStepAvecReprises(`${ADRESSE_REFERENCES}/${encodeURIComponent(id)}/scene-step`, signal));
  fileRelecturesStep = travail.then(() => undefined, () => undefined);
  return attendreAvecAnnulation(travail, signal);
}
