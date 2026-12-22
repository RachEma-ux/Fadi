// Vrais pluriels : aucun « mot(s) » affiché. Le nombre s'accorde (accord, @parcours/atelier-model) : 0 et 1 au singulier
// en français ; en anglais, 1 au singulier, 0 et le reste au pluriel (clés « 0 … », « 1 … », « {0} … » de en.json).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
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

/** Retire les interpolations `${…}` d'un gabarit (accolades imbriquées comprises). */
function sansInterpolations(t: string): string {
  let sortie = "", profondeur = 0;
  for (let i = 0; i < t.length; i++) {
    if (profondeur === 0 && t[i] === "$" && t[i + 1] === "{") { profondeur = 1; i++; continue; }
    if (profondeur > 0) { if (t[i] === "{") profondeur++; else if (t[i] === "}") profondeur--; continue; }
    sortie += t[i];
  }
  return sortie;
}

const MOT_S = /[A-Za-zÀ-ÿœ]\((?:s|es)\)|au\(x\)/;
/** Textes d'un fichier qui écrivent encore « mot(s) » : chaînes, gabarits (hors interpolations) et texte JSX. */
export function textesAvecS(source: string): string[] {
  const s = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
  const trouves: string[] = [];
  for (const m of s.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)) {
    const t = m[0].startsWith("`") ? sansInterpolations(m[0]) : m[0];
    if (MOT_S.test(t)) trouves.push(t);
  }
  const sansChaines = s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  for (const m of sansChaines.matchAll(/[>}]([^<>{}=;]*?(?:[A-Za-zÀ-ÿœ]\((?:s|es)\)|au\(x\))[^<>{}=;]*)[<{]/g)) trouves.push(m[1]!.trim());
  return trouves;
}

function releve(): Record<string, number> {
  const comptes: Record<string, number> = {};
  for (const d of DOSSIERS) for (const f of fichiers(join(RACINE, d))) {
    const n = textesAvecS(readFileSync(f, "utf8")).length;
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
  });

  it("chaque exception a son motif", () => {
    for (const e of Object.values(EXCEPTIONS_PLURIELS)) expect(e.motif.length).toBeGreaterThan(10);
  });

  it("le relevé voit les trois formes (chaîne, gabarit, texte JSX) et ignore le code", () => {
    expect(textesAvecS('const a = "2 objet(s)";')).toHaveLength(1);
    expect(textesAvecS("const a = `${n} face(s) ${f(s)}`;")).toHaveLength(1);
    expect(textesAvecS("<p>{n} commande(s) : <code/></p>")).toHaveLength(1);
    expect(textesAvecS("const b = `${e(s)}/x`; if (!objet(s) || texte(s)) return [];")).toHaveLength(0);
    expect(textesAvecS("// 3 objet(s)\n/* 2 face(s) */")).toHaveLength(0);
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
  [`${accord(5, "objet natif", "objets natifs")} à ajouter : ${accord(2, "mur")}, ${accord(1, "ouverture")} dont ${accord(1, "porte")} et ${accord(0, "fenêtre")}, ${accord(1, "dalle")}, ${accord(0, "prisme libre", "prismes libres")}.`,
    "5 native objects to add: 2 walls, 1 opening including 1 door and 0 windows, 1 slab, 0 free prisms."],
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
