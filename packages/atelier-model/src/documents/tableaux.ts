/**
 * Tableaux et rapport de quantités reproductibles depuis une révision (cahier §5.9, DA-16-10) : pièces, portes,
 * fenêtres, murs, composants et synthèse par niveau. Une valeur absente du modèle est écrite « non évaluée »,
 * jamais remplacée. Ordre déterministe (niveau, puis identifiant) : deux générations à la même révision donnent
 * les mêmes octets.
 */
import { aireBaie, LIBELLES_CINTRE } from "../cintres.js";
import { aire, aireNette, longueurAxeMur } from "../geometrie.js";
import { contoursArchitecture } from "../blocs-places.js";
import { blocsDistincts, modeleAMetrer, type BlocNonEvalue, type ModeleAMetrer } from "../quantites-blocs.js";
import { aireSection, designationSection } from "../ontologies/structure/sections.js";
import { longueurBarre, longueurPoutre } from "../ontologies/structure/geometrie.js";
import { designationReseau as designationReseauDebit } from "../ontologies/mep/sections.js";
import { assemblagesSoudes } from "../ontologies/structure/soudures.js";
import { aireBois, designationBois } from "../ontologies/timber/sections.js";
import { longueurElementBois, volumePanneauClt } from "../ontologies/timber/geometrie.js";
import { developpe, parametresPli, tablePliage } from "../ontologies/sheetmetal/pliage.js";
import { designationReseau } from "../ontologies/mep/sections.js";
import { longueurSegment } from "../ontologies/mep/geometrie.js";
import { connexionDuPort, portsDe } from "../ontologies/mep/connectivite.js";
import type { ModeleAtelier, Occurrence } from "../modele.js";
import { niveauxOrdonnes, objetsDeClasse, ouverturesDuMur, type OccurrenceQuelconque } from "../modele.js";
import { libelleProvenance, numerosAssemblages } from "../ontologies/mechanical/references-pieces.js";
import { CLASSES } from "../ontologie.js";
import { lireNoyauAscenseur } from "../noyaux-ascenseur.js";
import { accord } from "../accord.js";
import { detailsTrousDalles, quantites, type AnomalieTrouDalle } from "../quantites.js";
import { echapperXml } from "./rendu-svg.js";
import { empreinte, empreinteDe } from "./empreinte.js";
import { VERSION_CALCUL_QUANTITES, VERSION_INITIALE } from "./version-calcul.js";

export type TypeTableau = "pieces" | "portes" | "fenetres" | "murs" | "composants" | "nomenclature" | "structure" | "armatures" | "assemblagesStructure" | "bois" | "pliage" | "reseau" | "renovation" | "chantier" | "percages" | "ferraillage" | "debit" | "synthese";
export const TABLEAUX: Record<TypeTableau, string> = {
  pieces: "Tableau des pièces",
  portes: "Tableau des portes",
  fenetres: "Tableau des fenêtres",
  murs: "Tableau des murs",
  composants: "Tableau des composants",
  nomenclature: "Nomenclature des assemblages",
  structure: "Nomenclature de structure",
  armatures: "Nomenclature des armatures",
  assemblagesStructure: "Assemblages de structure et soudures",
  bois: "Liste des pièces de bois",
  pliage: "Table de pliage et développés",
  reseau: "Nomenclature de réseau",
  renovation: "Objets par phase (rénovation)",
  chantier: "Installations de chantier",
  percages: "Tableau des perçages",
  ferraillage: "Feuille de ferraillage (pliage des barres)",
  debit: "Liste de débit",
  synthese: "Synthèse des quantités par niveau",
};

export const NON_EVALUEE = "non évaluée";
const ANOMALIES_TROUS_DALLE: Record<AnomalieTrouDalle, string> = {
  "hote-invalide": "Contour de dalle non fiable",
  "contour-invalide": "Contour de trou non fiable",
  "hors-dalle": "Trou hors dalle ou en contact avec son bord",
  recouvrement: "Trous en contact ou en recouvrement",
};
type Cellule = string | number | null;

export interface SectionTableau {
  titre: string;
  colonnes: string[];
  /** Unité de chaque colonne (null : texte). */
  unites: (string | null)[];
  lignes: Cellule[][];
  /** Ligne de total (même longueur que les colonnes), null si sans objet. */
  total: Cellule[] | null;
  /**
   * Rangs des lignes qui sont une phrase (bloc non évalué, escaliers non comptés). Une feuille les écrit à côté du titre,
   * hors de la grille : elles n'y prennent ni largeur ni hauteur, et une feuille déjà composée ne bouge pas.
   */
  phrases?: number[];
}

export interface Tableau extends SectionTableau {
  type: TypeTableau;
  /** Détails du tableau, présentés après le total historique et exclus de son CSV. */
  sousSections?: SectionTableau[];
  empreinte: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const parId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Une ligne par raison de ne pas compter un bloc en entier : chaque valeur est « non évaluée », le motif est dit (X-073). */
const lignesBlocs = (etat: ModeleAtelier, blocs: readonly BlocNonEvalue[], colonnes: number): Cellule[][] =>
  blocs.map((b) => {
    const niveau = b.niveauId ? etat.niveaux[b.niveauId]?.nom : undefined;
    return [`bloc « ${b.nom} » (${niveau ? `${b.occurrenceId}, ${niveau}` : b.occurrenceId})\u00a0: ${b.motif}`, ...Array<null>(colonnes - 1).fill(null)];
  });

/** Tête de la ligne de total : « partiel », avec le nombre de blocs, dès qu'un bloc n'est pas compté en entier (X-073). */
const teteTotal = (blocs: readonly BlocNonEvalue[]): string => {
  const n = blocsDistincts(blocs);
  return n === 0 ? "Total" : `Total partiel, ${n} ${n > 1 ? "blocs non évalués" : "bloc non évalué"}`;
};

const typeOuBloc = (o: OccurrenceQuelconque, blocs: ReadonlyMap<string, string>): string | null => {
  const bloc = blocs.get(o.id);
  return bloc === undefined ? o.definitionId : `bloc « ${bloc} »`;
};

function ouvertures({ modele: etat, blocs }: ModeleAMetrer, classe: "porte" | "fenetre"): Cellule[][] {
  const lignes: Cellule[][] = [];
  for (const n of niveauxOrdonnes(etat)) {
    for (const o of objetsDeClasse(etat, classe, n.id).sort(parId)) {
      const mur = etat.objets[o.params.murHoteId];
      lignes.push([n.nom, o.params.repere ?? null, o.id, mur?.id ?? `${o.params.murHoteId} (absent)`, r3(o.params.largeur.value), r3(o.params.hauteur.value), o.params.allege ? r3(o.params.allege.value) : null, o.params.cintre ? LIBELLES_CINTRE[o.params.cintre.type] : "droit", typeOuBloc(o, blocs), o.phase ?? null]);
    }
  }
  return lignes;
}

/** Surface d'une face de mur (longueur d'axe, celle de l'arc pour un mur courbe, × hauteur) moins les ouvertures hébergées ; null sans hauteur. */
function surfaceNette(etat: ModeleAtelier, m: Occurrence<"mur">): number | null {
  const L = longueurAxeMur(m.params);
  let H: number | null = m.params.hauteur?.value ?? null;
  if (H === null && m.params.niveauHautId && m.niveauId) {
    const bas = etat.niveaux[m.niveauId]?.elevation;
    const haut = etat.niveaux[m.params.niveauHautId]?.elevation;
    if (bas !== undefined && haut !== undefined && haut > bas) H = haut - bas;
  }
  if (H === null) return null;
  const vides = ouverturesDuMur(etat, m.id).reduce((s, o) => s + aireBaie(o.params.cintre, o.params.largeur.value, o.params.hauteur.value), 0); // baie cintrée : aire exacte du profil (D-141)
  return r2(Math.max(0, L * H - vides));
}

export function genererTableau(etat: ModeleAtelier, type: TypeTableau): Tableau {
  let colonnes: string[];
  let unites: (string | null)[];
  let lignes: Cellule[][] = [];
  const phrases: number[] = [];
  /** Lignes qui disent une limite du compte dans leur première cellule. */
  const dire = (ls: Cellule[][]) => { for (const l of ls) phrases.push(lignes.push(l) - 1); };
  let total: Cellule[] | null = null;
  let sousSections: SectionTableau[] | undefined;
  switch (type) {
    case "pieces": {
      // Hauteur propre et volume (D-059) : « non évaluée » tant que la hauteur n'est pas déclarée.
      colonnes = ["Niveau", "Code", "Nom", "Catégorie", "Aire calculée", "Aire déclarée", "Écart signalé", "Hauteur", "Volume", "Identifiant"];
      unites = [null, null, null, null, "m²", "m²", null, "m", "m³", null];
      const q = quantites(etat);
      for (const n of q.niveaux) for (const p of n.pieces) lignes.push([n.nom, p.code, p.nom, p.categorie, r2(p.aireCalculee), p.aireDeclaree === null ? null : r2(p.aireDeclaree), p.ecartSignale ? "oui" : "non", p.hauteur === undefined ? null : r3(p.hauteur), p.volume === undefined ? null : r2(p.volume), p.id]);
      total = ["Total", null, `${lignes.length} pièce(s)`, null, r2(q.totaux.airePieces), null, null, null, null, null];
      break;
    }
    case "portes":
    case "fenetres": {
      // Haut de baie (D-141) : « droit » ou le cintre ; la hauteur va jusqu'à la clé.
      colonnes = ["Niveau", "Repère", "Identifiant", "Mur hôte", "Largeur", "Hauteur", "Allège", "Haut", "Type", "Phase"];
      unites = [null, null, null, null, "m", "m", "m", null, null, null];
      const aMetrer = modeleAMetrer(etat);
      lignes = ouvertures(aMetrer, type === "portes" ? "porte" : "fenetre");
      total = [teteTotal(aMetrer.nonEvalues), null, `${lignes.length} ${type === "portes" ? "porte(s)" : "fenêtre(s)"}`, null, null, null, null, null, null, null];
      dire(lignesBlocs(etat, aMetrer.nonEvalues, colonnes.length));
      break;
    }
    case "murs": {
      colonnes = ["Niveau", "Identifiant", "Type", "Extérieur", "Longueur d'axe", "Épaisseur", "Hauteur", "Surface nette d'une face", "Phase"];
      unites = [null, null, null, null, "m", "m", "m", "m²", null];
      let L = 0;
      const { modele, blocs, nonEvalues } = modeleAMetrer(etat);
      for (const n of niveauxOrdonnes(etat)) {
        for (const m of objetsDeClasse(modele, "mur", n.id).sort(parId)) {
          const l = longueurAxeMur(m.params);
          L += l;
          lignes.push([n.nom, m.id, typeOuBloc(m, blocs) ?? "non typé", m.params.exterieur ? "oui" : "non", r3(l), r3(m.params.epaisseur.value), m.params.hauteur ? r3(m.params.hauteur.value) : m.params.niveauHautId ? `jusqu'à ${etat.niveaux[m.params.niveauHautId]?.nom ?? m.params.niveauHautId}` : null, surfaceNette(modele, m), m.phase ?? null]);
        }
      }
      total = [teteTotal(nonEvalues), `${lignes.length} mur(s)`, null, null, r2(L), null, null, null, null];
      dire(lignesBlocs(etat, nonEvalues, colonnes.length));
      break;
    }
    case "composants": {
      colonnes = ["Définition", "Nature", "Nom", "Classification", "Occurrences", "Niveaux"];
      unites = [null, null, null, null, "u", null];
      const defs = Object.values(etat.definitions).filter((d) => d.classe === "composant" || d.classe === "bloc").sort((a, b) => (a.id < b.id ? -1 : 1));
      for (const d of defs) {
        const occ = Object.values(etat.objets).filter((o) => o.classe === "bloc-occurrence" && o.definitionId === d.id);
        const niveaux = [...new Set(occ.map((o) => (o.niveauId ? (etat.niveaux[o.niveauId]?.nom ?? o.niveauId) : "—")))].sort();
        lignes.push([d.id, d.classe === "composant" ? "composant" : "bloc", d.nom, (d.params["classification"] as string | undefined) ?? "non classé", occ.length, niveaux.join(", ")]);
      }
      break;
    }
    case "nomenclature": {
      // Nomenclature (P2-2, DA-10-14 / 15 / 16) : une ligne par pièce d'assemblage, dans l'ordre des numéros ; masse
      // « non évaluée » tant qu'aucune densité sourcée n'est fournie (R3).
      colonnes = ["Assemblage", "N°", "Référence", "Pièce", "Matériau", "Volume", "Quantité", "Niveau", "Liaisons", "N° d'assemblage", "Révision", "Origine"];
      unites = [null, null, null, null, null, "m³", "u", null, null, null, null, null];
      // Ordre de l'arbre : 1, 1.1, 1.1.1, 1.2, 2 (DA-10-15).
      const numeros = numerosAssemblages(etat);
      const asms = [...numeros.keys()].map((id) => etat.objets[id] as Occurrence<"assemblage">);
      for (const a of asms) {
        const pieces = objetsDeClasse(etat, "piece-mecanique").filter((o) => o.params.assemblageId === a.id).sort((x, y) => (x.params.numero ?? 1e9) - (y.params.numero ?? 1e9) || (x.id < y.id ? -1 : 1));
        for (const pc of pieces) {
          const liaisons = objetsDeClasse(etat, "liaison").filter((l) => l.params.a === pc.id || l.params.b === pc.id).length;
          lignes.push([a.params.nom, pc.params.numero, pc.params.reference, pc.params.nom, pc.params.materiau, pc.params.volume === null ? null : r3(pc.params.volume), 1, pc.niveauId ? (etat.niveaux[pc.niveauId]?.nom ?? pc.niveauId) : "—", liaisons, numeros.get(a.id)!, pc.params.revision ?? null, libelleProvenance(etat, pc.params.provenance)]);
        }
      }
      total = ["Total", null, null, `${lignes.length} pièce(s)`, null, r3(lignes.reduce((s, l) => s + (typeof l[5] === "number" ? l[5] : 0), 0)), lignes.length, null, null, null, null, null];
      break;
    }
    case "structure": {
      // Nomenclature de structure (P2-3, DA-08-17 / 19) : poteaux, éléments linéaires et plaques ; masse « non évaluée »
      // sans masse linéique sourcée (R3) ; source du profil citée telle quelle.
      colonnes = ["Niveau", "Élément", "Classe", "Nom", "Rôle", "Section", "Source du profil", "Matériau", "Longueur", "Volume", "Masse", "Préfabriqué", "Trame", "Coulage"];
      unites = [null, null, null, null, null, null, null, null, "m", "m³", "kg", null, null, null];
      const coulages = objetsDeClasse(etat, "coulage");
      const aMetrer = modeleAMetrer(etat); // poteaux placés par un bloc (X-073)
      const coulageDe = (id: string) => coulages.find((c) => c.params.elements.includes(id))?.params.nom ?? null;
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(aMetrer.modele, "poteau", n.id).sort(parId)) {
          const c = contoursArchitecture("poteau", o.params as unknown as Record<string, unknown>);
          const h = o.params.hauteur?.value ?? null;
          const vol = c && h ? aire(c.contour) * h : null;
          lignes.push([n.nom, o.id, "poteau", o.params.nom, "poteau", `${o.params.formeId} ${Math.round(o.params.largeur.value * 1000)} × ${Math.round(o.params.profondeur.value * 1000)}${o.params.epaisseurProfil ? ` e ${Math.round(o.params.epaisseurProfil.value * 1000)}` : ""} mm`, null, ((o.proprietes["materiauNom"]?.valeur ?? o.proprietes["materiau"]?.valeur) as string | undefined) ?? null, h === null ? null : r3(h), vol === null ? null : r3(vol), null, "non", (o.proprietes["trame"]?.valeur as string | undefined) ?? null, coulageDe(o.id)]);
        }
        for (const o of objetsDeClasse(etat, "poutre", n.id).sort(parId)) {
          const L = longueurPoutre(o.params);
          const sec = o.params.section;
          lignes.push([n.nom, o.id, "poutre", o.params.nom, o.params.role, designationSection(sec), sec.profil?.source ?? null, o.params.materiauNom ?? o.params.materiau, r3(L), r3(aireSection(sec) * L), sec.masseLineique === null ? null : r2(sec.masseLineique * L), o.params.prefabrique ? "oui" : "non", o.params.trameId, coulageDe(o.id)]);
        }
        for (const o of objetsDeClasse(etat, "plaque", n.id).sort(parId)) {
          lignes.push([n.nom, o.id, "plaque", o.params.nom, "plaque", `e ${Math.round(o.params.epaisseur.value * 1000)} mm`, null, o.params.materiauNom ?? o.params.materiau, null, r3(aireNette(o.params.contour, o.params.trous) * o.params.epaisseur.value), null, o.params.prefabrique ? "oui" : "non", null, coulageDe(o.id)]);
        }
      }
      const masses = lignes.map((l) => l[10]).filter((v): v is number => typeof v === "number");
      total = [teteTotal(aMetrer.nonEvalues), `${lignes.length} élément(s)`, null, null, null, null, null, null, r3(lignes.reduce((acc, l) => acc + (typeof l[8] === "number" ? l[8] : 0), 0)), r3(lignes.reduce((acc, l) => acc + (typeof l[9] === "number" ? l[9] : 0), 0)), masses.length === lignes.length && lignes.length ? r2(masses.reduce((acc, v) => acc + v, 0)) : null, null, null, null];
      dire(lignesBlocs(etat, aMetrer.nonEvalues, colonnes.length));
      break;
    }
    case "armatures": {
      // Nomenclature des armatures (DA-08-14 / 18) : diamètre, longueur développée, nombre ; masse non évaluée (aucune densité sourcée).
      colonnes = ["Niveau", "Armature", "Nom", "Hôte", "Forme", "Diamètre", "Longueur unitaire", "Nombre", "Longueur totale", "Nuance", "Masse"];
      unites = [null, null, null, null, null, "mm", "m", "u", "m", null, "kg"];
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "armature", n.id).sort(parId)) {
          const Lu = longueurBarre(o.params);
          lignes.push([n.nom, o.id, o.params.nom, o.params.hoteId, o.params.forme, Math.round(o.params.diametre.value * 1000), r3(Lu), o.params.nombre, r3(Lu * o.params.nombre), o.params.nuance, null]);
        }
      }
      total = ["Total", `${lignes.length} armature(s)`, null, null, null, null, null, lignes.reduce((acc, l) => acc + (typeof l[7] === "number" ? l[7] : 0), 0), r3(lignes.reduce((acc, l) => acc + (typeof l[8] === "number" ? l[8] : 0), 0)), null, null];
      break;
    }
    case "assemblagesStructure": {
      // Assemblages paramétriques (DA-08-10 / 12 / 13) et assemblages soudés dérivés (DA-10-10).
      colonnes = ["Nature", "Assemblage", "Nom ou type", "Éléments", "Platine", "Boulons", "Diamètre des boulons", "Soudures", "Longueur de cordon"];
      unites = [null, null, null, null, "mm", "u", "mm", "u", "m"];
      for (const o of objetsDeClasse(etat, "assemblage-structurel").sort(parId)) {
        const b = o.params.boulons;
        lignes.push(["paramétrique", o.id, o.params.nom ?? o.params.type, o.params.elements.join(", "), `${Math.round(o.params.platine.largeur.value * 1000)} × ${Math.round(o.params.platine.hauteur.value * 1000)} × ${Math.round(o.params.platine.epaisseur.value * 1000)}`, b ? b.rangees * b.parRangee : 0, b ? Math.round(b.diametre.value * 1000) : null, null, null]);
      }
      for (const w of assemblagesSoudes(etat)) lignes.push(["soudé", w.id, `assemblage soudé ${w.elements[0]}`, w.elements.join(", "), null, null, null, w.soudures.length, r3(w.longueur)]);
      total = ["Total", `${lignes.length} assemblage(s)`, null, null, null, lignes.reduce((acc, l) => acc + (typeof l[5] === "number" ? l[5] : 0), 0), null, lignes.reduce((acc, l) => acc + (typeof l[7] === "number" ? l[7] : 0), 0), r3(lignes.reduce((acc, l) => acc + (typeof l[8] === "number" ? l[8] : 0), 0))];
      break;
    }
    case "bois": {
      // Liste des pièces de bois (P2-4, DA-09) : pièces, panneaux CLT et quincaillerie des assemblages ; masse non évaluée.
      colonnes = ["Niveau", "Repère", "Pièce", "Classe", "Rôle", "Section", "Essence", "Classe de résistance", "Source", "Longueur", "Volume", "Ossature", "Masse"];
      unites = [null, null, null, null, null, null, null, null, null, "m", "m³", null, "kg"];
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "element-bois", n.id).sort(parId)) {
          const L = longueurElementBois(o.params);
          const sec = o.params.section;
          lignes.push([n.nom, o.params.repere, o.params.nom ?? o.id, "pièce", o.params.role, designationBois(sec), sec.essence, sec.classe, sec.profil?.source ?? null, r3(L), r3(aireBois(sec) * L), o.params.ossatureId, null]);
        }
        for (const o of objetsDeClasse(etat, "panneau-clt", n.id).sort(parId)) {
          lignes.push([n.nom, null, o.params.nom ?? o.id, "panneau CLT", o.params.pose, `${o.params.couches} couches, e ${Math.round(o.params.epaisseur.value * 1000)} mm`, o.params.essence, o.params.classe, o.params.profil?.source ?? null, o.params.pose === "mur" && o.params.a && o.params.b ? r3(Math.hypot(o.params.b.x - o.params.a.x, o.params.b.y - o.params.a.y)) : null, r3(volumePanneauClt(o.params)), null, null]);
        }
        for (const o of objetsDeClasse(etat, "assemblage-bois", n.id).sort(parId)) {
          for (const q of o.params.quincaillerie) lignes.push([n.nom, null, `${o.params.nom ?? o.id} : ${q.designation}`, "quincaillerie", o.params.type, `× ${q.nombre}`, null, null, q.source, null, null, null, null]);
        }
      }
      total = ["Total", null, `${lignes.length} ligne(s)`, null, null, null, null, null, null, r3(lignes.reduce((acc, l) => acc + (typeof l[9] === "number" ? l[9] : 0), 0)), r3(lignes.reduce((acc, l) => acc + (typeof l[10] === "number" ? l[10] : 0), 0)), null, null];
      break;
    }
    case "pliage": {
      // Table de pliage et développés (P2-4, DA-11-03 à 05) : un pli par ligne, paramètres sourcés ou « non évalués ».
      colonnes = ["Tôle", "Repère", "Matériau", "Épaisseur", "Bord", "Angle", "Rayon intérieur", "Facteur K", "Allongement", "Source", "Développé (L × l)", "Aire développée"];
      unites = [null, null, null, "mm", null, "°", "mm", null, "mm", null, "mm", "m²"];
      for (const o of objetsDeClasse(etat, "tole").sort(parId)) {
        const table = tablePliage(o.params, etat.definitions as Record<string, { classe: string; params: Record<string, unknown> }>);
        const dev = developpe(o.params, table);
        const enc = dev.nonEvalues.length ? null : `${Math.round(dev.encombrement.longueur * 1000)} × ${Math.round(dev.encombrement.largeur * 1000)}`;
        if (!o.params.plis.length) lignes.push([o.params.nom ?? o.id, o.params.repere, o.params.materiau, Math.round(o.params.epaisseur.value * 1000), null, null, null, null, null, null, enc, dev.nonEvalues.length ? null : r3(dev.aire)]);
        for (const pli of o.params.plis) {
          const pr = parametresPli(o.params, pli, table);
          lignes.push([o.params.nom ?? o.id, o.params.repere, o.params.materiau, Math.round(o.params.epaisseur.value * 1000), pli.bord, pli.angle.value, Math.round(pr.rayon * 1000), pr.facteurK, pr.allongement === null ? null : r2(pr.allongement * 1000), pr.source, enc, dev.nonEvalues.length ? null : r3(dev.aire)]);
        }
      }
      total = ["Total", null, null, null, null, null, null, null, null, null, `${objetsDeClasse(etat, "tole").length} tôle(s)`, null];
      break;
    }
    case "reseau": {
      // Nomenclature de réseau (P2-5, DA-12) : segments, raccords, vannes, équipements, supports ; ports libres comptés ; masse non évaluée.
      colonnes = ["Niveau", "Classe", "Objet", "Repère", "Système", "Type", "Section", "Longueur", "Fluide", "Matériau", "Spécification", "Source", "Ports", "Ports libres", "Masse"];
      unites = [null, null, null, null, null, null, null, "m", null, null, null, null, "u", "u", "kg"];
      const spec = (id: string | null) => (id ? (etat.definitions[id]?.nom ?? id) : null);
      const libres = (o: Occurrence<"segment-reseau"> | Occurrence<"raccord-reseau"> | Occurrence<"vanne"> | Occurrence<"equipement-reseau">) => portsDe(o).filter((p) => !connexionDuPort(etat, o.id, p.id)).length;
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "segment-reseau", n.id).sort(parId)) lignes.push([n.nom, "segment", o.params.nom ?? o.id, o.params.repere, o.params.systeme, null, designationReseau(o.params.section, o.params.profil), r3(longueurSegment(o.params)), o.params.fluide, o.params.materiau, spec(o.params.specificationId), o.params.profil?.source ?? null, 2, libres(o), null]);
        for (const o of objetsDeClasse(etat, "raccord-reseau", n.id).sort(parId)) lignes.push([n.nom, "raccord", o.params.nom ?? o.id, null, o.params.systeme, o.params.type, designationReseau(o.params.section, o.params.profil), null, o.params.fluide, o.params.materiau, spec(o.params.specificationId), o.params.profil?.source ?? null, o.params.ports.length, libres(o), null]);
        for (const o of objetsDeClasse(etat, "vanne", n.id).sort(parId)) lignes.push([n.nom, "vanne", o.params.nom ?? o.id, o.params.repere, "tuyau", o.params.type, designationReseau(o.params.section, o.params.profil), r3(o.params.longueur.value), o.params.fluide, o.params.materiau, spec(o.params.specificationId), o.params.profil?.source ?? null, o.params.type === "trois-voies" ? 3 : 2, libres(o), null]);
        for (const o of objetsDeClasse(etat, "equipement-reseau", n.id).sort(parId)) lignes.push([n.nom, "équipement", o.params.nom, o.params.repere, [...new Set(o.params.ports.map((p) => p.systeme ?? "tuyau"))].sort().join(" + "), `${o.params.type} (${o.params.categorie})`, `${Math.round(o.params.longueur.value * 1000)} × ${Math.round(o.params.largeur.value * 1000)} × ${Math.round(o.params.hauteur.value * 1000)} mm`, null, [...new Set(o.params.ports.map((p) => p.fluide).filter((f): f is string => !!f))].sort().join(", ") || null, null, null, null, o.params.ports.length, libres(o), null]);
        for (const o of objetsDeClasse(etat, "support-reseau", n.id).sort(parId)) lignes.push([n.nom, "support", o.params.nom ?? o.id, null, null, o.params.type, null, o.params.longueur ? r3(o.params.longueur.value) : null, null, null, null, null, null, null, null]);
      }
      total = ["Total", null, `${lignes.length} ligne(s)`, null, null, null, null, r3(lignes.filter((l) => l[1] === "segment").reduce((acc, l) => acc + (typeof l[7] === "number" ? l[7] : 0), 0)), null, null, null, null, lignes.reduce((acc, l) => acc + (typeof l[12] === "number" ? l[12] : 0), 0), lignes.reduce((acc, l) => acc + (typeof l[13] === "number" ? l[13] : 0), 0), null];
      break;
    }
    case "renovation": {
      // Objets par phase (P2-6, DA-07-21) : la phase est une chaîne déclarée sur l'objet (existant, démoli, neuf…) ; un
      // objet sans phase est compté « non évaluée » ; aucune phase n'est déduite.
      colonnes = ["Phase", "Classe", "Nombre", "Niveaux"];
      unites = [null, null, "u", null];
      const groupes = new Map<string, Map<string, { n: number; niveaux: Set<string> }>>();
      const niveauNom = (id: string | null) => (id ? (etat.niveaux[id]?.nom ?? id) : "—");
      for (const o of Object.values(etat.objets)) {
        if (!(o.classe in CLASSES) || (CLASSES[o.classe].ontologie === "drawing" && o.classe !== "surface-libre")) continue;
        const phase = o.phase ?? NON_EVALUEE;
        const parClasse = groupes.get(phase) ?? new Map();
        const g = parClasse.get(o.classe) ?? { n: 0, niveaux: new Set<string>() };
        g.n++; g.niveaux.add(niveauNom(o.niveauId));
        parClasse.set(o.classe, g); groupes.set(phase, parClasse);
      }
      for (const phase of [...groupes.keys()].sort((a, b) => (a === NON_EVALUEE ? 1 : b === NON_EVALUEE ? -1 : a < b ? -1 : 1))) {
        const parClasse = groupes.get(phase)!;
        for (const classe of [...parClasse.keys()].sort()) {
          const g = parClasse.get(classe)!;
          lignes.push([phase, CLASSES[classe as keyof typeof CLASSES].libelle, g.n, [...g.niveaux].sort().join(", ")]);
        }
      }
      total = ["Total", `${groupes.size} phase(s)`, lignes.reduce((acc, l) => acc + (typeof l[2] === "number" ? l[2] : 0), 0), null];
      break;
    }
    case "chantier": {
      // Installations de chantier (P2-6, DA-07-23) : emprise, hauteur, période et phase déclarées ; hors métrés de l'ouvrage.
      colonnes = ["Niveau", "Installation", "Type", "Emprise", "Hauteur", "Début", "Fin", "Phase de chantier"];
      unites = [null, null, null, "m²", "m", null, null, null];
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "installation-chantier", n.id).sort(parId)) lignes.push([n.nom, o.params.nom, o.params.type, r2(aire(o.params.contour)), o.params.hauteur ? r3(o.params.hauteur.value) : null, o.params.debut, o.params.fin, o.params.phaseChantier]);
      }
      total = ["Total", `${lignes.length} installation(s)`, null, r2(lignes.reduce((acc, l) => acc + (typeof l[3] === "number" ? l[3] : 0), 0)), null, null, null, null];
      break;
    }
    case "percages": {
      // Tableau des perçages (P2-7, DA-15-18) : trous des opérations exactes (centre, Ø, profondeur) portés par les solides exacts et
      // les pièces qui en sont issues ; aucune cote n'est inventée : un solide sans entrées d'opération n'a pas de ligne.
      colonnes = ["Niveau", "Solide", "Repère", "x", "y", "z", "Diamètre", "Profondeur", "Direction"];
      unites = [null, null, null, "m", "m", "m", "mm", "mm", null];
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "solide-exact", n.id).sort(parId)) {
          // Perçage conservé par le serveur (`operation.percage`) ou encore dans les entrées (navigateur, avant envoi).
          const e = o.params.operation.entrees;
          const pc = o.params.operation.percage ?? (e && e["type"] === "trou" && e["centre"] && typeof e["diametre"] === "number" ? { centre: e["centre"] as { x: number; y: number; z: number }, direction: (e["direction"] as { x: number; y: number; z: number } | undefined) ?? { x: 0, y: 0, z: -1 }, diametre: e["diametre"] as number, profondeur: typeof e["profondeur"] === "number" ? (e["profondeur"] as number) : null } : null);
          if (!pc) continue;
          // Pose du solide (position, rotation autour de z) appliquée au centre et à la direction : coordonnées de fabrication dans le niveau.
          const th = ((o.params.angle?.value ?? 0) * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
          const cx = o.params.position.x + pc.centre.x * cs - pc.centre.y * sn, cy = o.params.position.y + pc.centre.x * sn + pc.centre.y * cs;
          const d = { x: pc.direction.x * cs - pc.direction.y * sn, y: pc.direction.x * sn + pc.direction.y * cs, z: pc.direction.z };
          lignes.push([n.nom, o.params.nom ?? o.id, `T${lignes.length + 1}`, r3(cx), r3(cy), r3(pc.centre.z), Math.round(pc.diametre * 1000), pc.profondeur === null ? "traversant" : Math.round(pc.profondeur * 1000), `(${r2(d.x)} ; ${r2(d.y)} ; ${r2(d.z)})`]);
        }
      }
      total = ["Total", `${lignes.length} perçage(s)`, null, null, null, null, null, null, null];
      break;
    }
    case "ferraillage": {
      // Feuille de ferraillage (P2-7, DA-16-09) : une ligne par armature — forme, Ø, nombre, longueurs des segments, plis,
      // longueur développée géométrique (axe de la barre, **sans** allongement ni rayon de pliage : non évalués, R3).
      colonnes = ["Niveau", "Repère", "Hôte", "Forme", "Diamètre", "Nuance", "Nombre", "Segments", "Plis", "Longueur développée (axe)", "Longueur totale", "Allongement de pliage"];
      unites = [null, null, null, null, "mm", null, "u", "mm", "u", "m", "m", null];
      for (const n of niveauxOrdonnes(etat)) {
        for (const o of objetsDeClasse(etat, "armature", n.id).sort(parId)) {
          const pts = o.params.forme === "cadre" || o.params.forme === "etrier" ? [...o.params.points, o.params.points[0]!] : o.params.points;
          const segs: number[] = [];
          for (let i = 0; i + 1 < pts.length; i++) segs.push(Math.round(Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y) * 1000));
          const plis = Math.max(0, segs.length - 1) + (o.params.forme === "cadre" || o.params.forme === "etrier" ? 1 : 0);
          const L = longueurBarre(o.params);
          const hote = o.params.hoteId ? etat.objets[o.params.hoteId] : undefined;
          lignes.push([n.nom, o.params.nom ?? o.id, hote ? ((hote.params as { nom?: string | null }).nom ?? hote.id) : null, o.params.forme, Math.round(o.params.diametre.value * 1000), o.params.nuance, o.params.nombre, segs.join(" + "), plis, r3(L), r3(L * o.params.nombre), NON_EVALUEE]);
        }
      }
      total = ["Total", `${lignes.length} armature(s)`, null, null, null, null, lignes.reduce((acc, l) => acc + (typeof l[6] === "number" ? l[6] : 0), 0), null, null, null, r3(lignes.reduce((acc, l) => acc + (typeof l[10] === "number" ? l[10] : 0), 0)), null];
      break;
    }
    case "debit": {
      // Liste de débit (P2-7, DA-16-16) : pièces à longueur (barres de structure, pièces de bois, tronçons de réseau) et tôles,
      // groupées par classe et désignation ; longueur unitaire et totale ; aucune chute ni surlongueur supposée.
      colonnes = ["Classe", "Désignation", "Nombre", "Longueur unitaire", "Longueur totale", "Repères"];
      unites = [null, null, "u", "m", "m", null];
      const groupes = new Map<string, { classe: string; designation: string; longueurs: number[]; reperes: string[] }>();
      const ajouter = (classe: string, designation: string, L: number, repere: string) => {
        const cle = `${classe}|${designation}|${Math.round(L * 1000)}`;
        const g = groupes.get(cle) ?? { classe, designation, longueurs: [], reperes: [] };
        g.longueurs.push(L); g.reperes.push(repere); groupes.set(cle, g);
      };
      for (const o of objetsDeClasse(etat, "poutre")) ajouter("structure", designationSection(o.params.section), longueurPoutre(o.params), o.params.nom ?? o.id);
      for (const o of objetsDeClasse(etat, "element-bois")) ajouter("bois", designationBois(o.params.section), longueurElementBois(o.params), o.params.repere ?? o.params.nom ?? o.id);
      for (const o of objetsDeClasse(etat, "segment-reseau")) ajouter(`réseau ${o.params.systeme}`, designationReseauDebit(o.params.section, o.params.profil), longueurSegment(o.params), o.params.repere ?? o.params.nom ?? o.id);
      for (const o of objetsDeClasse(etat, "tole")) ajouter("tôle", `e ${Math.round(o.params.epaisseur.value * 1000)} mm · ${Math.round(o.params.longueur.value * 1000)} × ${Math.round(o.params.largeur.value * 1000)}`, o.params.longueur.value, o.params.repere ?? o.params.nom ?? o.id);
      for (const g of [...groupes.values()].sort((a, b) => (a.classe < b.classe ? -1 : a.classe > b.classe ? 1 : a.designation < b.designation ? -1 : a.designation > b.designation ? 1 : a.longueurs[0]! - b.longueurs[0]!))) {
        lignes.push([g.classe, g.designation, g.longueurs.length, r3(g.longueurs[0]!), r3(g.longueurs.reduce((a, b) => a + b, 0)), g.reperes.sort().join(", ")]);
      }
      total = ["Total", `${lignes.length} ligne(s)`, lignes.reduce((acc, l) => acc + (typeof l[2] === "number" ? l[2] : 0), 0), null, r3(lignes.reduce((acc, l) => acc + (typeof l[4] === "number" ? l[4] : 0), 0)), null];
      break;
    }
    case "synthese": {
      colonnes = ["Niveau", "Altitude", "Pièces", "Aire des pièces", "Murs", "Longueur de murs", "Murs sans hauteur", "Portes", "Fenêtres", "Dalles (aire nette)", "Poteaux", "Escaliers"];
      unites = [null, "m", "u", "m²", "u", "m", "u", "u", "u", "m²", "u", "u"];
      const q = quantites(etat);
      for (const n of q.niveaux) lignes.push([n.nom, r3(n.elevation), n.pieces.length, r2(n.airePieces), n.murs.nombre, r2(n.murs.longueurAxe), n.murs.sansHauteur, n.ouvertures.portes, n.ouvertures.fenetres, r2(n.dalles.aireNette), n.poteaux, n.escaliers]);
      dire(lignesBlocs(etat, q.blocsNonEvalues ?? [], colonnes.length));
      // Escaliers dessinés en plan seulement : absents de la 3D et du compte, dits s'il y en a (X-054).
      const horsCompte = q.niveaux.reduce((s, n) => s + (n.escaliersNonComptes ?? 0), 0);
      if (horsCompte) dire([[`${horsCompte} ${horsCompte > 1 ? "escaliers en plan seul, non comptés" : "escalier en plan seul, non compté"}`, ...Array<string>(colonnes.length - 1).fill("")]]);
      const t = q.totaux;
      total = [teteTotal(q.blocsNonEvalues ?? []), null, t.pieces, r2(t.airePieces), t.murs, r2(t.longueurMurs), q.niveaux.reduce((s, n) => s + n.murs.sansHauteur, 0), t.portes, t.fenetres, r2(t.aireDalles), t.poteaux, t.escaliers];
      const details = detailsTrousDalles(modeleAMetrer(etat).modele);
      if (details.length) sousSections = [{
        titre: "Trous de dalle",
        colonnes: ["Niveau", "Dalle", "Contour à cette révision", "Aire brute", "Aire des vides", "Aire nette", "Aire du trou", "Fonction", "Signalement"],
        unites: [null, null, null, "m²", "m²", "m²", "m²", null, null],
        lignes: details.flatMap((d): Cellule[][] => {
          const dalle = d.dalleNom === d.dalleId ? d.dalleId : `${d.dalleNom} (${d.dalleId})`;
          return [
            [d.niveauNom, dalle, "", d.aireBrute, d.aireVides, d.aireNette, "", "", d.sommetsRepetes ? accord(d.sommetsRepetes, "sommet répété, lu une seule fois", "sommets répétés, lus une seule fois") : ""],
            ...d.trous.map((t): Cellule[] => [d.niveauNom, dalle, `${t.rang} · ${t.empreinteContour}`, "", "", "", t.aireProjetee, t.fonction ? `Trémie d'escalier ${t.fonction.escalierId}` : null, t.anomalies.map((a) => ANOMALIES_TROUS_DALLE[a]).join(" ; ")]),
          ];
        }),
        total: null,
      }];
      break;
    }
  }
  const details = sousSections ? { sousSections } : {};
  // Empreinte historique du tableau seul (CSV, tableaux au catalogue) ; ce qui rend aussi les sous-sections lit `empreinteAvecSousSections`.
  return { type, titre: TABLEAUX[type], colonnes, unites, lignes, total, ...(phrases.length ? { phrases } : {}), ...details, empreinte: empreinteDe({ type, colonnes, lignes, total }) };
}

/** Empreinte de ce qui est rendu : celle du tableau seul s'il n'a pas de sous-section, sinon tableau et sous-sections (LOD-4c). */
export const empreinteAvecSousSections = (t: Tableau): string =>
  t.sousSections ? empreinteDe({ tableau: t.empreinte, sousSections: t.sousSections }) : t.empreinte;

const cellCsv = (v: Cellule) => (v === null ? `"${NON_EVALUEE}"` : typeof v === "number" ? String(v) : `"${v.replace(/"/g, '""')}"`);

/** CSV (BOM, séparateur « ; », point décimal, une ligne d'en-tête avec les unités). */
export function csvTableau(t: Tableau): string {
  const entete = t.colonnes.map((c, i) => (t.unites[i] ? `${c} (${t.unites[i]})` : c));
  const lignes = [entete.map((c) => `"${c.replace(/"/g, '""')}"`).join(";"), ...t.lignes.map((l) => l.map(cellCsv).join(";"))];
  if (t.total) lignes.push(t.total.map((v) => (v === null ? "" : cellCsv(v))).join(";"));
  return "﻿" + lignes.join("\r\n") + "\r\n";
}

const fmt = (v: Cellule) => (v === null ? `<span class="ne">${NON_EVALUEE}</span>` : typeof v === "number" ? String(v).replace(".", ",") : echapperXml(v));

/** Noyaux d'ascenseur tels que le rapport les rend, et leur preuve ; `null` sans noyau. */
function noyauxDuRapport(etat: ModeleAtelier): { noyaux: SectionTableau; preuve: string | null } {
  const occurrencesNoyaux = objetsDeClasse(etat, "noyau:ascenseur")
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const noyaux: SectionTableau = {
    titre: "Noyaux d’ascenseur : liens attestés",
    colonnes: ["Noyau", "Gaine", "Murs liés", "Trémies : niveau / dalle", "Équipement, dimensions et conformité"],
    unites: [],
    lignes: occurrencesNoyaux.map((noyau) => {
      const r = lireNoyauAscenseur(etat, noyau);
      return [noyau.params.nom ?? noyau.id, r.evalue ? r.gaine?.id ?? null : null, r.evalue ? r.murs.length : null,
        r.evalue ? r.tremies.map(({ dalle }) => `${etat.niveaux[dalle.niveauId!]?.nom ?? dalle.niveauId} / ${dalle.params.nom ?? dalle.id}`).join(" ; ") : null,
        null];
    }),
    total: null,
  };
  return { noyaux, preuve: noyaux.lignes.length ? empreinteDe({ noyaux, references: occurrencesNoyaux.map((n) => ({ id: n.id, params: n.params })) }) : null };
}

/**
 * Empreinte du rapport des quantités au catalogue : celles de tous les tableaux, avec les sous-sections et les noyaux que le
 * rapport rend (un trou de dalle déplacé à aire égale change le rapport), et la version du calcul au-delà de la première
 * (PLA-064). Sans trou ni noyau, les rapports déjà produits gardent la leur.
 */
export const empreinteQuantites = (etat: ModeleAtelier): string =>
  empreinte(`${tableauxDisponibles().map((t) => empreinteAvecSousSections(genererTableau(etat, t))).join("")}${noyauxDuRapport(etat).preuve ?? ""}${VERSION_CALCUL_QUANTITES === VERSION_INITIALE ? "" : `|calcul:${VERSION_CALCUL_QUANTITES}`}`);

/** Rapport HTML des quantités (synthèse puis tableaux), daté par la révision du modèle et son empreinte. */
export function rapportQuantitesHtml(etat: ModeleAtelier, projet: { nom: string; code: string }, revision: number): string {
  const types: TypeTableau[] = ["synthese", "pieces", "murs", "portes", "fenetres", "composants"];
  const tableaux = types.map((t) => genererTableau(etat, t));
  const { noyaux, preuve } = noyauxDuRapport(etat);
  const preuves = tableaux.map(empreinteAvecSousSections);
  if (preuve) preuves.push(preuve);
  const empreinte = empreinteDe(VERSION_CALCUL_QUANTITES === VERSION_INITIALE ? preuves : { preuves, calcul: VERSION_CALCUL_QUANTITES });
  const table = (t: SectionTableau, format = fmt) =>
    `${t.lignes.length ? `<table><thead><tr>${t.colonnes.map((c, i) => `<th>${echapperXml(c)}${t.unites[i] ? ` <small>(${t.unites[i]})</small>` : ""}</th>`).join("")}</tr></thead><tbody>${t.lignes.map((l) => `<tr>${l.map((v) => `<td>${format(v)}</td>`).join("")}</tr>`).join("")}</tbody>${t.total ? `<tfoot><tr>${t.total.map((v) => `<td>${v === null ? "" : fmt(v)}</td>`).join("")}</tr></tfoot>` : ""}</table>` : "<p>Aucun élément.</p>"}`;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Quantités · ${echapperXml(projet.code)}</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1a1a1a}h1{font-size:22px}h2{font-size:16px;margin-top:28px}table{border-collapse:collapse;width:100%;font-size:12.5px}th,td{border:1px solid #c9d3cf;padding:4px 6px;text-align:left}th{background:#eef3f1}tfoot td{font-weight:600}.ne{color:#8a5a00;font-style:italic}.meta{color:#4a5a55}</style>
</head><body>
<h1>Quantités du modèle — ${echapperXml(projet.code)} · ${echapperXml(projet.nom)}</h1>
<p class="meta">Révision du modèle ${revision} · empreinte ${empreinte}. Quantités calculées depuis le modèle dessiné ; une valeur absente est « ${NON_EVALUEE} ». Les aires déclarées viennent de la source et ne sont jamais corrigées.</p>
${tableaux.map((t) => `<section><h2>${echapperXml(t.titre)}</h2>${table(t)}${(t.sousSections ?? []).map((d) => `<section><h3>${echapperXml(d.titre)}</h3>${table(d, (v) => fmt(typeof v === "number" ? r3(v) : v))}</section>`).join("")}</section>`).join("\n")}
${noyaux.lignes.length ? `<section><h2>${echapperXml(noyaux.titre)}</h2>${table(noyaux)}</section>` : ""}</body></html>
`;
}

export const tableauxDisponibles = (): TypeTableau[] => Object.keys(TABLEAUX) as TypeTableau[];
