import type { ModeleAtelier, Occurrence } from "../modele.js";
import { lireIdentifiantNatif, lireNombreNatif, type LigneObjetNatif } from "./qualification-champs.js";

type MotifBaie = "identite-NE" | "hote-absent" | "hote-ambigu-ou-mauvais-niveau" | "hote-geometrie-NE"
  | "parametres-NE" | "baie-hors-mur" | "chevauchement";
export interface RapportBaiesQualifiees {
  source: { portes: number; fenetres: number };
  admissibles: { portes: number; fenetres: number };
  motifs: Partial<Record<MotifBaie, number>>;
  mursAvecNetEvaluable: number;
}

type Baie = Occurrence<"porte" | "fenetre">;
type Candidat = { baie: Baie; debut: number; fin: number; bas: number; haut: number; tolerance: number };
const seChevauchent = (a: Candidat, b: Candidat) =>
  Math.min(a.fin, b.fin) - Math.max(a.debut, b.debut) > Math.max(a.tolerance, b.tolerance)
  && Math.min(a.haut, b.haut) - Math.max(a.bas, b.bas) > Math.max(a.tolerance, b.tolerance);

/** Le corpus natif ne porte que ce contrat de baie rectangulaire sur mur droit. Aucun repli des paramètres. */
export function evaluerBaiesNatives(
  lignes: readonly LigneObjetNatif[], modele: ModeleAtelier, murs: ReadonlyMap<string, Occurrence<"mur">>,
) {
  const rapport: RapportBaiesQualifiees = {
    source: { portes: 0, fenetres: 0 }, admissibles: { portes: 0, fenetres: 0 }, motifs: {}, mursAvecNetEvaluable: 0,
  };
  const candidats = new Map<string, Candidat[]>();
  const mursSources = new Map<string, LigneObjetNatif[]>();
  for (const l of lignes) if (l.famille === "walls") {
    const id = lireIdentifiantNatif(l.brut?.["id"]);
    if (id !== null) {
      const liste = mursSources.get(id) ?? [];
      liste.push(l);
      mursSources.set(id, liste);
    }
  }
  const sansNet = new Set<string>();
  let hoteIndetermine = false;
  const refuser = (motif: MotifBaie, hote: string | null) => {
    rapport.motifs[motif] = (rapport.motifs[motif] ?? 0) + 1;
    if (hote !== null && mursSources.has(hote)) sansNet.add(hote);
    else hoteIndetermine = true;
  };
  for (const { famille, niveauId, brut, occurrences } of lignes) {
    if (famille === "walls") continue;
    const porte = famille === "doors";
    rapport.source[porte ? "portes" : "fenetres"]++;
    const id = lireIdentifiantNatif(brut?.["id"]);
    const hote = lireIdentifiantNatif(brut?.["hostWallId"]);
    const hoteSource = hote === null ? undefined : mursSources.get(hote);
    if (hote === null || !hoteSource?.length) { refuser("hote-absent", hote); continue; }
    if (hoteSource.length !== 1 || hoteSource[0]?.occurrences !== 1 || hoteSource[0].niveauId !== niveauId) {
      refuser("hote-ambigu-ou-mauvais-niveau", hote); continue;
    }
    const modeleBaie = id && Object.hasOwn(modele.objets, id) ? modele.objets[id] : undefined;
    if (occurrences !== 1 || brut?.["kind"] !== (porte ? "door" : "window")
      || (modeleBaie?.classe !== "porte" && modeleBaie?.classe !== "fenetre")
      || modeleBaie.classe !== (porte ? "porte" : "fenetre") || modeleBaie.niveauId !== niveauId || modeleBaie.params.murHoteId !== hote) {
      refuser("identite-NE", hote); continue;
    }
    // Ce test de géométrie n'élève pas la nature de l'hôte au rang de qualification structurelle.
    const mur = murs.get(hote);
    if (!mur || !mur.params.hauteur || mur.params.renflement) { refuser("hote-geometrie-NE", hote); continue; }
    const position = lireNombreNatif(brut?.["t"]), largeur = lireNombreNatif(brut?.["width"]);
    const hauteur = lireNombreNatif(brut?.["height"]), allege = lireNombreNatif(brut?.["sill"]);
    if (position === null || position < 0 || position > 1 || largeur === null || largeur <= 0
      || hauteur === null || hauteur <= 0 || allege === null || allege < 0 || modeleBaie.params.cintre
      || position !== modeleBaie.params.position || largeur !== modeleBaie.params.largeur.value
      || hauteur !== modeleBaie.params.hauteur.value || allege !== modeleBaie.params.allege?.value) {
      refuser("parametres-NE", hote); continue;
    }
    const { a, b } = mur.params;
    const longueur = Math.hypot(b.x - a.x, b.y - a.y), centre = position * longueur;
    // Tolérance flottante de calcul, jamais de recalage ni de cote de repli (même ordre que Studio natif).
    const tolerance = 1e-9 * Math.max(1, longueur, mur.params.hauteur.value);
    const debut = centre - largeur / 2, fin = centre + largeur / 2, haut = allege + hauteur;
    if (debut < -tolerance || fin > longueur + tolerance || haut > mur.params.hauteur.value + tolerance) {
      refuser("baie-hors-mur", hote); continue;
    }
    const liste = candidats.get(mur.id) ?? [];
    liste.push({ baie: modeleBaie, debut, fin, bas: allege, haut, tolerance });
    candidats.set(mur.id, liste);
  }

  const admissibles = new Set<string>();
  for (const [hote, liste] of candidats) {
    // Refuser les deux membres d'un conflit, indépendamment de l'ordre du fichier ou de l'export.
    for (const a of liste) {
      if (liste.some((b) => b !== a && seChevauchent(a, b))) { refuser("chevauchement", hote); continue; }
      admissibles.add(a.baie.id);
      rapport.admissibles[a.baie.classe === "porte" ? "portes" : "fenetres"]++;
    }
    if (!sansNet.has(hote)) rapport.mursAvecNetEvaluable++;
  }
  // Une ouverture sans hôte identifiable pourrait affecter n'importe quel net ; ne pas publier de compte positif.
  if (hoteIndetermine) rapport.mursAvecNetEvaluable = 0;
  return { rapport, admissibles };
}

/**
 * Copie de lecture destinée au témoin IFC : seules les portes/fenêtres admissibles peuvent produire un vide.
 * Les autres murs/objets restent du contexte et ne gagnent aucune qualification ; l'archive ne change jamais.
 */
export function modeleTemoinBaies(modele: ModeleAtelier, admissibles: ReadonlySet<string>): ModeleAtelier {
  return { ...modele, objets: Object.fromEntries(Object.entries(modele.objets).filter(([, o]) =>
    (o.classe !== "porte" && o.classe !== "fenetre" && o.classe !== "ouverture") || admissibles.has(o.id))) };
}
