// Vrais pluriels : aucun « mot(s) » affiché. Le nombre s'accorde (accord, @parcours/atelier-model) : 0 et 1 au singulier
// en français ; en anglais, 1 au singulier, 0 et le reste au pluriel (clés « 0 … », « 1 … », « {0} … » de en.json).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { accord } from "@parcours/atelier-model";
import dico from "./en.json";
import { Traducteur } from "./traduire";
import { EXCEPTIONS_PLURIELS } from "./pluriels-exceptions";

const RACINE = fileURLToPath(new URL("../../../../../", import.meta.url));
const DOSSIERS = ["apps/web/src", "apps/api/src", "packages"];

function fichiers(dossier: string, liste: string[] = []): string[] {
  for (const nom of readdirSync(dossier)) {
    if (nom === "node_modules" || nom === "dist") continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) fichiers(chemin, liste);
    else if (/\.(ts|tsx)$/.test(nom) && !/\.test\.tsx?$/.test(nom)) liste.push(chemin);
  }
  return liste;
}

const MOT_S = /[A-Za-zÀ-ÿœ]\((?:s|es)\)|au\(x\)/;
/** Textes d'un fichier qui écrivent encore « mot(s) », lus sur l'arbre syntaxique : chaînes, gabarits (imbriqués compris, hors code des interpolations) et texte JSX. */
export function textesAvecS(source: string, jsx = true): string[] {
  if (!MOT_S.test(source)) return [];
  const trouves: string[] = [];
  const visite = (n: ts.Node): void => {
    const textes = ts.isStringLiteralLike(n) || ts.isJsxText(n) ? [n.text]
      : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((p) => p.literal.text)] : [];
    if (textes.some((t) => MOT_S.test(t))) trouves.push(textes.join("…").trim());
    ts.forEachChild(n, visite);
  };
  visite(ts.createSourceFile("releve", source, ts.ScriptTarget.Latest, false, jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return trouves;
}

function releve(): Record<string, number> {
  const comptes: Record<string, number> = {};
  for (const d of DOSSIERS) for (const f of fichiers(join(RACINE, d))) {
    const n = textesAvecS(readFileSync(f, "utf8"), f.endsWith("x")).length;
    // Clé courte « web:… » pour les modules de l'application (le chemin complet d'un module ne s'écrit que chez lui).
    if (n) comptes[relative(RACINE, f).replace("apps/web/src/modules/", "web:")] = n;
  }
  return comptes;
}

describe("vrais pluriels : aucun « (s) » affiché", () => {
  it("aucun nouveau « mot(s) » ; chaque exception motivée ne fait que diminuer (mettre la liste à jour à chaque correction)", () => {
    const comptes = releve();
    if (process.env["PLURIELS_RELEVE"]) writeFileSync(process.env["PLURIELS_RELEVE"], JSON.stringify(comptes, null, 1));
    const ecarts: string[] = [];
    for (const [f, n] of Object.entries(comptes)) {
      const permis = EXCEPTIONS_PLURIELS[f]?.textes ?? 0;
      if (n !== permis) ecarts.push(`${f} : ${n} texte(s) « (s) », exception ${permis}`);
    }
    for (const [f, e] of Object.entries(EXCEPTIONS_PLURIELS)) if (!comptes[f]) ecarts.push(`${f} : exception ${e.textes} devenue inutile`);
    expect(ecarts).toEqual([]);
  }, 60_000); // Tout le dépôt est relu : au-delà des 5 s par défaut quand la suite entière tourne.

  it("chaque exception a son motif", () => {
    for (const e of Object.values(EXCEPTIONS_PLURIELS)) expect(e.motif.length).toBeGreaterThan(10);
  });

  it("le relevé voit les trois formes (chaîne, gabarit, texte JSX) et ignore le code", () => {
    expect(textesAvecS('const a = "2 objet(s)";')).toHaveLength(1);
    expect(textesAvecS("const a = `${n} face(s) ${f(s)}`;")).toHaveLength(1);
    expect(textesAvecS("<p>{n} commande(s) : <code/></p>")).toHaveLength(1);
    expect(textesAvecS("const b = `${e(s)}/x`; if (!objet(s) || texte(s)) return [];")).toHaveLength(0);
    expect(textesAvecS("// 3 objet(s)\n/* 2 face(s) */")).toHaveLength(0);
    expect(textesAvecS('const a = `hachure${n ? ` ; ${n} îlot(s)` : ""}`;')).toHaveLength(1);
    expect(textesAvecS("<a onClick={() => navigate(adresse(x), r)}>{n} niveau(x)</a>")).toHaveLength(1);
  });
});

const en = new Traducteur(dico as Record<string, string>);
const CAS_STUDIO: [string, string][] = [
  [`${accord(1, "cote à résoudre", "cotes à résoudre")} : un objet coté a été supprimé.`, "1 dimension to resolve: a dimensioned object was deleted."],
  [`${accord(3, "cote à résoudre", "cotes à résoudre")} : un objet coté a été supprimé.`, "3 dimensions to resolve: a dimensioned object was deleted."],
  [`Import DXF ajouté au brouillon : ${accord(0, "objet")}. Enregistrez pour l’envoyer au serveur.`, "DXF import added to the draft: 0 objects. Save to send it to the server."],
  [`Import IFC ajouté au brouillon : ${accord(1, "objet natif", "objets natifs")}, ${accord(2, "élément non natif", "éléments non natifs")}. Enregistrez pour l’envoyer au serveur.`,
    "IFC import added to the draft: 1 native object, 2 non-native elements. Save to send it to the server."],
  [accord(1, "outil"), "1 tool"], [accord(4, "entrée"), "4 entries"], [accord(0, "entrée"), "0 entries"],
  [accord(2, "élément retiré du dessin", "éléments retirés du dessin"), "2 elements removed from the drawing"],
  [accord(1, "élément sélectionné", "éléments sélectionnés"), "1 selected element"],
  [`Citer la sélection (${accord(1, "objet")})`, "Cite the selection (1 object)"],
  [`Sélection : solide A, ${accord(6, "face")}, surface conservée : plane`, "Selection: solide A, 6 faces, kept surface: plane"],
  [`Résultat exact : volume 2 m³, aire 3 m², ${accord(1, "face")}, ${accord(1, "solide")}.`, "Exact result: volume 2 m³, area 3 m², 1 face, 1 solid."],
  ["5 objets natifs à ajouter : 2 murs, 2 ouvertures dont 1 porte et 1 fenêtre, 1 prisme libre.", "5 native objects to add: 2 walls, 2 openings including 1 door and 1 window, 1 free prism."],
  ["3 objets natifs à ajouter : 2 poteaux, 1 poutre.", "3 native objects to add: 2 columns, 1 beam."],
  ["3 objets natifs à ajouter : 1 prisme libre, 2 boîtes.", "3 native objects to add: 1 free prism, 2 boxes."],
  ["1 objet natif à ajouter : 1 dalle.", "1 native object to add: 1 slab."],
  ["9 objets natifs à ajouter : 2 murs, 2 ouvertures dont 1 porte, 1 dalle, 2 poteaux, 1 poutre, 1 prisme libre.", "9 native objects to add: 2 walls, 2 openings including 1 door, 1 slab, 2 columns, 1 beam, 1 free prism."],
  ["7 objets natifs à ajouter : 2 murs, 2 ouvertures, 1 dalle, 2 poteaux, 1 poutre.", "7 native objects to add: 2 walls, 2 openings, 1 slab, 2 columns, 1 beam."],
  ["Aucun objet natif à ajouter.", "No native object to add."],
  [accord(1, "niveau lu.", "niveaux lus."), "1 storey read."],
  // Texte JSX en nœuds séparés : chaque nœud se traduit seul.
  ...([["Courbes : ", "Curves: "], [accord(1, "cercle"), "1 circle"], [accord(2, "arc"), "2 arcs"], [accord(0, "polyligne"), "0 polylines"]] as [string, string][]),
  [accord(2, "entité avec une cote Z non nulle : projetée sur le plan, Z ignoré.", "entités avec une cote Z non nulle : projetées sur le plan, Z ignoré."), "2 entities with a non-zero Z: projected onto the plane, Z ignored."],
  [`partiel : ${accord(1, "non évalué", "non évalués")}`, "partial: 1 not evaluated"],
  [`partiel : ${accord(3, "ajustement")} sur des valeurs non évaluées`, "partial: 3 adjustments on unevaluated values"],
  ["Dossier « Plans » : 1 pièce, avec sa source.", "Dossier “Plans”: 1 document, with its source."],
  ["Dossier « Plans » : 2 pièces, chacune avec sa source.", "Dossier “Plans”: 2 documents, each with its source."],
  [`Non pris : ${accord(1, "élément, listé", "éléments, listés")} par type.`, "Not imported: 1 item, listed by type."],
  [`Non pris : ${accord(2, "élément, listé", "éléments, listés")} par type.`, "Not imported: 2 items, listed by type."],
  [accord(2, "ajouté"), "2 added"], ["dont 1 déplacé", "including 1 moved"], ["dont 4 déplacés", "including 4 moved"],
  [`Ancêtre commun : révision abcd1234. Source : ${accord(1, "changement")} ; cette variante : ${accord(0, "changement")}.`, "Common ancestor: revision abcd1234. Source: 1 change; this variant: 0 changes."],
  [`${accord(1, "conflit sans choix", "conflits sans choix")} : gardez la source ou la cible pour chacun.`, "1 conflict without a choice: keep the source or the target for each."],
  ["Historique local borné : 1 modification plus ancienne ne s’annule plus (toujours à enregistrer)", "Bounded local history: 1 older change can no longer be undone (still to be saved)"],
  ["Historique local borné : 5 modifications plus anciennes ne s’annulent plus (toujours à enregistrer)", "Bounded local history: 5 older changes can no longer be undone (still to be saved)"],
  [`${accord(3, "outil indisponible", "outils indisponibles")} hors connexion (fichiers absents du cache) :`, "3 tools unavailable offline (files missing from the cache):"],
  [`${accord(1, "fichier rangé", "fichiers rangés")} dans le cache, ${accord(0, "échec")}.`, "1 file stored in the cache, 0 failures."],
  ["Publication refusée : 1 observation bloquante ni clôturée ni dérogée. Clôturez-la ou faites décider une dérogation par le propriétaire, puis actualisez.",
    "Publication refused: 1 blocking observation neither closed nor waived. Close it or have the owner decide on a waiver, then refresh."],
  [`Import BCF : ${accord(1, "observation créée", "observations créées")}, ${accord(0, "sujet déjà importé", "sujets déjà importés")} dans ce contexte, ${accord(2, "identifiant déjà connu", "identifiants déjà connus")} dans un autre contexte (observations distinctes), ${accord(1, "sujet absent", "sujets absents")} (aucune clôture).`,
    "BCF import: 1 observation created, 0 topics already imported in this context, 2 identifiers already known in another context (distinct observations), 1 missing topic (no closure)."],
  ["(1 objet)", "(1 object)"], ["(7 objets)", "(7 objects)"],
  // Saisie gardée, reprise hors ligne et report d'un brouillon.
  [`partiel : ${accord(1, "non évalué", "non évalués")}, 80 m² connus`, "partial: 1 not evaluated, 80 m² known"],
  [`Hors ligne : ${accord(1, "enveloppe en attente, conservée", "enveloppes en attente, conservées")} sur cet appareil. Elle partira d’elle-même au retour du réseau, avec les mêmes identifiants : rien ne sera enregistré deux fois.`,
    "Offline: 1 pending envelope, kept on this device. It will be sent automatically when the network returns, with the same identifiers: nothing will be saved twice."],
  [`Hors ligne : ${accord(2, "enveloppe en attente, conservée", "enveloppes en attente, conservées")} sur cet appareil. Elles partiront d’elles-mêmes au retour du réseau, avec les mêmes identifiants : rien ne sera enregistré deux fois.`,
    "Offline: 2 pending envelopes, kept on this device. They will be sent automatically when the network returns, with the same identifiers: nothing will be saved twice."],
  ["2 locaux liés à une ligne non évaluée du programme : pas de cible à comparer.", "2 rooms linked to a programme line that is not evaluated: no target to compare."],
  // GeoData : un objet géographique est une « feature », dans la phrase entière.
  ["1 objet · 0 sommet", "1 feature · 0 vertices"], ["0 objet · 1 sommet", "0 features · 1 vertex"], ["3 objets · 12 sommets", "3 features · 12 vertices"],
  ["1 objet · 1 indicateur", "1 feature · 1 indicator"], ["2 objets · 5 indicateurs", "2 features · 5 indicators"], ["2 objets · 5 cotes", "2 objects · 5 dimensions"],
  [`${accord(2, "connecté")} · hôte : Ana`, "2 connected · host: Ana"],
];

describe("vrais pluriels : Studio en anglais", () => {
  it.each(CAS_STUDIO)("« %s »", (fr, attendu) => expect(en.traduire(fr)).toBe(attendu));
});

const CAS_ATELIER: [string, string][] = [
  ["contour extérieur en hachure, motif nommé avec 1 ligne de définition", "outer outline as a hatch, named pattern with 1 definition line"],
  ["contour extérieur en hachure, motif nommé avec 3 lignes de définition (tirets rendus en traits continus) ; 1 îlot non porté ; 2 arêtes elliptiques ou splines ignorées",
    "outer outline as a hatch, named pattern with 3 definition lines (dashes rendered as solid lines) ; 1 island not carried ; 2 elliptical or spline edges ignored"],
  [`Serveur injoignable : ${accord(2, "modification gardée", "modifications gardées")} sur cet appareil.`, "Server unreachable: 2 changes kept on this device."],
  [`${accord(1, "objet collé", "objets collés")} (décalé de 1 m).`, "1 object pasted (offset by 1 m)."],
  [`${accord(3, "propriété importée", "propriétés importées")} de a.csv sur ${accord(4, "ligne")} ; ${accord(1, "refusée")}.`, "3 properties imported from a.csv on 4 rows; 1 refused."],
  [`Gommer ${accord(2, "esquisse")} (${accord(1, "verrouillée gardée", "verrouillées gardées")})`, "Erase 2 sketches (1 locked kept)"],
  [`Plancher créé (12.5 m², ${accord(2, "trémie")}, ${accord(1, "écartée")}).`, "Floor created (12.5 m², 2 openings, 1 set aside)."],
  [`De « A » (r1) à « B » (r2) : ${accord(0, "objet ajouté", "objets ajoutés")}, ${accord(1, "modifié")}, ${accord(2, "supprimé")}.`, "From “A” (r1) to “B” (r2): 0 objects added, 1 modified, 2 removed."],
  [`${accord(3, "zone réservée", "zones réservées")} jusqu'à 18:00 : les objets qui y ont un point sont protégés.`, "3 zones reserved until 18:00: objects with a point inside are protected."],
  [`BCF : ${accord(1, "vue 3D importée", "vues 3D importées")} (repère local du projet).`, "BCF: 1 3D view imported (local project frame)."],
  [accord(1, "modification encore en cours d'envoi.", "modifications encore en cours d'envoi."), "1 change still being sent."],
  [accord(0, "document à recalculer après exécution", "documents à recalculer après exécution"), "0 documents to recompute after execution"],
  [`Numéroter ${accord(1, "pièce")}`, "Number 1 room"],
  [`${accord(3, "conflit")} : la version du tronc sera rejouée sur ces objets. Continuer ?`, "3 conflicts: the trunk version will be replayed on these objects. Continue?"],
];

describe("vrais pluriels : Atelier en anglais", () => {
  it.each(CAS_ATELIER)("« %s »", (fr, attendu) => expect(en.traduire(fr)).toBe(attendu));
});
