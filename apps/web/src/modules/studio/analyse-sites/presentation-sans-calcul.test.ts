import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** L16-5.2 · Changer le mode, la vue ou la palette ne lance aucun calcul. */
const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), "utf8");
const e2e = (nom: string) => lire(`../../../../e2e/${nom}`);

describe("L16-5.2 · mode, vue et palette sans calcul", () => {
  it("les clés des calculs ne contiennent ni mode, ni vue, ni palette", () => {
    const ratios = lire("./RatiosSpatiaux.tsx");
    const choix = ratios.match(/const choix: Choix \| null =[\s\S]*?: null;/)?.[0] ?? "";
    expect(choix).toMatch(/\{ zoneId: zone\.id, revisionZone, coucheId: couche\.id, versionId: source\.id, empreinte: source\.revision \}/);
    expect(ratios).toMatch(/const identiteCalcul = choix \? JSON\.stringify\(choix\) : null;/);

    const contraintes = lire("./ContraintesSite.tsx");
    const demande = contraintes.match(/const demande: DemandeContraintes \| null =[\s\S]*?: null;/)?.[0] ?? "";
    expect(demande).not.toMatch(/mode|vue|palette|couleurs/);
    expect(contraintes).not.toMatch(/\bmode\b|\bvue\b|palette/);

    const mobilite = lire("./MobiliteServices.tsx");
    expect(mobilite).toMatch(/export function MobiliteServices\(\{ selectionContexte, offreSeule \}/);
    expect(mobilite).not.toMatch(/palette|couleurs/);

    const analyse = lire("./AnalyseSites.tsx");
    expect(analyse).toMatch(/const mesures = useMemo\(\(\) => mesuresDe\(intentionCourante, zoneEtude, sourcesVariantes\),\s*\[intentionCourante, zoneEtude, sourcesVariantes\]\)/);
  });

  it("le compteur de recette s'étend à la mobilité, aux contraintes et aux mesures de variantes", () => {
    const aide = e2e("lib-studio05-presentation.mjs");
    expect(aide).toMatch(/export async function changerModeEtVue\(module\)/);
    expect(aide).toMatch(/export async function changerPalette\(colorgram\)/);

    const mobilite = e2e("studio05-mobilite.mjs");
    expect(mobilite).toMatch(/await changerModeEtVue\(studio\);\s*await trajet\.locator\("output"\)/);
    expect(mobilite).toMatch(/assert\.equal\(calculsMobilite\(\), calculsAvantPresentation, "changer le mode ou la vue ne relance aucun calcul de mobilité"\)/);

    const contraintes = e2e("studio05-contraintes.mjs");
    expect(contraintes).toMatch(/await changerModeEtVue\(module\);[\s\S]{0,200}assert\.equal\(journal\.lectures\.length, 1, "Changer le mode ou la vue ne relance aucune lecture des contraintes\."\)/);

    const variantes = e2e("studio05-analyse-sites.mjs");
    expect(variantes).toMatch(/await changerModeEtVue\(studio\);[\s\S]{0,400}await changerPalette\([\s\S]{0,300}assert\.equal\(envois\.length, envoisAvantPresentation, "changer le mode, la vue ou la palette ne lance aucune mesure de variante"\)/);

    const recit = e2e("studio05-mesure-recit.mjs");
    expect(recit).toMatch(/assert\.equal\(journal\.calculs\.length, 1, "présenter ne relance aucun calcul"\)/);
  });
});
