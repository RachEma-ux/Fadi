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

/** « mot(s) », « mot(es) », « mot(x) », « mot(aux) » ; « … » tient lieu d'une valeur interpolée (« ${mot}(s) »). */
const MOT_S = /[A-Za-zÀ-ÿœŒ…]\((?:s|es|x|aux)\)/;
/** Texte JSX qui suit une valeur : « {mot}(s) ». */
const MOT_S_JSX = /^\((?:s|es|x|aux)\)/;
/** Textes d'un fichier qui écrivent encore « mot(s) », lus sur l'arbre syntaxique : chaînes, gabarits (imbriqués compris, hors code des interpolations) et texte JSX. */
export function textesAvecS(source: string, jsx = true): string[] {
  if (!/\((?:s|es|x|aux)\)/.test(source)) return [];
  const trouves: string[] = [];
  const visite = (n: ts.Node): void => {
    const textes = ts.isStringLiteralLike(n) || ts.isJsxText(n) ? [n.text]
      : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((p) => p.literal.text)] : [];
    const texte = textes.join("…");
    if (MOT_S.test(texte) || (ts.isJsxText(n) && MOT_S_JSX.test(texte))) trouves.push(texte.trim());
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
  }, 60_000);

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
    expect(textesAvecS('const a = "2 matériau(x), 1 local(aux), 3 baie(es)";')).toHaveLength(1);
    expect(textesAvecS("const a = `${n} ${mot}(s)`;")).toHaveLength(1);
    expect(textesAvecS("<b>{n} {mot}(s)</b>")).toHaveLength(1);
    expect(textesAvecS("const a = `${n} ${accord(n, mot)} (${s})`; const b = f(x) + g(s);")).toHaveLength(0);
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
  [`Dossier « Plans » : ${accord(1, "pièce")}, chacune avec sa source.`, "Dossier “Plans”: 1 document, each with its source."],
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

const CAS_COMMANDES: [string, string][] = [
  [`Séquence de ${accord(12, "commande")}`, "Sequence of 12 commands"], [`Essai 1 : ${accord(1, "commande")}`, "Attempt 1: 1 command"],
  [`Script valide : ${accord(2, "commande")} avec les valeurs par défaut.`, "Valid script: 2 commands with the default values."],
  [`Graphe valide : ${accord(3, "nœud")}, ${accord(1, "lien")} ; ${accord(0, "commande")} avec les valeurs par défaut.`, "Valid graph: 3 nodes, 1 link; 0 commands with default values."],
  [`Graphe : ${accord(3, "nœud")}, ${accord(1, "lien")}`, "Graph: 3 nodes, 1 link"],
  [`Graphe « Essai Z » v2 : ${accord(4, "commande")} dont ${accord(1, "génération d'ontologie", "générations d'ontologie")}, ${accord(3, "règle tenue", "règles tenues")}.`, "Graph “Essai Z” v2: 4 commands including 1 ontology generation, 3 rules met."],
  ["Règle du graphe non tenue : portée 6 m — aucune commande proposée.", "Graph rule not met: portée 6 m — no command proposed."],
  [accord(1, "lot en attente dans vos projets accessibles", "lots en attente dans vos projets accessibles"), "1 pending batch in your accessible projects"],
  [accord(2, "lot à traiter", "lots à traiter"), "2 batches to resolve"],
  [`${accord(1, "lot à traiter", "lots à traiter")} (panneau Modifications) avant que tout soit enregistré.`, "1 batch to resolve (Changes panel) before everything is saved."],
  [accord(3, "lot du tronc à reprendre", "lots du tronc à reprendre"), "3 trunk batches to take over"], [accord(1, "lot propre à la variante.", "lots propres à la variante."), "1 batch specific to the variant."],
  [accord(0, "lot à rejouer sur le tronc", "lots à rejouer sur le tronc"), "0 batches to replay on the trunk"], [accord(2, "lot du tronc", "lots du tronc"), "2 trunk batches"],
  [accord(1, "création"), "1 creation"], [accord(0, "suppression"), "0 deletions"], [accord(4, "modification"), "4 changes"],
  [` ; ${accord(2, "lot déjà fusionné", "lots déjà fusionnés")}`, " ; 2 batches already merged"], [` · ${accord(3, "lot")} · `, " · 3 batches · "],
  [`Variante mise à jour depuis le tronc (${accord(2, "lot")}, révision 5).`, "Variant updated from the trunk (2 batches, revision 5)."],
  [`Variante fusionnée dans le tronc (${accord(1, "lot")}, révision 7).`, "Variant merged into the trunk (1 batch, revision 7)."],
  [`${accord(8, "objet importé", "objets importés")} de a.ifc en représentations (${accord(1, "lot")}).`, "8 objects imported from a.ifc as representations (1 batch)."],
  [accord(2, "commande en attente", "commandes en attente"), "2 pending commands"], [` — ${accord(7, "commande")} : `, " — 7 commands: "], [accord(0, "élément touché", "éléments touchés"), "0 elements affected"],
  ["Enregistrement partiel : 1 lot sur 2 enregistré, la suite est refusée. 1 commande non envoyée reste en attente dans le brouillon, sur la dernière révision enregistrée.",
    "Partial save: 1 of 2 batches saved, the rest was refused. 1 unsent command remains pending in the draft, on the last saved revision."],
  ["Enregistrement partiel : 2 lots sur 3 enregistrés, puis une autre révision est devenue la version courante. Les 101 commandes non envoyées restent dans ce brouillon, sur votre dernière révision enregistrée ; recharger la version serveur les perdra.",
    "Partial save: 2 of 3 batches saved, then another revision became the current version. The 101 unsent commands remain in this draft, on your last saved revision; reloading the server version will lose them."],
  [`${accord(1, "commande reportée", "commandes reportées")} sur la nouvelle version courante. Vérifiez le dessin, puis enregistrez.`, "1 command carried over onto the new current version. Check the drawing, then save."],
  ["Éléments modifiés aussi dans la nouvelle version courante : l1, l2. Reporter vos commandes remplacerait ces changements. Reporter quand même ?",
    "Elements also changed in the new current version: l1, l2. Carrying over your commands would replace these changes. Carry over anyway?"],
  ["Hors ligne : 1 enveloppe en attente, conservée sur cet appareil. Elle partira d’elle-même au retour du réseau, avec le même identifiant : rien ne sera enregistré deux fois.",
    "Offline: 1 pending envelope, kept on this device. It will be sent automatically when the network returns, with the same identifier: nothing will be saved twice."],
  [`Comparaison : version « A » (r3) → révision 5 · ${accord(1, "trait retiré", "traits retirés")} en rouge, ${accord(4, "ajouté")} en vert`, "Comparison: version “A” (r3) → revision 5 · 1 stroke removed in red, 4 added in green"],
];

describe("vrais pluriels : commandes, lots, règles, nœuds et liens en anglais", () => {
  it.each(CAS_COMMANDES)("« %s »", (fr, attendu) => expect(en.traduire(fr)).toBe(attendu));
});
