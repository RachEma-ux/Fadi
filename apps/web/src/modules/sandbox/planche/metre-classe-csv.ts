import { celluleTexteCsvChiffrage as texte, type RapportMetreClasse } from "@parcours/sandbox-planche-model";

// Les textes saisis ne doivent jamais devenir des formules de tableur.
const citer = (v: string) => `"${v.replace(/"/g, '""')}"`;
const quantite = (v: string | null) => v?.replace(".", ",") ?? "";
const motif = { "non-solide": "Volume : support non solide", chevauchement: "Chevauchement parent-enfant", "grandeur-absente": "Grandeur absente",
  "provenance-non-prouvee": "Surface non évaluée : provenance non prouvée",
  "definition-absente": "Surface non évaluée : aucune surface définie pour cet objet (genre sans surface, ou copie dont l'original a été refait)",
  "corps-superposes": "Surface non évaluée : des corps de l'objet se recouvrent",
  "plaque-non-horizontale": "Surface non évaluée : dalle ou toiture importée en pente, à ressaut ou à plusieurs niveaux",
  "geometrie-modifiee": "Surface non évaluée : la forme ne suit plus sa définition",
  "vides-non-lus": "Surface non évaluée : trémies du fichier IFC non attestées",
  "surface-mur-non-qualifiee": "Surface de mur non qualifiée",
  "orientation-incoherente": "Volume : orientation des faces incohérente",
  "relation-coques-non-qualifiee": "Volume : relation entre les coques non qualifiée" } as const;

export function csvMetreClasse(r: Extract<RapportMetreClasse, { ok: true }>): string {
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
    }
    for (const v of lot.sousTotaux) lignes.push(["Sous-total", texte(lot.lot), "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), v.evalues < v.objets ? `${v.objets - v.evalues} exclus` : ""]);
  }
  if (r.nonClasses.chemins.length) {
    lignes.push(["Non classés", "", "", "", "u", String(r.nonClasses.chemins.length), String(r.nonClasses.chemins.length), "", "Non classés", ""]);
    for (const v of r.nonClasses.parUnite) if (v.unite !== "u") lignes.push(["Quantité non classée", "", "", "", v.unite, quantite(v.quantite),
      String(v.objets), String(v.evalues), etat(v.evalues, v.objets), ""]);
    for (const s of r.nonClasses.sansSurface ?? []) lignes.push(["Quantité non classée", "", "", "", "m²", "", String(s.n), "0", "Non évaluée", motif[s.motif]]);
  }
  if (r.geometrieNue) lignes.push(["Géométrie nue", "", "", "", "", "", "", "", "Hors classement", "Sans identité d’occurrence"]);
  if (r.orphelins.length) lignes.push(["Affectations orphelines", "", "", "", "", "", String(r.orphelins.length), "", "Hors classement", "Occurrence absente"]);
  return "\uFEFF" + lignes.map(l => (l.length < lignes[0]!.length ? [...l, ""] : l).map(citer).join(";")).join("\r\n") + "\r\n";
}
