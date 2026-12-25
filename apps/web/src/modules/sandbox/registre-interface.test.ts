/**
 * Lot 2 — l'interface du Sandbox lit le registre unique (`REGISTRE_SANDBOX`) sans en garder de copie : pictogrammes,
 * raccourcis, familles et emplacements des outils, des commandes et des panneaux viennent du registre ; aucun fichier
 * de l'interface n'écrit un pictogramme ou un raccourci d'entrée en dur.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BARRE_GAUCHE_SANDBOX, OUTILS, REGISTRE_SANDBOX, entreeCommande, entreeOutil, entreesSandbox } from "@parcours/sandbox-planche-model";
import { COMMANDE_CHIFFRAGE, COMMANDE_PROFILS_RENDU_REGISTRE, COMMANDES_VISITE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, COMMANDES_LISTE_VOLUME, COMMANDES_CONTEXTE, COMMANDES_CONTROLE, COMMANDES_DEBIT, COMMANDES_DECOUPE, COMMANDES_DYNAMIQUE, COMMANDES_EMPLACEMENT, COMMANDES_NAVIGATEUR, COMMANDES_SCRIPTS, COMMANDES_NIVEAUX, COMMANDES_LOCAUX, COMMANDES_METRES, COMMANDES_NUMEROTATION, COMMANDES_MUR, COMMANDES_PLAN, COMMANDES_FEUILLES, COMMANDES_ACCROCHAGE, COMMANDES_RESERVES, COMMANDES_ENVELOPPE, COMMANDES_CONSULTATION, COMMANDES_FONDS, COMMANDES_REFERENCES, COMMANDES_PDF, COMMANDES_DXF, COMMANDES_TRAVAUX, COMMANDES_BALISE, COMMANDES_SCENE, COMMANDES_GABARIT, COMMANDES_ECHANGE, COMMANDES_VERSION, COMMANDES_MODELISATION, COMMANDES_IFC, COMMANDES_FABRICANT, COMMANDES_KML, COMMANDES_REDRESSEMENT, COMMANDES_SOLEIL, COMMANDES_TERRAIN, COMMANDES_VISIONNEUSE, COMMANDES_LOT, COMMANDES_NUAGE, COMMANDES_TELEMETRE, COMMANDES_PLAN_DE_VOL, COMMANDES_SCENE_PRESENTATION, COMMANDES_LECTEUR, COMMANDES_PUBLICATION, COMMANDES_BIBLIOTHEQUE, COMMANDES_ELEVATIONS, COMMANDES_TYPES_MURS, COMMANDES_MENUISERIES, COMMANDES_EDITION_MUR, COMMANDES_SESSION_DESSIN, COMMANDES_REPETER, COMMANDES_RESEAUX, COMMANDES_FABRICATION, COMMANDES_MATIERES, COMMANDES_AGENTS, COMMANDES_HISTORIQUE, COMMANDES_RESERVATION, COMMANDES_REDUCTION_MAILLAGE, COMMANDES_VOLUME_BATIMENT, COMMANDES_MURS_SCAN, COMMANDES_CONGE, COMMANDES_OBJETS, COMMANDES_PIECE, COMMANDES_VUE, COMMANDES_ATELIER_BOIS, COMMANDES_MACROS } from "./planche/commandes-objets";
import { outilsBarre, pictoOutil, raccourciOutil, sectionsGrille } from "./planche/outils-planche";
import { COMMANDES_REPERES } from "./planche/commandes-reperes";
import { REGISTRE_COMMANDES } from "./planche/registre-commandes";
import { ICONES_INTERFACE } from "./pictogrammes/interface";

const RACINE = dirname(fileURLToPath(import.meta.url));
function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });
}
const sources = fichiers(RACINE).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f));

describe("Sandbox — l'interface lit le registre unique (lot 2)", () => {
  it("outils : pictogramme, raccourci et emplacement de la barre et de la grille sont ceux du registre", () => {
    for (const o of OUTILS) {
      const e = entreeOutil(o.id);
      expect(pictoOutil(o.id), o.id).toBe(e.pictogramme);
      expect(raccourciOutil(o), o.id).toBe(e.raccourci);
    }
    expect(outilsBarre().map((o) => o.id)).toEqual([...BARRE_GAUCHE_SANDBOX]);
    const grille = sectionsGrille(OUTILS, () => true).flatMap((s) => s.outils.map((o) => o.id));
    for (const id of grille) expect(["grille", "menu-contextuel"], id).toContain(entreeOutil(id).emplacement);
    expect(new Set([...outilsBarre().map((o) => o.id), ...grille])).toEqual(new Set(OUTILS.map((o) => o.id)));
  });

  it("commandes : chaque liste de famille et le registre des commandes portent le pictogramme et le raccourci du registre", () => {
    const listes = [...COMMANDES_OBJETS, COMMANDE_PROFILS_RENDU_REGISTRE, ...COMMANDES_CONTEXTE, COMMANDE_CHIFFRAGE, ...COMMANDES_VISITE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, ...COMMANDES_LISTE_VOLUME, ...COMMANDES_NAVIGATEUR, ...COMMANDES_VUE, ...COMMANDES_DEBIT, ...COMMANDES_DECOUPE, ...COMMANDES_PIECE, ...COMMANDES_REPERES, ...COMMANDES_CONTROLE, ...COMMANDES_DYNAMIQUE, ...COMMANDES_EMPLACEMENT, ...COMMANDES_SCRIPTS, ...COMMANDES_NIVEAUX, ...COMMANDES_LOCAUX, ...COMMANDES_METRES, ...COMMANDES_NUMEROTATION, ...COMMANDES_MUR, ...COMMANDES_PLAN, ...COMMANDES_FEUILLES, ...COMMANDES_ACCROCHAGE, ...COMMANDES_RESERVES, ...COMMANDES_ENVELOPPE, ...COMMANDES_CONSULTATION, ...COMMANDES_FONDS, ...COMMANDES_REFERENCES, ...COMMANDES_PDF, ...COMMANDES_DXF, ...COMMANDES_TRAVAUX, ...COMMANDES_BALISE, ...COMMANDES_SCENE, ...COMMANDES_GABARIT, ...COMMANDES_ECHANGE, ...COMMANDES_VERSION, ...COMMANDES_MODELISATION, ...COMMANDES_IFC, ...COMMANDES_FABRICANT, ...COMMANDES_KML, ...COMMANDES_REDRESSEMENT, ...COMMANDES_SOLEIL, ...COMMANDES_TERRAIN, ...COMMANDES_VISIONNEUSE, ...COMMANDES_LOT, ...COMMANDES_NUAGE, ...COMMANDES_TELEMETRE, ...COMMANDES_PLAN_DE_VOL, ...COMMANDES_SCENE_PRESENTATION, ...COMMANDES_LECTEUR, ...COMMANDES_PUBLICATION, ...COMMANDES_BIBLIOTHEQUE, ...COMMANDES_ELEVATIONS, ...COMMANDES_TYPES_MURS, ...COMMANDES_MENUISERIES, ...COMMANDES_EDITION_MUR, ...COMMANDES_REDUCTION_MAILLAGE, ...COMMANDES_VOLUME_BATIMENT, ...COMMANDES_MURS_SCAN, ...COMMANDES_CONGE, ...COMMANDES_SESSION_DESSIN, ...COMMANDES_MATIERES, ...COMMANDES_AGENTS, ...COMMANDES_HISTORIQUE, ...COMMANDES_RESERVATION, ...COMMANDES_REPETER, ...COMMANDES_RESEAUX, ...COMMANDES_FABRICATION, ...COMMANDES_ATELIER_BOIS, ...COMMANDES_MACROS];
    expect(listes.map((c) => c.id).sort()).toEqual(entreesSandbox("commande").map((e) => e.id).sort());
    for (const c of listes) {
      expect(c.picto, c.id).toBe(entreeCommande(c.id).pictogramme);
      expect(c.raccourci, c.id).toBe(entreeCommande(c.id).raccourci);
    }
    expect(REGISTRE_COMMANDES.map((e) => [e.id, e.famille, e.picto, e.raccourci])).toEqual(entreesSandbox("commande").map((e) => [e.id, e.famille, e.pictogramme, e.raccourci]));
  });

  it("aucun pictogramme ni raccourci d'entrée écrit en dur dans l'interface", () => {
    // Icônes de l'interface hors registre (zoom + / − de la barre d'actions, lot 4) : nom d'icône de l'interface, seule exception.
    const HORS_REGISTRE = new RegExp(`picto: "(${Object.keys(ICONES_INTERFACE).join("|")})" as const`);
    for (const f of sources) {
      for (const ligne of readFileSync(f, "utf8").split("\n")) {
        if (HORS_REGISTRE.test(ligne)) continue;
        expect(ligne, f).not.toMatch(/\b(picto|raccourci):\s*["'`]/);
      }
    }
    // Plus de table de pictogrammes, de raccourcis Fadi ni d'ordre de barre recopiée dans l'interface.
    const tout = sources.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(tout).not.toMatch(/const PICTOS\b|const ORDRE_BARRE\b/);
    expect(tout).not.toMatch(/RACCOURCIS_FADI[^_\n]*=\s*\{/);
  });

  it("colonne de droite : chaque panneau du registre à un clic, dans l'ordre du registre, pictogramme lu au registre (lot 4)", () => {
    const planche = readFileSync(join(RACINE, "planche/Planche.tsx"), "utf8");
    // Les panneaux ouverts depuis un autre panneau (Feuilles, cas 4 étape 6) restent hors de la colonne.
    expect(planche).toMatch(/const COLONNE[^=]*= entreesSandbox\("panneau"\)\.filter\(\(e\) => e\.emplacement === "colonne" \|\| e\.emplacement === "colonne-bas"\)\.map\(\(e\) => \(\{\s*id: e\.id as Panneau,\s*picto: e\.pictogramme,\s*bas: e\.emplacement === "colonne-bas",/);
    expect(planche).toContain("{COLONNE.map(({ id, picto, bas }) => (");
    expect(planche).not.toMatch(/"objets-et-vue"|setPanneau\("objets"\)/);
    expect(REGISTRE_SANDBOX.length).toBeGreaterThanOrEqual(86);
  });
});
