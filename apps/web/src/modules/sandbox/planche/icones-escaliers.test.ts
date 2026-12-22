import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { CHEMINS_ICONES_ESCALIERS, ICONE_ACTION_POSE, ICONE_ACTION_RESULTAT_BIM, ICONE_CALCUL_RESULTAT_BIM, ICONE_COMMANDE_BIM } from "./icones-escaliers";

/** Règle d'or (lot icônes de la carte BIM Escaliers, maquette visée) : une icône Tabler existante par commande. */
const require = createRequire(import.meta.url);
const tabler = (nom: string) => readFileSync(require.resolve(`@tabler/icons/outline/${nom}.svg`), "utf8");
const chemins = (svg: string) => [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]!).filter((d) => d !== "M0 0h24v24H0z").join(" ");
const panneau = readFileSync(new URL("../../../../extensions/escaliers/pages/panneau.js", import.meta.url), "utf8");
const carte = readFileSync(new URL("./carte-escalier-bim-hote.tsx", import.meta.url), "utf8");

describe("icônes de la carte BIM Escaliers et des actions de pose", () => {
  it("reprend à l'identique les chemins de @tabler/icons outline", () => {
    for (const [nom, d] of Object.entries(CHEMINS_ICONES_ESCALIERS)) expect(d, nom).toBe(chemins(tabler(nom)));
  });

  it("donne une icône propre à chacune des sept commandes, au percement et aux formats d'export", () => {
    expect(Object.keys(ICONE_COMMANDE_BIM).sort()).toEqual(["controles", "ifc-json", "modele-3d", "modifier-forme", "plans-coupes", "quantitatifs", "tremies"]);
    const carteEtResultats = [...Object.values(ICONE_COMMANDE_BIM), ...Object.values(ICONE_ACTION_RESULTAT_BIM), ...Object.values(ICONE_CALCUL_RESULTAT_BIM)];
    expect(new Set(carteEtResultats).size).toBe(carteEtResultats.length);
    expect(ICONE_COMMANDE_BIM["modifier-forme"]).toBe("vector-bezier");
    expect(ICONE_ACTION_RESULTAT_BIM.percer).toBe("cut");
  });

  it("donne une icône propre à chaque action de pose ; la réédition de forme reprend celle de « Modifier la forme »", () => {
    const { "modifier-forme-native": reedition, ...pose } = ICONE_ACTION_POSE;
    expect(reedition).toBe(ICONE_COMMANDE_BIM["modifier-forme"]);
    const toutes = [...Object.values(pose), ...Object.values(ICONE_COMMANDE_BIM), ...Object.values(ICONE_ACTION_RESULTAT_BIM), ...Object.values(ICONE_CALCUL_RESULTAT_BIM)];
    expect(new Set(toutes).size).toBe(toutes.length);
  });

  it("le panneau isolé porte la même table et les mêmes correspondances", () => {
    const table = panneau.match(/var ICONES_TABLER = (\{[\s\S]*?\n {2}\});/);
    expect(table).not.toBeNull();
    expect(JSON.parse(table![1]!.replace(/,\s*\}$/, "}"))).toEqual(CHEMINS_ICONES_ESCALIERS);
    const carteBim = panneau.match(/var IconeCarteBim = (\{[\s\S]*?\});/)![1]!.replace(/([{,]\s*)([a-z0-9]+):/g, '$1"$2":');
    expect(JSON.parse(carteBim)).toEqual(ICONE_COMMANDE_BIM);
    const attendus: [string, string][] = [
      ["Prévisualiser dans la Planche\", \"Preview in Planche\"), ", ICONE_ACTION_POSE["previsualiser-planche"]],
      ["Place a straight stair between levels\"), ", ICONE_ACTION_POSE["poser-droit"]],
      ["Preview native stair\"), ", ICONE_ACTION_POSE["poser-forme-native"]],
      ["estPose ? ", ICONE_ACTION_POSE["poser-etude"]],
      ["\"Edit native stair\"), ", ICONE_ACTION_POSE["modifier-droit-natif"]],
      ["\"Edit native stair\"), ", ICONE_ACTION_POSE["modifier-forme-native"]],
    ];
    for (const [avant, nom] of attendus) expect(panneau).toContain(`${avant}"${nom}"`);
    expect(panneau).toContain(`estPose ? "${ICONE_ACTION_POSE["poser-etude"]}" : "${ICONE_ACTION_POSE["lire-selection"]}"`);
    expect(panneau).toContain("btn(commande.libelle, IconeCarteBim[commande.id])");
  });

  it("la carte hôte dessine l'icône de chaque commande, du percement et des formats", () => {
    expect(carte).toContain("<IconeEscalier nom={ICONE_COMMANDE_BIM[c.id]} /><span>{c.libelle}");
    expect(carte).toContain("<IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM[f]} />{f.toUpperCase()}");
    expect(carte).toContain("<IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM.percer} />");
    expect(carte).toContain("<IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM.couper} />");
    expect(carte).toContain('<IconeEscalier nom={ICONE_CALCUL_RESULTAT_BIM["controler-obstacle"]} />');
    expect(carte).toMatch(/aria-hidden="true" data-tabler=\{nom\}/);
  });
});
