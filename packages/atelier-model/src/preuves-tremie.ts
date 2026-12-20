/** Provenance native des seules trémies créées par escalier.tremie. Pas d’inférence par forme. */
import { empreinteDe, serialisationStable } from "./documents/empreinte.js";
import type { ModeleAtelier, Occurrence, OccurrenceQuelconque, PreuveTremieEscalier } from "./modele.js";
import type { Point2 } from "./unites.js";

/** La provenance n'entre ni dans les dessins ni dans les objets copiés. */
export function sansPreuvesTremie(o: OccurrenceQuelconque): OccurrenceQuelconque {
  if (o.classe !== "dalle" || !Object.hasOwn(o.params, "preuvesTremies")) return o;
  const { preuvesTremies: _preuvesTremies, ...params } = o.params;
  return { ...o, params };
}

const cleContour = (contour: readonly Point2[]) => serialisationStable(contour);
const nombreContours = (trous: readonly Point2[][], cle: string) =>
  trous.reduce((n, trou) => n + Number(cleContour(trou) === cle), 0);

export function creerPreuveTremie(dalle: Occurrence<"dalle">, escalierId: string, trou: Point2[]): PreuveTremieEscalier {
  return { version: 1, origine: "escalier.tremie", dalleId: dalle.id, escalierId,
    empreinteContour: empreinteDe(trou), contour: trou.map((p) => ({ ...p })) };
}

export function preuvePourContour(dalle: Occurrence<"dalle">, trou: Point2[]): PreuveTremieEscalier | undefined {
  const candidats = dalle.params.preuvesTremies;
  if (!candidats?.length) return;
  const cle = cleContour(trou);
  if (nombreContours(dalle.params.trous, cle) !== 1) return;
  const temoins = candidats.filter((p) => p.version === 1 && p.origine === "escalier.tremie"
    && p.dalleId === dalle.id && p.empreinteContour === empreinteDe(trou) && cleContour(p.contour) === cle);
  if (temoins.length === 1) return temoins[0];
}

/**
 * Réconcilie chaque mutation, y compris les écritures indirectes. Seul le réducteur
 * escalier.tremie est autorisé à proposer une nouvelle preuve. Une restauration
 * historique validée par l’appelant reprend son propre instantané.
 */
export function reconcilierPreuvesTremies(avant: ModeleAtelier, apres: ModeleAtelier, type: string, args: Record<string, unknown>) {
  if (avant.objets === apres.objets || type === "interne.restaurer") return { etat: apres, modifiees: [] as string[] };
  let objets = apres.objets;
  const modifiees: string[] = [];
  for (const o of Object.values(apres.objets)) {
    if (o.classe !== "dalle") continue;
    const candidat = o.params.preuvesTremies;
    const prec = avant.objets[o.id];
    const precedentes = prec?.classe === "dalle" ? prec.params.preuvesTremies : undefined;
    if (!candidat?.length && !precedentes?.length) continue;
    const nouveauTremie = type === "escalier.tremie" && args["dalleId"] === o.id;
    const patch = args["params"];
    const aReecritTrous = (type === "objet.modifier" || type === "dalle.modifier") && args["id"] === o.id
      && !!patch && typeof patch === "object" && Object.hasOwn(patch, "trous");
    const memeDalle = prec?.classe === "dalle" && prec.niveauId === o.niveauId;
    // Une liste générique réécrite n’apporte pas de filiation, sauf suppression
    // stricte : les autres contours, uniques et inchangés, ne changent pas d'identité.
    const suppressionSeule = memeDalle && aReecritTrous && o.params.trous.length < prec.params.trous.length
      && o.params.trous.every((trou) => nombreContours(prec.params.trous, cleContour(trou)) === 1);
    const preuves = (nouveauTremie ? (candidat ?? []) : (precedentes ?? [])).flatMap((p) => {
      const cle = cleContour(p.contour);
      if (!memeDalle || p.dalleId !== o.id || (aReecritTrous && !suppressionSeule)
        || nombreContours(o.params.trous, cle) !== 1
        || (!nouveauTremie && nombreContours(prec.params.trous, cle) !== 1)) return [];
      if (!p.escalierRetire && apres.objets[p.escalierId]?.classe !== "escalier") return [{ ...p, escalierRetire: true as const }];
      return [p];
    });
    if ((candidat === undefined && !preuves.length) || (candidat?.length === preuves.length && preuves.every((p, i) => p === candidat[i]))) continue;
    const { preuvesTremies: _preuvesTremies, ...params } = o.params;
    if (objets === apres.objets) objets = { ...objets };
    objets[o.id] = { ...o, params: { ...params, ...(preuves.length ? { preuvesTremies: preuves } : {}) } };
    modifiees.push(o.id);
  }
  return { etat: objets === apres.objets ? apres : { ...apres, objets }, modifiees };
}
