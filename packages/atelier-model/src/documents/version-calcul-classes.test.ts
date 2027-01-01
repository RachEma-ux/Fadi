/**
 * Second relevé de la version du calcul (PLA-064, CPT-086) : une occurrence de chaque classe dessinée. Le premier
 * (`version-calcul.test.ts`) porte murs, porte, fenêtre et dalle ; il ne voyait pas changer le dessin d'un escalier,
 * d'un réseau ou d'une annotation. Même règle : si cet essai rougit, le résultat du calcul a changé ; changer la version
 * dans `version-calcul.ts`, puis ajouter ici une ligne. Ne jamais réécrire les octets d'une version déjà en ligne.
 *
 * Modèle d'essai synthétique (aucune donnée de projet) : chaque valeur est un paramètre du dessin d'essai, rien d'autre.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { exporterIfc } from "../echanges/ifc.js";
import { modeleVide, type ModeleAtelier, type OccurrenceQuelconque } from "../modele.js";
import { CLASSES, type Classe } from "../ontologie.js";
import { detailsTrousDalles } from "../quantites.js";
import { deg, m, pt } from "../unites.js";
import { dxfVue } from "./rendu-dxf.js";
import { pdfVue } from "./rendu-pdf.js";
import { svgVue } from "./rendu-svg.js";
import { empreinteQuantites, rapportQuantitesHtml } from "./tableaux.js";
import { VERSION_CALCUL_DESSINS, VERSION_CALCUL_IFC, VERSION_CALCUL_QUANTITES } from "./version-calcul.js";
import { genererVueDefinition } from "./vues.js";

const N = { niveauId: "n0" };
const P3 = (x: number, y: number, z: number) => ({ x, y, z });
const rect = (x: number, y: number, l: number, h = l) => [pt(x, y), pt(x + l, y), pt(x + l, y + h), pt(x, y + h)];
const CUBE = {
  positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
  indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
};
const cube = (dx: number, dy: number, dz = 0) => ({ ...CUBE, positions: CUBE.positions.map((v, i) => v + [dx, dy, dz][i % 3]!) });
const PROFIL = { forme: "I", largeur: m(0.1), hauteur: m(0.2), epaisseur: m(0.006), epaisseurAile: m(0.009) };
const TUBE = { forme: "circulaire", diametre: m(0.0603), epaisseur: m(0.0029) };
const BOIS = { largeur: m(0.045), hauteur: m(0.145) };

const COMMANDES: Commande[] = [
  { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "niveau.creer", params: { id: "n1", nom: "Étage", elevation: 3, hauteur: 3 } },
  { type: "niveau.creer", params: { id: "n2", nom: "Toit", elevation: 6, hauteur: 3 } },
  ...["mechanical", "structure", "timber", "sheetmetal", "mep"].map((nom) => ({ type: "ontologie.activer", params: { nom } })),
  // Architecture, rangée y = 0.
  { type: "mur.tracer", params: { id: "mur", ...N, a: pt(0, 0), b: pt(8, 0), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "ouverture.poser", params: { id: "porte", classe: "porte", murHoteId: "mur", position: 0.15, largeur: m(1), hauteur: m(2.1), ouvrant: { charniere: "debut", cote: "droite" } } },
  { type: "ouverture.poser", params: { id: "fenetre", classe: "fenetre", murHoteId: "mur", position: 0.45, largeur: m(1.2), hauteur: m(1.2), allege: m(0.9) } },
  { type: "ouverture.poser", params: { id: "ouverture", classe: "ouverture", murHoteId: "mur", position: 0.8, largeur: m(1), hauteur: m(2.1) } },
  { type: "piece.creer", params: { id: "piece", ...N, contour: rect(0, 0.2, 3), trous: [], nom: "Pièce", code: "P1" } },
  { type: "zone.creer", params: { id: "zone", ...N, contour: rect(0, 0.2, 3), trous: [], nom: "Zone" } },
  { type: "espace.creer", params: { id: "espace", niveauId: "n0", nom: "Gaine", niveauHautId: "n2", polygones: [{ contour: rect(4, 0.1, 2), trous: [] }] } },
  { type: "poteau.creer", params: { id: "poteau", ...N, point: pt(7, 2), formeId: "rectangle", largeur: m(0.3), profondeur: m(0.4), hauteur: m(3) } },
  { type: "dalle.creer", params: { id: "dalle", niveauId: "n1", contour: rect(3.5, -0.5, 3), trous: [rect(4, 0.1, 2)], epaisseur: m(0.2) } },
  { type: "toiture.creer", params: { id: "toiture", ...N, contour: rect(10, 0, 4), trous: [], type: "bipente", epaisseur: m(0.2), pente: deg(30), decalageBase: m(2.7) } },
  { type: "plafond.creer", params: { id: "plafond", ...N, contour: rect(16, 0, 3), trous: [], hauteur: m(2.5), epaisseur: m(0.05) } },
  { type: "coque.creer", params: { id: "coque", ...N, contour: rect(20, 0, 4), trous: [], fleche: m(1), epaisseur: m(0.1) } },
  { type: "murRideau.creer", params: { id: "mur-rideau", ...N, a: pt(26, 0), b: pt(29, 0), hauteur: m(3), entraxeMontants: m(1.5), entraxeTraverses: m(1.5), largeurProfil: m(0.05), profondeurProfil: m(0.1), epaisseurVitrage: m(0.028) } },
  { type: "gardeCorps.creer", params: { id: "garde-corps", ...N, points: [pt(26, 2), pt(29, 2), pt(29, 3)], hauteur: m(1.1), epaisseur: m(0.05), remplissage: "barreaudage" } },
  // Circulations, rangée y = 6 : escalier droit, en plan seulement, à deux volées, hélicoïdal et balancé.
  { type: "escalier.creer", params: { id: "escalier", ...N, niveauDepartId: "n0", a: pt(0, 6.5), b: pt(4, 6.5), largeur: m(1), hauteurAFranchir: m(3), contremarches: 17, marches: 16 } },
  { type: "escalier.creer", params: { id: "escalier-plan", ...N, niveauDepartId: "n0", a: pt(0, 8.5), b: pt(4, 8.5), largeur: m(1), hauteurAFranchir: m(3), contremarches: 17, referencePlanSeulement: true } },
  { type: "escalier.volees", params: { ...N, points: [pt(6, 6.5), pt(10, 6.5), pt(10, 9.5)], largeur: m(1), hauteurAFranchir: m(3), contremarches: 18, epaisseurPalier: m(0.2) } },
  { type: "escalier.helicoidal", params: { ...N, centre: pt(13, 7.5), rayonInterieur: m(0.1), rayonExterieur: m(1), angleDepart: 0, balayage: 270, hauteurAFranchir: m(2.88), contremarches: 16, epaisseurMarche: m(0.05) } },
  { type: "escalier.balance", params: { ...N, points: [pt(16, 6.5), pt(19, 6.5), pt(19, 9.5)], largeur: m(1), hauteurAFranchir: m(2.8), contremarches: 14, epaisseurMarche: m(0.05), ligneFoulee: m(0.5), marchesBalancees: 4 } },
  { type: "rampe.creer", params: { id: "rampe", ...N, a: pt(21, 7), b: pt(26, 7), largeur: m(1.4), hauteurAFranchir: m(0.5), epaisseur: m(0.15) } },
  { type: "echelle.creer", params: { id: "echelle", ...N, a: pt(28, 6), b: pt(28, 7), hauteur: m(4), largeur: m(0.5), entraxeBarreaux: m(0.3), crinolineDepuis: m(2.2) } },
  // Formes, rangée y = 12.
  { type: "solide.extruder", params: { id: "solide", ...N, contour: rect(0, 12, 1.5, 1), trous: [], hauteur: m(1) } },
  { type: "surfaceLibre.creer", params: { id: "surface-libre", ...N, nom: "Forme", sommets: [P3(3, 12, 0), P3(5, 12, 0), P3(5, 14, 0), P3(3, 14, 0), P3(4, 13, 2)], faces: [[0, 1, 2, 3], [0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]], niveaux: 1, ferme: true } },
  { type: "objetImporte.creer", params: { id: "objet-importe", ...N, ifcClasse: "IfcFurniture", globalId: "0000000000000000000001", nom: "Importé", maillage: cube(7, 12) } },
  { type: "solideExact.creer", params: { id: "solide-exact", ...N, nom: "Exact", brep: "QlJFUA==", moteur: "occt-wasm", versionMoteur: "5.6.1", empreinteBrep: "0123456789abcdef", maillage: CUBE, volume: 1, aire: 6, faces: 6, position: pt(10, 12), operation: { type: "extrusion", sources: [], libelle: "Extrusion" } } },
  { type: "assemblage.creer", params: { id: "assemblage", ...N, nom: "Assemblage", position: pt(13, 12) } },
  { type: "pieceMecanique.creer", params: { id: "piece-mecanique", sourceId: "solide-exact", assemblageId: "assemblage", fixe: true } },
  { type: "pieceMecanique.creer", params: { id: "piece-mecanique-2", sourceId: "solide-exact", assemblageId: "assemblage", pose: { x: 0, y: 0, z: 1 } } },
  { type: "liaison.creer", params: { id: "liaison", type: "encastrement", a: "piece-mecanique", b: "piece-mecanique-2", pa: P3(0, 0, 1), pb: P3(0, 0, 0) } },
  { type: "terrain.creer", params: { id: "terrain", ...N, points: [P3(16, 12, 0), P3(20, 12, 0.5), P3(20, 16, 1), P3(16, 16, 0.2)], source: "essai" } },
  { type: "installationChantier.creer", params: { id: "installation-chantier", ...N, nom: "Dépôt", type: "base-vie", contour: rect(22, 12, 3), trous: [], hauteur: m(2.5) } },
  { type: "bloc.definir", params: { id: "bloc", nom: "Bloc", cibles: ["solide"], pointDeBase: pt(0, 12) } },
  { type: "bloc.placer", params: { id: "bloc-occurrence", definitionId: "bloc", ...N, position: pt(27, 12) } },
  { type: "reservation.creer", params: { id: "reservation", ...N, contour: rect(6.6, -0.2, 0.4), trous: [], hoteId: "mur", z: 1, hauteur: m(0.4), statut: "accordee" } },
  // Structure, bois et tôlerie, rangée y = 18.
  { type: "poutre.creer", params: { id: "poutre", ...N, nom: "Poutre", a: pt(0, 18), b: pt(4, 18), za: 2.8, section: PROFIL, materiau: "acier" } },
  { type: "poutre.creer", params: { id: "poutre-2", ...N, nom: "Poutre 2", a: pt(4, 18), b: pt(4, 21), za: 2.8, section: PROFIL, materiau: "acier" } },
  { type: "plaque.creer", params: { id: "plaque", ...N, nom: "Plaque", contour: rect(6, 18, 1), trous: [], epaisseur: m(0.2), z: 1, materiau: "beton" } },
  { type: "armature.creer", params: { id: "armature", ...N, nom: "Cadre", hoteId: "plaque", forme: "cadre", diametre: m(0.01), points: rect(6.1, 18.1, 0.8), z: 1.05, nombre: 2, espacement: m(0.1) } },
  { type: "assemblageStructurel.creer", params: { id: "assemblage-structurel", ...N, type: "platine-about", elements: ["poutre", "poutre-2"], position: pt(3.9, 18), z: 2.8, angle: deg(0), platine: { largeur: m(0.2), hauteur: m(0.3), epaisseur: m(0.015) }, boulons: { rangees: 3, parRangee: 2, diametre: m(0.016), entraxe: m(0.07), longueur: m(0.06) } } },
  { type: "soudure.creer", params: { id: "soudure", type: "angle", a: "poutre", b: "poutre-2", gorge: m(0.005), longueur: m(0.1), position: pt(4, 18), z: 2.8 } },
  { type: "coulage.creer", params: { id: "coulage", ...N, nom: "Coulage", elements: ["plaque"] } },
  { type: "trame.creer", params: { id: "trame", ...N, nom: "Trame", origine: pt(0, 18), files: [{ nom: "A", position: 0 }, { nom: "B", position: 4 }], rangs: [{ nom: "1", position: 0 }, { nom: "2", position: 3 }] } },
  { type: "elementBois.creer", params: { id: "element-bois", ...N, role: "poutre", a: pt(9, 18), b: pt(12, 18), za: 2.5, zb: 2.5, section: BOIS } },
  { type: "elementBois.creer", params: { id: "element-bois-2", ...N, role: "poutre", a: pt(9, 18), b: pt(9, 20), za: 2.5, zb: 2.5, section: BOIS } },
  { type: "assemblageBois.creer", params: { id: "assemblage-bois", type: "tenon-mortaise", a: "element-bois", b: "element-bois-2", position: pt(9, 18), z: 2.5 } },
  { type: "panneauClt.creer", params: { id: "panneau-clt", ...N, pose: "plancher", contour: rect(14, 18, 2), z: 1, epaisseur: m(0.14), couches: 5 } },
  { type: "mur.tracer", params: { id: "mur-ossature", ...N, a: pt(18, 18), b: pt(21, 18), epaisseur: m(0.2), hauteur: m(2.6) } },
  { type: "ossature.creer", params: { id: "ossature", nom: "Ossature", genre: "mur", hoteId: "mur-ossature", entraxe: m(0.6), sectionMontant: BOIS } },
  { type: "tole.creer", params: { id: "tole", ...N, nom: "Tôle", position: pt(24, 18), longueur: m(0.8), largeur: m(0.6), epaisseur: m(0.01), rayonInterieur: m(0.01), plis: [{ bord: "x1", angle: deg(90), longueur: m(0.2) }] } },
  // Réseaux, rangée y = 24.
  { type: "segmentReseau.creer", params: { id: "segment-reseau", ...N, nom: "Tuyau", repere: "T-1", systeme: "tuyau", sommets: [P3(0, 24, 1), P3(4, 24, 1)], section: TUBE } },
  { type: "raccordReseau.creer", params: { id: "raccord-reseau", ...N, type: "reduction", systeme: "tuyau", position: pt(6, 24), z: 1, section: TUBE, ports: [{ id: "1", dx: -0.05, section: TUBE }, { id: "2", dx: 0.05, section: TUBE }] } },
  { type: "vanne.creer", params: { id: "vanne", ...N, nom: "Vanne", repere: "V-1", type: "arret", position: pt(8, 24), z: 1, section: TUBE, longueur: m(0.2) } },
  { type: "equipementReseau.creer", params: { id: "equipement-reseau", ...N, nom: "Pompe", type: "pompe", categorie: "mouvement", position: pt(10, 24), z: 0.5, longueur: m(0.6), largeur: m(0.4), hauteur: m(0.6), ports: [{ id: "e", dx: -0.3, dy: 0, dz: 0.3, sens: "entree", section: TUBE, systeme: "tuyau" }] } },
  { type: "supportReseau.creer", params: { id: "support-reseau", porteId: "segment-reseau", type: "console", position: pt(2, 24), z: 0.8, longueur: m(0.5) } },
  // Dessin et annotations, rangée y = 28 ; une esquisse par forme.
  { type: "esquisse.polyligne", params: { id: "esquisse", ...N, points: [pt(0, 28), pt(1, 28), pt(1, 29)] } },
  { type: "esquisse.rectangle", params: { id: "esquisse-rectangle", ...N, points: [pt(2, 28), pt(3, 29)] } },
  { type: "esquisse.cercle", params: { id: "esquisse-cercle", ...N, centre: pt(4.5, 28.5), rayon: m(0.5) } },
  { type: "esquisse.arc", params: { id: "esquisse-arc", ...N, centre: pt(6.5, 28.5), rayon: m(0.5), angleDebut: deg(0), angleFin: deg(120) } },
  { type: "esquisse.ellipse", params: { id: "esquisse-ellipse", ...N, centre: pt(8.5, 28.5), rayon: m(0.8), rayonB: m(0.4), rotation: deg(20) } },
  { type: "esquisse.spline", params: { id: "esquisse-spline", ...N, points: [pt(10, 28), pt(11, 29), pt(12, 28)] } },
  { type: "esquisse.hachure", params: { id: "esquisse-hachure", ...N, points: rect(13, 28, 1), motif: "beton" } },
  { type: "referencePlan.creer", params: { id: "reference-plan", ...N, contour: rect(15, 28, 2, 1), source: "essai", nom: "Fond" } },
  { type: "nuageDePoints.creer", params: { id: "nuage-de-points", ...N, nom: "Relevé", source: "essai.xyz", format: "xyz", nombrePoints: 3, pas: 1, points: [P3(18, 28, 1), P3(18.5, 28.5, 1), P3(19, 28, 1)], origine: { x: 0, y: 0, z: 0 } } },
  { type: "cotation.creer", params: { id: "cotation", ...N, a: pt(20, 28), b: pt(23, 28), decalage: m(0.5) } },
  { type: "texte.creer", params: { id: "texte", ...N, position: pt(24, 28), texte: "Texte" } },
  { type: "etiquette.creer", params: { id: "etiquette", ...N, position: pt(1.5, 4), objetId: "piece" } },
  { type: "annotationFabrication.creer", params: { id: "annotation-fabrication", ...N, type: "soudure", cordon: "angle", taille: m(0.005), longueur: m(0.1), position: pt(26, 28), attache: pt(26, 29), z: 1.2 } },
  // Vues : toutes les classes passent par au moins l'une d'elles.
  { type: "vue.creer", params: { id: "plan", type: "plan", titre: "Plan", echelle: 100, ...N } },
  { type: "vue.creer", params: { id: "plan-etage", type: "plan", titre: "Étage", echelle: 100, niveauId: "n1" } },
  { type: "vue.creer", params: { id: "masse", type: "masse", titre: "Masse", echelle: 200 } },
  { type: "vue.creer", params: { id: "detail", type: "detail", titre: "Détail", echelle: 20, ...N, cadreMin: pt(-1, 6), cadreMax: pt(5, 9) } },
  { type: "vue.creer", params: { id: "coupe", type: "coupe", titre: "Coupe", echelle: 100, ligneA: pt(-1, 6.6), ligneB: pt(30, 6.6) } },
  { type: "vue.creer", params: { id: "facade", type: "facade", titre: "Façade", echelle: 100, orientation: "sud" } },
  { type: "vue.creer", params: { id: "axonometrie", type: "axonometrie", titre: "Axonométrie", echelle: 100, azimut: deg(40), inclinaison: deg(35) } },
  { type: "vue.creer", params: { id: "isometrique", type: "isometrique", titre: "Isométrique", echelle: 50 } },
];
const VUES = ["plan", "plan-etage", "masse", "detail", "coupe", "facade", "axonometrie", "isometrique"] as const;
const lot = (etat: ModeleAtelier, requestId: string, commands: Commande[]) => appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands }).etat;
const SANS_NOYAU = lot(modeleVide(), "e77", COMMANDES);
const ETAT = lot(SANS_NOYAU, "e77-noyau", [{ type: "noyau.ascenseur.enregistrer", params: { nom: "Noyau", gaineId: "espace", murIds: ["mur"], tremies: [{ dalleId: "dalle", empreinteContour: detailsTrousDalles(SANS_NOYAU)[0]!.trous[0]!.empreinteContour }] } }]);
const PROJET = { nom: "Essai", code: "ESSAI" };
const sha = (...octets: (string | Uint8Array)[]) => {
  const h = createHash("sha256");
  for (const o of octets) h.update(o);
  return h.digest("hex").slice(0, 32);
};

/** Classes sans aucun trait à elles dans une vue, avec la raison ; toute autre classe doit être dessinée ci-dessus. */
const SANS_TRAIT: Partial<Record<Classe, string>> = {
  "noyau:ascenseur": "lien vers la gaine, les murs et les trémies",
  assemblage: "repère de ses pièces mécaniques, seules dessinées",
  liaison: "relation entre deux pièces",
  coulage: "groupe d'éléments",
  soudure: "portée par les éléments qu'elle relie ; son symbole est une annotation de fabrication",
  trame: "aide au placement",
  reservation: "accord de passage lu par la coordination",
  zone: "groupe de pièces",
};

const occurrences = (): OccurrenceQuelconque[] => Object.values(ETAT.objets) as OccurrenceQuelconque[];
/** Classes qui ont au moins un trait à leur nom dans une vue du relevé. */
function classesDessinees(): Set<Classe> {
  const out = new Set<Classe>();
  for (const id of VUES) for (const p of genererVueDefinition(ETAT, id)!.primitives) if (p.objetId && ETAT.objets[p.objetId]) out.add(ETAT.objets[p.objetId]!.classe);
  return out;
}

const dessins = () => Object.fromEntries(VUES.map((id) => {
  const v = genererVueDefinition(ETAT, id)!;
  return [id, sha(svgVue(v, 1), pdfVue(v, 1), dxfVue(v, 1, null))];
}));
const ifc = () => sha(exporterIfc(ETAT, { projet: { id: "essai", ...PROJET }, revision: 1, horodatage: "2026-01-01T00:00:00" }).contenu);

/** Octets figés par version du calcul : une ligne par version, jamais réécrite. */
const DESSINS: Record<string, Record<string, string>> = { "1": {
  plan: "21fec4b648f185aade318f8c7a7e7aca",
  "plan-etage": "9fbf0be505627bea9092c9cb85ea602f",
  masse: "d92c768ee92783f9e5baf20fdca3b425",
  detail: "054cc9735e713c286093a714dd6466cf",
  coupe: "a50e97b739ccd85883581fa102539bc0",
  facade: "33f7d9e034fce6a5b45cfc2ae47cab5d",
  axonometrie: "a7af4db19916b05c9e4073d2093dd3bc",
  isometrique: "85777013788a226ca9f6296e1ce7a284",
},
// Un mur dessiné porte le vide de toutes ses baies, même non dessinées : coupe, façade et axonométrie changent. Les autres
// vues gardent leur dessin : seule change leur empreinte, écrite dans le document, qui nomme la version.
"2": {
  plan: "07794bf75a32e6e118c8b03808335e93",
  "plan-etage": "86b253234f085f157df77fd40b26be01",
  masse: "9a282b9f83cd41667387c39a93c1e911",
  detail: "cd6cee75c4764c1d3dbc4eeed3e25409",
  coupe: "be6adb6a489c1a4aace1d0979ea00b3f",
  facade: "ea783e727937e59338381d63b2f259bf",
  axonometrie: "8423bc72c0aff05efaf4ed0660fe47ee",
  isometrique: "154746ecef7a72d969af2a06c7185665",
},
// Les côtés des corps extrudés sont tournés vers l'extérieur : l'axonométrie change. Les autres vues ne changent que d'empreinte.
"3": {
  plan: "5e8aea1dffb97fc76a4184fb2a540248",
  "plan-etage": "9e7d912966101676f24ba17044f7852f",
  masse: "e14253f354f24f4bb3c444f7d0d1705d",
  detail: "7abc626b91fae19c9385d777617c7f90",
  coupe: "b86b39bbf5c79bfc603d7f63b9f11a95",
  facade: "7114509b14aa1fcb428c126eb7e13304",
  axonometrie: "b3cd1e2281396863ca8619568a8183b3",
  isometrique: "59b64d21d7202922970a34ac14a94b3e",
} };
// 2 : renvoi de plan omis, côtés tournés vers l'extérieur.
const IFC: Record<string, string> = { "1": "4e39692596825f9d93c15d8eca897af8", "2": "faa07d595e181a4c8322d01ab806357f" };
// L'empreinte couvre aussi les trous de dalle et les noyaux rendus par le rapport ; les octets du rapport n'ont pas changé.
const QUANTITES: Record<string, { rapport: string; empreinte: string }> = { "1": { rapport: "c4b2afb94eb0942127f6557cf31c8874", empreinte: "707310aa77c7b8d3" },
  // Même modèle, mêmes lignes ; l'empreinte, écrite dans le rapport, nomme la version.
  "2": { rapport: "d7c398685833d37b68d29f46b75012f3", empreinte: "bb33991a0323004f" } };

describe("version du calcul des documents, second relevé : une occurrence de chaque classe", () => {
  afterEach(() => { vi.doUnmock("./version-calcul.js"); vi.resetModules(); });

  it("chaque classe du modèle a une occurrence dans le relevé", () => {
    const presentes = new Set(occurrences().map((o) => o.classe));
    expect((Object.keys(CLASSES) as Classe[]).filter((c) => !presentes.has(c)), "classes sans occurrence : les ajouter au modèle d'essai").toEqual([]);
  });

  it("chaque classe est dessinée dans une vue, sauf celles qui n'ont pas de trait", () => {
    const vues = classesDessinees();
    expect((Object.keys(CLASSES) as Classe[]).filter((c) => !vues.has(c)).sort()).toEqual(Object.keys(SANS_TRAIT).sort());
  });

  it("dessins : les octets sont ceux de la version annoncée ; s'ils changent, changer VERSION_CALCUL_DESSINS", () => {
    expect(dessins()).toEqual(DESSINS[VERSION_CALCUL_DESSINS]);
  });

  it("maquette IFC : les octets sont ceux de la version annoncée ; s'ils changent, changer VERSION_CALCUL_IFC", () => {
    expect(ifc()).toBe(IFC[VERSION_CALCUL_IFC]);
  });

  it("rapport des quantités : les octets sont ceux de la version annoncée ; s'ils changent, changer VERSION_CALCUL_QUANTITES", () => {
    expect({ rapport: sha(rapportQuantitesHtml(ETAT, PROJET, 1)), empreinte: empreinteQuantites(ETAT) }).toEqual(QUANTITES[VERSION_CALCUL_QUANTITES]);
  });

  it("calcul des quantités changé : le même modèle donne une autre empreinte, au catalogue et dans le rapport", async () => {
    const empreinteEcrite = (html: string) => /empreinte ([0-9a-f]+)\./.exec(html)?.[1];
    const avant = { catalogue: empreinteQuantites(ETAT), rapport: empreinteEcrite(rapportQuantitesHtml(ETAT, PROJET, 1)) };
    expect(avant.rapport).toBeDefined();
    vi.resetModules();
    vi.doMock("./version-calcul.js", async (reel) => ({ ...(await reel<typeof import("./version-calcul.js")>()), VERSION_CALCUL_QUANTITES: "suivante" }));
    const t = await import("./tableaux.js");
    expect(t.empreinteQuantites(ETAT)).not.toBe(avant.catalogue);
    expect(empreinteEcrite(t.rapportQuantitesHtml(ETAT, PROJET, 1))).not.toBe(avant.rapport);
  });
});
