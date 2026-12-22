/**
 * Refus des paquets partagés affichés à l'écran (anglais) : géométrie exacte, lecture de fichiers de
 * la Planche, commandes de l'Atelier, import et lecture de GeoData. Le paquet
 * garde son texte français ; la traduction se fait à l'affichage (`en.json`). Une erreur nouvelle sans anglais fait
 * échouer l'essai. Les noms de champs et de colonnes (`epaisseur`, « libellé ») restent tels qu'ils s'écrivent dans le fichier.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const PAQUETS = join(__dirname, "..", "..", "..", "..", "..", "packages");
const t = new Traducteur(dico);

/** Textes des erreurs levées (`new Erreur…("texte")` ou `new Erreur…("chemin", "texte")`), `${…}` remplacé par 3. */
export function textesErreurs(source: string): string[] {
  const out: string[] = [];
  for (const ligne of source.split("\n")) {
    const debut = ligne.search(/new \w*(?:Erreur|Refuse|Error)\w*\(|\brefuse\(|\bfail\(|\berreur\(res, |\brefus\(\d|\b(?:detail|message|erreur|error): ["`]|\bfail\(\d|\bnew Refus\(/);
    if (debut < 0) continue;
    for (const m of ligne.slice(debut).matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      // `${test ? "a" : "b"}` compte pour sa première branche ; les phrases composées (`${nom} invalide.`, `Image source : …`, nombres accordés) sont contrôlées en entier plus bas.
      if (/^(?:\$\{nom\} invalide|Image source : \$\{err\.message\})\.$|\$\{(?:accord|ARITE|quoi)\b|n'est pas \$\{classe |^\$\{nom\} (?:de 1 000 000 m|non vide attendu|sans espace de bord attendu)|^(?:mur|contrainte) \$\{[^}]*\} : \$\{[^}]*\}$/.test(m[2] ?? "")) continue;
      const lit = (m[1] ?? m[2])!.replace(/\$\{[^{}"?]*(?:"[^"]*")?[^{}"?]*\? "([^"]*)" : "[^"]*"\}/g, "$1").replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, "3");
      // Reste d'un gabarit imbriqué : du code, pas un texte. La phrase entière est contrôlée plus bas.
      if (/^\)\.|^\}|\$\{|^ : \(|^ : ""/.test(lit)) continue;
      if (/[a-zà-ÿ]{3}/i.test(lit) && /\s/.test(lit.trim())) out.push(lit.replace(/\\(["'`])/g, "$1"));
    }
  }
  return out;
}

describe("refus des paquets partagés traduits à l'affichage", () => {
  it.each([
    ["geometry-exact/src/index.ts", 50],
    ["sandbox-planche-model/src/formats-3d.ts", 20],
    ["sandbox-planche-model/src/gltf-lot.ts", 15],
    ["sandbox-planche-model/src/ifc-step.ts", 8],
    ["atelier-model/src/commandes/validation.ts", 100],
    ["atelier-model/src/commandes/transformer.ts", 60],
    ["atelier-model/src/commandes/objets.ts", 10],
    ["atelier-model/src/commandes/planches.ts", 8],
    ["atelier-model/src/automatisation/graphes-validation.ts", 1],
    ["atelier-model/src/automatisation/scripts.ts", 1],
    ["atelier-model/src/automatisation/gabarits.ts", 1],
    ["atelier-model/src/echanges/nuage.ts", 1],
    ["atelier-model/src/esquisse/conversion.ts", 1],
    ["atelier-model/src/ontologies/mechanical/index.ts", 1],
    ["atelier-model/src/ontologies/mep/index.ts", 1],
    ["atelier-model/src/ontologies/structure/index.ts", 1],
    ["atelier-model/src/ontologies/timber/index.ts", 1],
    ["atelier-model/src/ontologies/sheetmetal/index.ts", 1],
    ["atelier-model/src/profils-verticaux.ts", 1],
    ["atelier-model/src/documents/vues.ts", 1],
    ["atelier-model/src/catalogues/csv-source.ts", 1],
    ["atelier-model/src/studio/batiment/composants.ts", 4],
    ["atelier-model/src/studio/blocs/blocs.ts", 4],
    ["atelier-model/src/studio/objets-3d/subdivisions.ts", 4],
    ["atelier-model/src/studio/architecture/validation.ts", 3],
    ["atelier-model/src/studio/architecture/structure.ts", 3],
    ["atelier-model/src/studio/composition/document.ts", 3],
    ["atelier-model/src/studio/contraintes/contraintes.ts", 3],
    ["atelier-model/src/studio/objets-3d/exacts.ts", 3],
    ["atelier-model/src/studio/objets-3d/solides.ts", 3],
    ["atelier-model/src/studio/objets/polyligne.ts", 3],
    ["atelier-model/src/studio/objets/cote-angulaire.ts", 3],
    ["atelier-model/src/studio/objets/cote.ts", 3],
    ["atelier-model/src/studio/commandes/architecture.ts", 3],
    ["atelier-model/src/studio/commandes/batiment.ts", 3],
    ["atelier-model/src/studio/commandes/blocs.ts", 3],
    ["atelier-model/src/studio/commandes/volume-libre.ts", 3],
    ["atelier-model/src/studio/commandes/contraintes.ts", 3],
    ["atelier-model/src/studio/commandes/graphismes.ts", 3],
    ["atelier-model/src/studio/commandes/modification.ts", 3],
    ["atelier-model/src/studio/commandes/division.ts", 3],
    ["atelier-model/src/studio/commandes/scenes.ts", 3],
    ["../apps/api/src/routes/sessions-dessin.ts", 1],
    ["../apps/api/src/routes/studio-preferences.ts", 1],
    ["../apps/api/src/routes/support-grants.ts", 1],
    ["../apps/api/src/routes/temps-reel.ts", 1],
    ["../apps/api/src/lib/studio-observations-bcf.ts", 1],
    ["../apps/api/src/lib/atelier-exact.ts", 1],
    ["../apps/api/src/routes/com.ts", 2],
    ["../apps/api/src/routes/sandbox-planches.ts", 2],
    ["../apps/api/src/routes/sandbox-presentations.ts", 2],
    ["../apps/api/src/routes/participants.ts", 2],
    ["../apps/api/src/routes/analyse-economique-etudes.ts", 2],
    ["../apps/api/src/routes/analyse-economique-publications.ts", 2],
    ["../apps/api/src/routes/project-planning.ts", 2],
    ["../apps/api/src/routes/members.ts", 2],
    ["../apps/api/src/routes/sandbox-references.ts", 2],
    ["atelier-model/src/studio/noyau/validation.ts", 2],
    ["atelier-model/src/studio/import-dxf.ts", 2],
    ["atelier-model/src/studio/import-ifc/step.ts", 2],
    ["atelier-model/src/studio/reperes.ts", 2],
    ["atelier-model/src/studio/vues-coupe.ts", 2],
    ["atelier-model/src/studio/sources/sources.ts", 2],
    ["atelier-model/src/studio/scenes/scenes.ts", 2],
    ["atelier-model/src/studio/graphismes/graphismes.ts", 2],
    ["atelier-model/src/studio/exigences/exigences.ts", 2],
    ["atelier-model/src/studio/exigences/proprietes.ts", 2],
    ["atelier-model/src/studio/dossier-conception.ts", 2],
    ["atelier-model/src/studio/feuille.ts", 2],
    ["atelier-model/src/studio/objets/arc.ts", 2],
    ["atelier-model/src/studio/objets/rectangle.ts", 1],
    ["../apps/api/src/lib/geodata/prix/pipeline.ts", 20],
    ["../apps/api/src/lib/geodata/terrain/distant.ts", 15],
    ["../apps/api/src/lib/geodata/geopackage.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/services.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/traitement.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/stockage.ts", 5],
    ["../apps/api/src/routes/geodata/prix.ts", 5],
    ["../apps/api/src/routes/geodata/jeux-contexte.ts", 5],
    ["../apps/api/src/routes/geodata/terrain.ts", 5],
    ["../apps/api/src/routes/geodata/colorgram.ts", 5],
    ["../apps/api/src/routes/geodata/cartes.ts", 5],
    ["../apps/api/src/lib/reviews-team.ts", 3],
    ["../apps/api/src/lib/reviews-recipient.ts", 3],
    ["../apps/api/src/lib/demandes.ts", 3],
    ["../apps/api/src/lib/studio-fusion.ts", 3],
    ["../apps/api/src/lib/studio-jobs.ts", 3],
    ["../apps/api/src/lib/studio-dossiers.ts", 3],
    ["../apps/api/src/lib/studio-bascule.ts", 3],
    ["../apps/api/src/lib/studio-illustrations.ts", 3],
    ["../apps/api/src/lib/studio-png.ts", 3],
    ["../apps/api/src/lib/sandbox-textures.ts", 3],
    ["../apps/api/src/lib/studio-publication-statuts.ts", 3],
    ["../apps/api/src/lib/studio-commands.ts", 3],
    ["../apps/api/src/lib/com-images.ts", 3],
  ])("%s : chaque erreur levée a sa traduction", (fichier, minimum) => {
    const textes = textesErreurs(readFileSync(join(PAQUETS, fichier), "utf8"));
    expect(textes.length).toBeGreaterThanOrEqual(minimum);
    expect(textes.filter((x) => t.traduire(x) === x)).toEqual([]);
  });

  it.each([
    ["studioDocument.objects[2] : ouverture o1 incompatible avec son mur : empiète sur une jonction d’angle du mur hôte m1 (partie courante du segment 1 : de 0,2 m à 3 m le long de l’axe)", "studioDocument.objects[2]: opening o1 incompatible with its wall: overlaps a corner joint of host wall m1 (straight part of segment 1: from 0.2 m to 3 m along the axis)"],
    ["studioDocument.contraintes[0] : contrainte c9 : cercle c1 : pas de segment", "studioDocument.contraintes[0]: constraint c9: circle c1: has no segment"],
    ["studioDocument.contraintes[0] : contrainte c9 : polyligne p1 : désignez un sommet", "studioDocument.contraintes[0]: constraint c9: polyline p1: choose a vertex"],
    ["studioDocument.contraintes[0] : contrainte c9 : deux segments droits sont attendus", "studioDocument.contraintes[0]: constraint c9: choose two straight segments"],
    ["studioDocument.proprietes[0] : propriété « Feu » : objet introuvable : o1", "studioDocument.proprietes[0]: property “Feu”: object not found: o1"],
    ["connexion k1 (t1:a — t2:b) : systèmes différents (eau / chauffage) ; ports distants de 12 mm", "connection k1 (t1:a — t2:b): different systems (eau / chauffage); ports 12 mm apart"],
    ["operandes[0].extrusion.hauteur : ≥ 0.000001 attendu", "operandes[0].extrusion.hauteur: enter a value ≥ 0.000001"],
    ["angleDeg : ≤ 360 attendu", "angleDeg: enter a value ≤ 360"],
    ["type : opération inconnue : pli", "type: unknown operation: pli"],
    ["solide : plusieurs solides : fusionnez-les d'abord", "solide: several solids: merge them first"],
    ["resultat : résultat vide : aucun solide", "resultat: empty result: no solid"],
    ["ligne 12 (3/2, 5 h) : rayonnement illisible ou négatif", "line 12 (3/2, 5 h): unreadable or negative radiation"],
    ["Matière inconnue : « Bois clair ». Créez-la dans le panneau Matériaux.", "Unknown material: “Bois clair”. Create it in the Materials panel."],
    ["Fusionner deux pièces refusé : catalogue inconnu : bois-1", "Merge two rooms refused: unknown catalogue: bois-1"],
    ["Fusionner deux pièces refusé : mur-12 : échelle d'une ossature refusée (entraxe typé)", "Merge two rooms refused: mur-12: framing cannot be scaled; change its spacing"],
    ["Générer la trame Bloc A refusé : port « a » : système requis (soufflage | reprise) — aucun système n'est supposé", "Generate the grid Bloc A refused: port “a”: choose a system (soufflage | reprise); none is assumed"],
    ["Système EPSG:2056 non pris en charge : EPSG:4326 seulement, aucune reprojection n'est devinée.", "System EPSG:2056 not supported: convert the file to EPSG:4326; no reprojection is guessed."],
    ["Source distante injoignable (délai de 8000 ms dépassé).", "Remote source unreachable (time limit of 8000 ms exceeded). Try again later."],
    ["Source distante injoignable (fetch failed).", "Remote source unreachable (fetch failed)."],
    ["Usage « telechargement » refusé pour Relief 2019.", "Use “telechargement” refused for Relief 2019."],
    ["Usage « telechargement » non qualifié pour Relief 2019.", "Use “telechargement” not qualified for Relief 2019."],
    ...["ouest", "est", "sud", "nord", "lon", "lat", "pas", "min", "max", "équidistance"].map((n) => [`${n} invalide.`, expect.stringMatching(/^Invalid .+: enter /) as unknown as string]),
    ["Droits : 1 membre non repris (compte absent de cette base ou compte qui restaure).", "Rights: 1 member not carried over (account missing from this database, or the restoring account)."],
    ["2 observations bloquantes ni résolues ni dérogées : la publication est refusée.", "2 blocking observations neither resolved nor waived: the publication is refused."],
    ["Image source : bloc IDAT : CRC invalide.", "Source image: block IDAT is damaged (invalid CRC); send the file again."],
    ["walls[0].height : hauteur strictement positive attendue", "walls[0].height: enter a height greater than 0"],
    ["walls[0].axis : angle trop aigu au sommet 2 de l’axe : l’onglet dépasserait 4 fois l’épaisseur (limite d’onglet technique, celle du SVG) ; scindez le mur", "walls[0].axis: angle too sharp at vertex 2 of the axis: the mitre would exceed 4 times the thickness (technical mitre limit, the same as SVG); split the wall"],
    ["contraintes : sur-contrainte : c1 est redondante ou contradictoire avec c2, c3 (aucun degré de liberté propre)", "constraints: over-constrained: c1 is redundant or contradicts c2, c3 (no degree of freedom of its own); remove one of them"],
    ["walls[0].height : hauteur de 1 000 000 m au plus", "walls[0].height : enter a height of 1,000,000 m at most"],
    ["contraintes[0].cibles : 1 ou 2 cibles attendues pour « distance »", "contraintes[0].cibles : choose 1 or 2 targets for “distance”"],
    ["le mur m1 porte 1 ouverture (o1) : supprimez-la d’abord, ou utilisez « Supprimer le mur et ses ouvertures » (cascade explicite)", "wall m1 carries 1 opening (o1): delete it first, or use “Delete the wall and its openings” (explicit cascade)"],
    ["le composant c1 a encore 2 occurrences (a, b) : supprimez-les d’abord, ou choisissez-les avec lui", "component c1 still has 2 instances (a, b): delete them first, or select them with the component"],
    ["commands[0] : apparence introuvable : a1", "commands[0]: appearance not found: a1"],
    ["exigences[0].libelle : libellé non vide attendu", "exigences[0].libelle: enter a label"],
    ["exigences[0].unite : unité sans espace de bord attendu", "exigences[0].unite: remove the space at the start or end of the unit"],
    ["champ « Surface » : valeur de 40 caractères au plus", "field “Surface”: enter a value of 40 characters at most"],
    ["Fusionner deux pièces refusé : l'assemblage a1 contient 2 pièces : indiquer avecPieces = true pour les supprimer avec lui", "Merge two rooms refused: assembly a1 contains 2 parts: set avecPieces = true to delete them as well"],
    ["Approbation refusée : vous avez produit 2 révisions de ce dossier et vous l'avez soumis, et l'auto-contrôle n'est pas autorisé pour votre compte. Demandez à un autre approbateur du projet.", "Approval refused: you produced 2 revisions of this dossier and submitted it, and self-checking is not allowed for your account. Ask another approver of the project."],
    ["p1 n'est pas une armature", "p1 is not reinforcement"],
    ["PDF · Toto (isométrique de tuyauterie, 1:100)", "PDF · Toto (piping isometric, 1:100)"],
    ["Inventaire des pièces source incomplet : rôle absent du dossier (xx).", "Incomplete inventory of source files: role missing from the dossier (xx)."],
    ["Emprise couverte invalide : géométrie vide.", "Invalid covered area: its geometry is empty."],
    ["ligne 3 : intitulé requis (120 caractères au plus)", "row 3: enter a title (120 characters at most)"],
    ["nom : requis pour un contact sans compte ; téléphone professionnel : chiffres, espaces et + ( ) . - seulement", "name: required for a contact without an account ; work phone: use only digits, spaces and + ( ) . -"],
    ["statut inconnu : zz ; période : la fin précède le début", "unknown status: zz ; period: the end is before the start; change one of the two dates"],
    ["L'accès d'un destinataire externe dure au plus 90 jours.", "Access for an external recipient lasts 90 days at most."],
    ["Le paquet de revue « Zorg » (version 2) vous est partagé.", "The review package “Zorg” (version 2) has been shared with you."],
    ["Votre constat « Zorg » est rouvert.", "Your finding “Zorg” has been reopened."],
    ["Zed a répondu au constat « Zorg » : « Blip »", "Zed replied to the finding “Zorg”: “Blip”"],
    ["a@b.ch a créé une demande de précision à partir de ce message", "a@b.ch created a clarification request from this message"],
    ["a@b.ch (administrateur) a ouvert P1 — Zorg avec l'accès support que vous avez accordé (lecture seule).", "a@b.ch (administrator) opened P1 — Zorg with the support access you granted (read-only)."],
    ["a@b.ch vous a mentionné dans « Zorg » (P1) — urgent — accusé de réception demandé : « Blip »", "a@b.ch mentioned you in “Zorg” (P1) — urgent — acknowledgement requested: “Blip”"],
    ["Échéance : une date AAAA-MM-JJ, ou aucune.", "Due date: enter a date as YYYY-MM-DD, or leave it empty."],
    ["saisi depuis la notice de l'appareil, le 22.12.2026", "entered from the device's manual, on 22.12.2026"],
    ["Zorg : règle « Blip » non évaluable : cycle d'expressions : a → b", "Zorg: rule “Blip” cannot be evaluated: its expressions refer to each other in a loop: a → b"],
    ["Zorg : règle « Blip » non évaluable : L : résultat non fini (division par zéro ?)", "Zorg: rule “Blip” cannot be evaluated: L: the result is not finite (division by zero?)"],
    ["liaison l1 : une pièce a disparu — à réparer", "joint l1: a part no longer exists — to be repaired"],
    ["armature s1 : l'hôte h1 a disparu — à réparer", "reinforcement s1: its host h1 no longer exists — to be repaired"],
    ["Source « Zorg » : la classification « interne » n’est pas admise au transfert.", "Source “Zorg”: the classification “interne” may not be transferred."],
    ["largeur de section : valeur strictement positive attendue", "section width: enter a value greater than 0"],
    ["Fiche de source invalide : droit « export » absent ou illisible", "Invalid source sheet: the right “export” is missing or cannot be read"],
    ["Fiche de source invalide : schéma attendu : fadi-connecteur/1", "Invalid source sheet: the schema must be fadi-connecteur/1"],
    ["Lue à l'emprise par mailles de 0,01° (base OpenStreetMap de chaque maille). © OSM.", "Read over the extent in 0.01° cells (OpenStreetMap base of each cell). © OSM."],
    ["Requête distante de 5000 octets : au-delà de 4000 par requête.", "Remote request of 5000 bytes: above 4000 per request."],
    ["Rendre coplanaire : 1 sommet déplacé (3 mm au plus) vers le plan horizontal. Entrée : appliquer.", "Make coplanar: 1 vertex moved (3 mm at most) to the horizontal plane. Enter: apply."],
    ["HEA 200 : hauteur_mm absente du catalogue (non évaluée)", "HEA 200: hauteur_mm is missing from the catalogue (not evaluated)"],
    ["Lecture distante en échec (Mosaïque de 9000000 cellules : au-delà de 4000000.).", "Remote reading failed (mosaic of 9000000 cells: above 4000000)."],
    ["Erreur de l'outil : Étape 2 absente du catalogue pour zz", "Tool error: step 2 missing from the catalogue for zz"],
    ["Présentation illisible : glb : en-tête absent", "The presentation cannot be read: glb: the header is missing"],
    ["archive BCF : entrée décompressée au-delà de la borne (50000000 octets)", "BCF archive: an unpacked entry is over the limit (50000000 bytes)"],
    ["OSM_OVERPASS_CONTACT invalide : adresse https publique de l'application attendue, sans adresse électronique.", "Invalid OSM_OVERPASS_CONTACT: give the public https address of the application, without an email address."],
    ["Angle a5 (deux côtés) périphérique chantier", "Fillet a5 (both sides) all around, field weld"],
    ["ligne 3 : objet attendu", "row 3: the row cannot be read; enter it again"],
    ["ligne 3 : rôle métier de 120 caractères au plus", "row 3: enter a business role of 120 characters at most"],
    ["ligne 3 : responsabilités inconnues", "row 3: unknown responsibilities; choose them from the list"],
    ["ligne 3 : responsabilité en double", "row 3: the same responsibility appears twice; remove one"],
    ["ligne 3 : rôles proposés inconnus", "row 3: unknown proposed roles; choose them from the list"],
    ["ligne 3 : groupe invalide", "row 3: invalid group; choose another one"],
    ["Poteau refusé : ligne 3 : désignation absente", "Column refused: row 3: the designation is missing"],
  ])("phrase entière : %s", (fr, en) => {
    expect(t.traduire(fr)).toEqual(en);
  });

  it("en.json : aucune clé en double, chaque clé suivie de son texte", () => {
    const cles = [...readFileSync(join(__dirname, "en.json"), "utf8").matchAll(/"(?:[^"\\]|\\.)*"/g)].map((m) => m[0]).filter((_, i) => i % 2 === 0);
    const vues = new Set<string>();
    const doubles = cles.filter((c) => vues.size === vues.add(c).size);
    expect(doubles).toEqual([]);
    expect(cles.length).toBe(Object.keys(dico).length);
  });
});
