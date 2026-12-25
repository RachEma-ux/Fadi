/**
 * Métrés du contenu des blocs (X-073) : ce que les occurrences de blocs placent est compté comme de vrais objets, avec la
 * lecture de contenu qui sert à la 3D (`contenuPlace`, `architectureBloc`). Pur ; interne aux métrés et aux tableaux.
 */
import { architectureBloc, contenuPlace, contoursArchitecture, type ElementPlace } from "./blocs-places.js";
import { PROFONDEUR_BLOCS } from "./commandes/bloc.js";
import type { Vec } from "./geometrie.js";
import type { ModeleAtelier, OccurrenceQuelconque } from "./modele.js";
import { pt } from "./unites.js";

/** Raison pour laquelle une occurrence de bloc ne se compte pas, ou pas en entier : dite, jamais tue (X-073). */
export interface BlocNonEvalue {
  occurrenceId: string;
  niveauId: string | null;
  nom: string;
  motif: string;
}

/** Nombre de blocs non comptés en entier : un bloc qui a plusieurs raisons compte pour un. */
export const blocsDistincts = (blocs: readonly BlocNonEvalue[]): number => new Set(blocs.map((b) => b.occurrenceId)).size;

/** Modèle à métrer : les objets du modèle et, comme de vrais objets, ceux que ses blocs placent. */
export interface ModeleAMetrer {
  modele: ModeleAtelier;
  /** Identifiant d'un objet placé par un bloc → nom de ce bloc. */
  blocs: ReadonlyMap<string, string>;
  nonEvalues: BlocNonEvalue[];
}

/** Contenu d'un bloc que les métrés ne comptent pas par nature (dessin), et murs, comptés à part. */
const SANS_METRE: ReadonlySet<string> = new Set(["esquisse", "texte", "mur"]);

/** Ce qu'une occurrence ne laisse pas compter : définition absente, imbrication refusée, ouverture sans mur, contour incomplet. */
function lacunesBloc(etat: ModeleAtelier, definitionId: string | null): string[] {
  const motifs = new Set<string>();
  const descendre = (defId: string | null, chemin: string[]) => {
    const def = defId ? etat.definitions[defId] : undefined;
    if (!defId || !def) return void motifs.add(chemin.length ? "un bloc imbriqué n'a pas de définition" : "définition absente");
    if (chemin.includes(defId)) return void motifs.add("bloc placé dans lui-même");
    if (chemin.length >= PROFONDEUR_BLOCS) return void motifs.add(`plus de ${PROFONDEUR_BLOCS} blocs imbriqués`);
    const contenu = (def.params["contenu"] as { classe: string; params: Record<string, unknown>; definitionId?: string | null; cle?: string }[] | undefined) ?? [];
    const cles = contenu.filter((e) => e.classe === "mur" && e.cle).map((e) => e.cle);
    const murs = new Set(cles);
    if (murs.size < cles.length) motifs.add("deux murs ont le même identifiant");
    for (const e of contenu) {
      if (e.classe === "bloc-occurrence") descendre(e.definitionId ?? null, [...chemin, defId]);
      else if (e.classe === "porte" || e.classe === "fenetre" || e.classe === "ouverture") {
        if (!murs.has(String(e.params["murHoteId"]))) motifs.add("une ouverture n'a pas son mur");
      } else if (e.classe === "dalle" || e.classe === "poteau") {
        if (!contoursArchitecture(e.classe, e.params)) motifs.add(`${e.classe} sans contour`);
      } else if (e.classe === "solide") {
        if (((e.params["contour"] as Vec[] | undefined)?.length ?? 0) < 3) motifs.add("solide sans contour");
      } else if (!SANS_METRE.has(e.classe)) motifs.add(`élément « ${e.classe} » non compté`);
    }
  };
  descendre(definitionId, []);
  return [...motifs];
}

/**
 * Objets que les occurrences de blocs placent, un par occurrence, aux dimensions que la 3D dessine (X-073) : axes et
 * contours à l'échelle ; épaisseur et hauteur d'un mur, dimensions d'une baie gardées (D-150) ; section et hauteur d'un
 * poteau, épaisseur d'une dalle à l'échelle (D-108). Le modèle n'est pas modifié ; sans bloc à compter, il est rendu tel quel.
 */
export function modeleAMetrer(etat: ModeleAtelier): ModeleAMetrer {
  const objets: Record<string, OccurrenceQuelconque> = {};
  const blocs = new Map<string, string>();
  const nonEvalues: BlocNonEvalue[] = [];
  for (const o of Object.values(etat.objets)) {
    if (o.classe !== "bloc-occurrence") continue;
    const nom = (o.definitionId ? etat.definitions[o.definitionId]?.nom : undefined) ?? o.definitionId ?? o.id;
    const poser = (x: OccurrenceQuelconque) => {
      objets[x.id] = { ...x, phase: o.phase } as OccurrenceQuelconque;
      blocs.set(x.id, nom);
    };
    const motifs = lacunesBloc(etat, o.definitionId);
    for (const x of architectureBloc(etat, o).objets) poser(x);
    let rang = 0;
    for (const e of contenuPlace(etat, o.definitionId, o.params)) {
      if (e.classe !== "dalle" && e.classe !== "poteau" && e.classe !== "solide") continue;
      const params = paramsPlaces(e);
      if (params) poser({ id: `${o.id}:${e.instance}:${e.classe}${rang++}`, classe: e.classe, niveauId: o.niveauId, definitionId: null, calqueId: o.calqueId, groupeId: null, phase: null, params, proprietes: {} } as unknown as OccurrenceQuelconque);
    }
    if (!(o.niveauId && etat.niveaux[o.niveauId]) && [...blocs.keys()].some((id) => id.startsWith(`${o.id}:`))) motifs.push("bloc sans niveau");
    for (const motif of motifs) nonEvalues.push({ occurrenceId: o.id, niveauId: o.niveauId, nom, motif });
  }
  nonEvalues.sort((a, b) => (a.occurrenceId < b.occurrenceId ? -1 : a.occurrenceId > b.occurrenceId ? 1 : 0));
  return { modele: blocs.size ? { ...etat, objets: { ...etat.objets, ...objets } } : etat, blocs, nonEvalues };
}

/** Paramètres d'une dalle, d'un poteau ou d'un solide de bloc, placés et mis à l'échelle ; null sans contour. */
function paramsPlaces(e: ElementPlace): Record<string, unknown> | null {
  const P = (v: Vec) => { const q = e.tr(v); return pt(Math.round(q.x * 1e9) / 1e9, Math.round(q.y * 1e9) / 1e9); };
  const p = { ...e.params };
  for (const cle of ["largeur", "profondeur", "hauteur", "epaisseur", "epaisseurProfil", "decalageBase"]) {
    const v = p[cle] as { value: number } | null | undefined;
    if (v) p[cle] = { ...v, value: v.value * e.k };
  }
  if (e.classe === "poteau") {
    if (!contoursArchitecture("poteau", e.params)) return null;
    const a = (((e.params["angle"] as { value: number } | undefined)?.value ?? 0) * Math.PI) / 180;
    const [o, u, ux, uy] = [e.tr({ x: 0, y: 0 }), e.tr({ x: Math.cos(a), y: Math.sin(a) }), e.tr({ x: 1, y: 0 }), e.tr({ x: 0, y: 1 })];
    const retourne = (ux.x - o.x) * (uy.y - o.y) - (ux.y - o.y) * (uy.x - o.x) < 0;
    p["point"] = P(e.params["point"] as Vec);
    p["angle"] = { value: (Math.atan2(u.y - o.y, u.x - o.x) * 180) / Math.PI, unit: "deg" };
    if (retourne !== (e.params["miroir"] === true)) p["miroir"] = true;
    else delete p["miroir"];
    return p;
  }
  const contour = e.params["contour"] as Vec[] | undefined;
  if (!contour || contour.length < 3) return null;
  p["contour"] = contour.map(P);
  if (e.classe === "dalle") p["trous"] = ((e.params["trous"] as Vec[][] | undefined) ?? []).map((t) => t.map(P));
  delete p["fonctionsTrous"]; // déclarée sur le contour d'origine : non évaluée une fois placée
  return p;
}
