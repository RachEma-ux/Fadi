/**
 * Calculs d'une Planche pour Studio : la conversion (IP-1b) et la comparaison d'une mise à jour (IP-2). Purs, sans base
 * ni réseau : ils tournent sur place pour une petite Planche, dans un processus à part pour une grande
 * (`planche-a-part.ts`), avec le même résultat.
 */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { applyStudioCommands, newStudioDocument, studioMettreAJourDepuisPlanche, type StudioCommand, type StudioDocument, type StudioMiseAJour } from "@parcours/atelier-model";
import { lireModelePlanche } from "@parcours/sandbox-planche-model";
import { compterObjets, convertirPlanche, type BilanPlanche, type ElementsAVerifier, type RefusPlanche } from "./planche-vers-studio.js";

/** `modele` : le texte JSON de la Planche. `ecrire` : la mise à jour est acceptée, le document et sa copie sont rendus. */
export type DemandePlanche =
  | { readonly genre: "convertir"; readonly modele: string; readonly marque: string }
  | { readonly genre: "fusionner"; readonly modele: string; readonly marque: string; readonly copie: readonly StudioCommand[]; readonly cible: StudioDocument; readonly prendre: readonly string[]; readonly tous: boolean; readonly ecrire: boolean };
export interface RefusConversion { statut: "refuse"; motif: RefusPlanche | "illisible" }
export interface ImportConverti { statut: "pret"; empreinteSha256: string; commandes: StudioCommand[]; objets: number; bilan: BilanPlanche; aVerifier?: Omit<ElementsAVerifier, "elements">; altitude?: number }
export interface FusionPlanche {
  statut: "pret"; empreinteSource: string; objets: number; maj: Omit<StudioMiseAJour, "document">;
  nonCopies: { nombre: number; volumes: number }; manquants: { nombre: number; volumes: number; noms: string[] };
  ecriture?: { document: StudioDocument; copie: string };
}
export interface ResultatsPlanche { convertir: ImportConverti | RefusConversion; fusionner: FusionPlanche | RefusConversion | { statut: "invalide" } }

const composer = (commandes: readonly StudioCommand[]): StudioDocument => {
  let doc = newStudioDocument("planche");
  for (let i = 0; i < commandes.length; i += 500) doc = applyStudioCommands(doc, commandes.slice(i, i + 500));
  return doc;
};

type ElementAVerifier = ElementsAVerifier["elements"][number];
const parametres = (c: StudioCommand) => c.params as { id?: string; target?: { id?: string }; layerId?: string; niveauId?: string; visibleLayers?: string[] };
/**
 * Planche d'aujourd'hui telle que cette variante la suit. Un élément à vérifier (dessin qui a contenu un site importé)
 * déjà copié reste suivi, avec le niveau ou le calque dont il se sert ; un autre reste dans la Planche, et il est compté.
 * `tous` : la personne termine un import interrompu et a coché « Copier aussi », les autres entrent donc avec le reste.
 */
function suivie(p: { commandes: StudioCommand[]; aVerifier: readonly ElementAVerifier[]; ordre: readonly StudioCommand[] }, copie: readonly StudioCommand[], tous = false): { commandes: StudioCommand[]; objets: number; nonCopies: { nombre: number; volumes: number }; manquants: { nombre: number; volumes: number; noms: string[] } } {
  const copies = new Set(copie.map((c) => parametres(c).id)), a = (e: ElementAVerifier, ids: ReadonlySet<string | undefined>) => e.commandes.some((c) => ids.has(parametres(c).target?.id ?? parametres(c).id));
  const copiees = p.aVerifier.filter((e) => a(e, copies)), servis = new Set(copiees.flatMap((e) => e.commandes.flatMap((c) => [parametres(c).layerId, parametres(c).niveauId])));
  const suivis = p.aVerifier.filter((e) => copiees.includes(e) || a(e, servis)), manquants = p.aVerifier.filter((e) => e.compte && !suivis.includes(e));
  const gardees = tous ? p.aVerifier : suivis, reste = tous ? [] : manquants;
  const compte = (l: readonly ElementAVerifier[]) => ({ nombre: l.length, volumes: l.filter((e) => e.commandes.some((c) => c.toolId === "studio.subdivision.creer")).length });
  const retenues = new Set(gardees.flatMap((e) => e.commandes)), commandes = [...p.commandes, ...p.ordre.filter((c) => retenues.has(c))];
  // Une scène suivie ne cite que les calques qui sont dans la variante.
  const calques = new Set(["default", ...commandes.flatMap((c) => (c.toolId === "studio.calque.creer" ? [parametres(c).id!] : []))]);
  return {
    commandes: commandes.map((c) => (c.toolId === "studio.scene.creer" ? { ...c, params: { ...c.params, visibleLayers: parametres(c).visibleLayers!.filter((x) => calques.has(x)) } } as StudioCommand : c)),
    objets: compterObjets(commandes), nonCopies: compte(reste), manquants: { ...compte(manquants), noms: manquants.flatMap((e) => (e.nom ? [e.nom] : [])) },
  };
}

function lireEtConvertir(texte: string, marque: string) {
  const brut: unknown = JSON.parse(texte), modele = lireModelePlanche(brut);
  if (!modele) return { statut: "refuse", motif: "illisible" } as const;
  const r = convertirPlanche(modele, marque);
  return r.statut === "refuse" ? r : { ...r, empreinte: createHash("sha256").update(JSON.stringify(brut)).digest("hex") };
}

export function calculer<G extends DemandePlanche["genre"]>(d: Extract<DemandePlanche, { genre: G }>): ResultatsPlanche[G];
export function calculer(d: DemandePlanche): ResultatsPlanche[DemandePlanche["genre"]] {
  const r = lireEtConvertir(d.modele, d.marque);
  if (r.statut === "refuse") return r;
  if (d.genre === "convertir") {
    const { elements: _elements, ...aVerifier } = r.aVerifier ?? {};
    return { statut: "pret", empreinteSha256: r.empreinte, commandes: r.commandes, objets: r.objets, bilan: r.bilan, ...(r.altitude !== undefined ? { altitude: r.altitude } : {}), ...(r.aVerifier ? { aVerifier: aVerifier as Omit<ElementsAVerifier, "elements"> } : {}) };
  }
  try {
    const { commandes, objets, nonCopies, manquants } = suivie({ commandes: r.commandes, aVerifier: r.aVerifier?.elements ?? [], ordre: r.aVerifier?.commandes ?? [] }, d.copie, d.tous);
    const { document, ...maj } = studioMettreAJourDepuisPlanche(composer(d.copie), composer(commandes), d.cible, d.prendre, r.noms);
    return { statut: "pret", empreinteSource: r.empreinte, objets, maj, nonCopies, manquants, ...(d.ecrire ? { ecriture: { document, copie: gzipSync(JSON.stringify(commandes)).toString("base64") } } : {}) };
  } catch { return { statut: "invalide" }; }
}
