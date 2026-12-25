/**
 * Cliquet des noms du projet affichés (D-163) : un nom saisi ou enregistré passe par NomProjet ou OptionNom
 * (planche/nom-projet.tsx), sinon la traduction de l'interface le traduit en anglais (« Pièce 2 » lu « Room 2 »).
 * L'essai relève, dans les écrans de la Sandbox, chaque `{… .nom}` rendu comme texte d'un élément qui n'est ni
 * NomProjet, ni OptionNom, ni marqué translate="no". Les endroits relevés au 25.12.2026 sont gardés ci-dessous
 * (à traiter, ou des noms de Fadi) : un fichier qui en compte plus, ou un nouveau fichier, fait rouge. Quand un
 * endroit est traité, baisser son compte (le cliquet ne remonte jamais).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RACINE = dirname(fileURLToPath(import.meta.url));
const NOM_AFFICHE = /(?:<([A-Za-z][\w.]*)((?:[^<>]|=>)*?)>|\/>)\s*\{[\w.?!]+\.nom\}/g;

/** Comptes admis par fichier (relevé du 25.12.2026). */
const ADMIS: Readonly<Record<string, number>> = {
  "consultation/VueConsultation.tsx": 1,
  "planche/BarreReperes.tsx": 1,
  "planche/BoutonOutils.tsx": 5,
  "planche/PanneauReperes.tsx": 1,
  "planche/Planche.tsx": 5,
  "planche/barre-agencement-bois.tsx": 2,
  "planche/barre-caisson.tsx": 2,
  "planche/barre-calepinage.tsx": 1,
  "planche/barre-escalier.tsx": 1,
  "planche/barre-garde-corps.tsx": 1,
  "planche/barre-mur.tsx": 1,
  "planche/barre-percages-bois.tsx": 1,
  "planche/barre-rampe.tsx": 1,
  "planche/comparaison-documentaire-ui.tsx": 2,
  "planche/etages-eclates.tsx": 2,
  "planche/export-images-scenes.tsx": 2,
  "planche/extensions-installees.tsx": 1,
  "planche/lecteur-presentation.tsx": 2,
  "planche/menu-planche.tsx": 1,
  "planche/page-edition-feuille.tsx": 1,
  "planche/panneau-agents.tsx": 1,
  "planche/panneau-bibliotheque-matieres.tsx": 3,
  "planche/panneau-controle.tsx": 1,
  "planche/panneau-editions-feuilles.tsx": 1,
  "planche/panneau-elevations.tsx": 1,
  "planche/panneau-fonds.tsx": 1,
  "planche/panneau-info-cote.tsx": 1,
  "planche/panneau-locaux.tsx": 1,
  "planche/panneau-lot-echange.tsx": 1,
  "planche/panneau-menuiseries.tsx": 1,
  "planche/panneau-niveaux.tsx": 1,
  "planche/panneau-nomenclatures.tsx": 1,
  "planche/panneau-nuanciers.tsx": 2,
  "planche/panneau-parois.tsx": 2,
  "planche/panneau-plan-vectoriel.tsx": 1,
  "planche/panneau-propositions-agents.tsx": 2,
  "planche/panneau-propositions.tsx": 1,
  "planche/panneau-publication.tsx": 1,
  "planche/panneau-rampe.tsx": 1,
  "planche/panneau-references.tsx": 2,
  "planche/panneau-remplacement-composants.tsx": 2,
  "planche/panneau-reseaux.tsx": 5,
  "planche/panneau-schemas.tsx": 1,
  "planche/panneau-scinder-joindre.tsx": 1,
  "planche/panneau-scripts.tsx": 2,
  "planche/panneau-session-dessin.tsx": 1,
  "planche/panneau-visionneuse.tsx": 1,
  "planche/panneau-volume-batiment.tsx": 1,
  "planche/panneau-zones-thermiques.tsx": 2,
  "planche/panneaux-f17.tsx": 3,
  "planche/panneaux-l6.tsx": 1,
  "planche/panneaux-l7.tsx": 1,
  "planche/panneaux-objets.tsx": 3,
  "planche/visite-immersive.tsx": 1,
  "planche/volume-compose-ui.tsx": 2,
  "preferences/PanneauPersonnaliser.tsx": 3
};

function nomsNonMarques(source: string): number {
  let n = 0;
  for (const m of source.matchAll(NOM_AFFICHE)) {
    if (m[1] === "NomProjet" || m[1] === "OptionNom" || /translate="no"/.test(m[2] ?? "")) continue;
    n++;
  }
  return n;
}

function ecrans(d: string, r: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) ecrans(p, r);
    else if (p.endsWith(".tsx") && !p.endsWith(".test.tsx")) r.push(p);
  }
  return r;
}

describe("noms du projet affichés sans NomProjet ni OptionNom (cliquet)", () => {
  it("le relevé reconnaît un nom nu et accepte un nom marqué", () => {
    expect(nomsNonMarques("<td>{l.nom}</td>")).toBe(1);
    expect(nomsNonMarques('<IconeSandbox nom="x" /> {n.nom}')).toBe(1);
    expect(nomsNonMarques("<option key={b.id} value={b.id}>{b.nom}</option>")).toBe(1);
    expect(nomsNonMarques("<NomProjet>{l.nom}</NomProjet>")).toBe(0);
    expect(nomsNonMarques("<OptionNom key={b.id} value={b.id}>{b.nom}</OptionNom>")).toBe(0);
    expect(nomsNonMarques('<td translate="no">{l.nom}</td>')).toBe(0);
    expect(nomsNonMarques('<td>{t("planche.x", { nom: l.nom })}</td>')).toBe(0);
  });

  it("aucun écran n'ajoute un nom affiché sans marquage", () => {
    const trouves: Record<string, number> = {};
    for (const f of ecrans(RACINE)) {
      const n = nomsNonMarques(readFileSync(f, "utf8"));
      if (n) trouves[relative(RACINE, f).replace(/\\/g, "/")] = n;
    }
    const depasses = Object.entries(trouves).filter(([f, n]) => n > (ADMIS[f] ?? 0)).map(([f, n]) => `${f} : ${n} (admis ${ADMIS[f] ?? 0})`);
    expect(depasses, "nom du projet affiché sans NomProjet / OptionNom").toEqual([]);
  });
});
