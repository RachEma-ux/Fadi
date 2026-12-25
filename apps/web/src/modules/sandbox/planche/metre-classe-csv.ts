import { celluleTexteCsvChiffrage as texte, LONGUEUR_SANS_TRACE, RECOUVREMENT_ADMIS, type BilanMurs, type RapportMetreClasse } from "@parcours/sandbox-planche-model";

// Les textes saisis ne doivent jamais devenir des formules de tableur.
const citer = (v: string) => `"${v.replace(/"/g, '""')}"`;
const quantite = (v: string | null) => v?.replace(".", ",") ?? "";
const LIMITE_RECOUVREMENT = `${quantite(String(RECOUVREMENT_ADMIS * 100))} %`;
const motif = { "non-solide": "Volume : support non solide", chevauchement: "Chevauchement parent-enfant", "grandeur-absente": "Grandeur absente",
  "provenance-non-prouvee": "Surface non évaluée : provenance non prouvée",
  "definition-absente": "Surface non évaluée : aucune surface définie pour cet objet (genre sans surface, ou copie dont l'original a été refait)",
  "corps-superposes": "Surface non évaluée : des corps de l'objet se recouvrent",
  "plaque-non-horizontale": "Surface non évaluée : dalle ou toiture importée en pente, à ressaut ou à plusieurs niveaux",
  "geometrie-modifiee": "Surface non évaluée : la forme ne suit plus sa définition",
  "vides-non-lus": "Surface non évaluée : trémies du fichier IFC non attestées",
  "mur-non-plan": "Surface non évaluée : mur reçu courbe, en plusieurs pans ou d'épaisseur variable",
  "mur-incline": "Surface non évaluée : mur incliné",
  "murs-superposes": `Surface non évaluée : murs qui se recouvrent sur plus de ${LIMITE_RECOUVREMENT}, ou trop nombreux pour être comparés`,
  "trace-contredite": "Surface non évaluée : tracé du mur posé en travers de sa forme dans le fichier",
  "trace-absente": `Surface non évaluée : tracé du mur absent du fichier, longueur de moins de ${LONGUEUR_SANS_TRACE} fois l'épaisseur (limite choisie par Fadi)`,
  "surface-mur-non-qualifiee": "Surface de mur non qualifiée",
  "orientation-incoherente": "Volume : orientation des faces incohérente",
  "relation-coques-non-qualifiee": "Volume : plusieurs solides dans l'objet, rien ne prouve qu'ils sont séparés" } as const;

/** Définition de la surface des murs, avec le seuil saisi : la même phrase qu'à l'écran. */
export const definitionMurs = (seuil: number | null) => seuil === null ? "Une face, à l'axe du mur, baies déduites"
  : `Une face, à l'axe du mur, baies de ${quantite(String(seuil))} m² et plus déduites`;
function lignesMurs(lot: string, code: string, b: BilanMurs, seuil: number | null): string[][] {
  const part = (libelle: string, p: { readonly n: number; readonly surface: number }) =>
    ["Détail des murs", texte(lot), texte(code), libelle, "m²", quantite(String(p.surface)), String(p.n), String(p.n), p.n ? "Évaluée" : "Sans objet", ""];
  return [
    ["Surface des murs", texte(lot), texte(code), definitionMurs(seuil), "m²", b.evalues ? quantite(String(b.surface)) : "",
      String(b.evalues + b.nonEvalues.reduce((s, x) => s + x.n, 0)), String(b.evalues), !b.evalues ? "Non évaluée" : b.nonEvalues.length ? "Partielle" : "Évaluée", ""],
    part("Baies déduites", b.deduites), part("Baies non déduites", b.nonDeduites),
    ...(b.sansMesure ? [["Détail des murs", texte(lot), texte(code), "Baies sans mesure sûre, toujours déduites", "u", String(b.sansMesure), String(b.sansMesure), "0", "Non évaluée", ""]] : []),
    ...(b.recouverts.n ? [["Détail des murs", texte(lot), texte(code), `Murs qui se recouvrent, ${b.recouverts.hors ? "surface en commun, comptée deux fois si l'autre mur est aussi compté" : "comptés deux fois"} (jusqu'à ${LIMITE_RECOUVREMENT} de leur surface)`, "m²", quantite(String(b.recouverts.surface)), String(b.recouverts.n), String(b.recouverts.n), "Évaluée", ""]] : []),
    ...(b.coins.n ? [["Détail des murs", texte(lot), texte(code), "Coins d'équerre communs, comptés une seule fois et partagés entre les murs", "m²", quantite(String(b.coins.surface)), String(b.coins.n), String(b.coins.n), "Évaluée", ""]] : []),
    ...(b.sansTrace ? [["Détail des murs", texte(lot), texte(code), `Tracé absent du fichier, longueur déduite de la forme (au moins ${LONGUEUR_SANS_TRACE} fois l'épaisseur, limite choisie par Fadi)`, "u", String(b.sansTrace), String(b.sansTrace), String(b.sansTrace), "Évaluée", ""]] : []),
    part("Murs extérieurs", b.exterieurs), part("Murs intérieurs", b.interieurs), part("Côté non précisé dans le modèle", b.nonPrecises),
    ...b.nonEvalues.map(x => ["Murs non évalués", texte(lot), texte(code), "Absents du total", "m²", "", String(x.n), "0", "Non évaluée", motif[x.motif]]),
  ];
}

export function csvMetreClasse(r: Extract<RapportMetreClasse, { ok: true }>, seuil: number | null): string {
  const lignes: string[][] = [["Type", "Lot", "Code ouvrage", "Libellé", "Unité", "Quantité", "Objets", "Évalués", "État", "Motif", "Surface de toutes les faces (m², sans prix)"]];
  const etat = (evalues: number, objets: number) => objets === 0 ? "Sans objet" : evalues === 0 ? "Non évaluée" : evalues < objets ? "Partielle" : "Évaluée";
  for (const lot of r.lots) {
    for (const l of lot.lignes) {
      const c = l.categorie;
      const faces = l.objets.reduce((s, o) => s + (o.toutesFaces ?? 0), 0);
      const importes = l.objets.filter(o => o.surImport).length;
      const v = l.couverture;
      const motifs = [...new Set(l.objets.flatMap(o => o.motif ? [motif[o.motif]] : [])),
        ...(importes ? [`Surface calculée sur l'objet importé (${importes})`] : [])].join(" / ");
      lignes.push(["Catégorie", texte(lot.lot), texte(c.codeOuvrage), texte(c.libelle), v.unite, quantite(v.quantite),
        String(v.objets), String(v.evalues), etat(v.evalues, v.objets), motifs, faces > 0 ? quantite(String(faces)) : ""]);
      if (l.murs) lignes.push(...lignesMurs(lot.lot, c.codeOuvrage, l.murs, seuil));
    }
    for (const v of lot.sousTotaux) lignes.push(["Sous-total", texte(lot.lot), "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), v.evalues < v.objets ? `${v.objets - v.evalues} non évalué${v.objets - v.evalues > 1 ? "s" : ""}` : ""]);
  }
  if (r.nonClasses.chemins.length) {
    lignes.push(["Non classés", "", "", "", "u", String(r.nonClasses.chemins.length), String(r.nonClasses.chemins.length), "", "Non classés", ""]);
    for (const v of r.nonClasses.parUnite) if (v.unite !== "u") lignes.push(["Quantité non classée", "", "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), ""]);
    if (r.nonClasses.murs) lignes.push(...lignesMurs("Non classés", "", r.nonClasses.murs, seuil));
    for (const s of r.nonClasses.sansSurface ?? []) lignes.push(["Quantité non classée", "", "", "", "m²", "", String(s.n), "0", "Non évaluée", motif[s.motif]]);
  }
  if (r.geometrieNue) lignes.push(["Géométrie nue", "", "", "", "", "", "", "", "Hors classement", "Sans identité d’occurrence"]);
  if (r.orphelins.length) lignes.push(["Affectations orphelines", "", "", "", "", "", String(r.orphelins.length), "", "Hors classement", "Occurrence absente"]);
  return "\uFEFF" + lignes.map(l => (l.length < lignes[0]!.length ? [...l, ""] : l).map(citer).join(";")).join("\r\n") + "\r\n";
}
