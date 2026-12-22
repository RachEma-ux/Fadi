import { lireContratK1, type ContratK1, type PorteeK1, type VersionK1 } from "./contrat-geodata-k1";

/** Adaptateur en mémoire côté consommateur. Aucun fichier, aucune projection implicite.
 * Le raccord C3/F22 relit les valeurs dans les versions autorisées. */
type Point = { readonly x: number; readonly y: number };
type Contour = { readonly classe: "exterieure" | "interieure"; readonly points: readonly Point[] };
type Relief = readonly (readonly (Point & { readonly z: number })[])[];
type Plateau = readonly [number, number, number];

export type DemandeG21 =
  | { readonly mode: "laser"; readonly source: VersionK1; readonly echelle: number; readonly profil: string }
  | { readonly mode: "impression"; readonly echelle: number; readonly plateauMm: Plateau; readonly seuilMm: number };

export interface RaccordG21 {
  /** Coordonnées du dessin en mètres, après conversion explicite côté consommateur. */
  readonly contours: (k: ContratK1, source: VersionK1) => readonly Contour[] | null;
  readonly relief: (k: ContratK1) => Relief | null;
  /** Les contrôles natifs de fermeture et de profil restent à F22. */
  readonly decoupe: (contours: readonly Contour[], profil: string, echelle: number) =>
    { readonly largeur: number; readonly hauteur: number } | null;
  /** Après création du solide par le destinataire, contrôle du plateau et des épaisseurs F22. */
  readonly impression: (relief: Relief, plateauMm: Plateau, echelle: number, seuilMm: number) =>
    { readonly dimensionsMm: readonly number[]; readonly depasse: readonly boolean[];
      readonly epaisseursConformes: boolean | null } | null;
}

type Motif = "site" | "droits" | "echelle" | "profil" | "raccord" | "contours" | "terrain"
  | "couverture" | "controle" | "plateau" | "epaisseurs";
export type ResultatG21 = { readonly ok: false; readonly motif: Exclude<Motif, "couverture"> }
  /** Relief à lacunes : un solide troué ne s'imprime pas ; le nombre de points sans altitude est dit, rien n'est comblé. */
  | { readonly ok: false; readonly motif: "couverture"; readonly manquants: number; readonly total: number }
  | { readonly ok: true; readonly empreinteSite: string; readonly source: VersionK1;
    readonly echelle: number; readonly mode: DemandeG21["mode"]; readonly dimensionsMm: readonly number[];
    readonly contours?: { readonly exterieurs: number; readonly interieurs: number } };

const refus = (motif: Exclude<Motif, "couverture">): ResultatG21 => ({ ok: false, motif });
const lacunes = (profils: readonly (readonly { readonly couverte: boolean }[])[]): ResultatG21 => ({
  ok: false, motif: "couverture", manquants: profils.reduce((n, l) => n + l.filter(p => !p.couverte).length, 0),
  total: profils.reduce((n, l) => n + l.length, 0),
});
const positif = (x: number) => Number.isFinite(x) && x > 0;
const xy = (p: Point) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

function ferme(c: Contour): boolean {
  if (c.classe !== "interieure" && c.classe !== "exterieure") return false;
  const p = c.points;
  if (p.length < 4 || !Array.from(p).every(xy)) return false;
  const a = p[0]!, b = p[p.length - 1]!;
  if (a.x !== b.x || a.y !== b.y) return false;
  let doubleAire = 0;
  for (let i = 1; i < p.length; i++) {
    const q = p[i - 1]!, r = p[i]!;
    if (q.x === r.x && q.y === r.y) return false;
    doubleAire += (q.x - a.x) * (r.y - a.y) - (r.x - a.x) * (q.y - a.y);
  }
  return Number.isFinite(doubleAire) && doubleAire !== 0;
}

/** L'autorisation de fabrication est relue hors du document. Un verdict PNG ne suffit pas. */
export function controlerFabricationG21(
  site: unknown, portee: PorteeK1, demande: DemandeG21,
  autoriser: (k: ContratK1, demande: DemandeG21) => boolean, raccord: RaccordG21 | null,
): ResultatG21 {
  const lecture = lireContratK1(site, portee);
  if (!lecture.ok) return refus(lecture.erreur === "version-inaccessible" ? "droits" : "site");
  const k = lecture.contrat;
  const { mode, echelle } = demande;
  if (!positif(echelle)) return refus("echelle");
  const empreinteSite = k.site.empreinte;
  if (autoriser(k, demande) !== true) return refus("droits");
  if (!raccord) return refus("raccord");
  if (mode === "laser") {
    const { source, profil } = demande;
    if (!profil?.trim()) return refus("profil");
    if (!k.contexte.some(i => {
      const s = k.site.sources[i]!;
      return s.versionId === source.versionId && s.empreinteVersion === source.empreinteVersion;
    })) return refus("droits");
    const contours = raccord.contours(k, source);
    if (!contours?.some(c => c.classe === "exterieure") || !Array.from(contours).every(ferme)) return refus("contours");
    const taille = raccord.decoupe(contours, profil, echelle);
    if (!taille || !positif(taille.largeur) || !positif(taille.hauteur)) return refus("controle");
    return { ok: true, mode, empreinteSite, echelle, source: { versionId: source.versionId,
      empreinteVersion: source.empreinteVersion },
      contours: { exterieurs: contours.filter(c => c.classe === "exterieure").length,
        interieurs: contours.filter(c => c.classe === "interieure").length }, dimensionsMm: [taille.largeur, taille.hauteur] };
  }
  const { plateauMm, seuilMm } = demande;
  if (mode !== "impression" || plateauMm?.length !== 3 || !Array.from(plateauMm).every(positif)
    || !positif(seuilMm)) return refus("profil");
  if (!k.terrain) return refus("terrain");
  const { profils, versionId, empreinteVersion } = k.terrain;
  if (profils.length < 2 || profils[0]!.length < 2) return refus("terrain");
  if (profils.some(l => l.some(p => !p.couverte))) return lacunes(profils);
  const grille = raccord.relief(k);
  if (!grille || grille.length !== profils.length || profils.some((l, i) =>
    grille[i]?.length !== l.length || l.some((_, j) => {
      const p = grille[i]![j];
      return !p || !xy(p) || !Number.isFinite(p.z);
    }))) return refus("controle");
  const bilan = raccord.impression(grille, plateauMm, echelle, seuilMm);
  if (!bilan || bilan.dimensionsMm.length !== 3 || !Array.from(bilan.dimensionsMm).every(positif)
    || bilan.depasse.length !== 3) return refus("controle");
  if (!Array.from(bilan.depasse).every(d => d === false)) return refus("plateau");
  if (bilan.epaisseursConformes !== true) return refus("epaisseurs");
  return { ok: true, mode, empreinteSite, echelle, source: { versionId, empreinteVersion },
    dimensionsMm: [...bilan.dimensionsMm] };
}
