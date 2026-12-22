/**
 * Simulation hors ligne du paquet Escaliers (hélicoïdal, courbe sur rayon) : le panneau ne demande plus
 * « poser-etude-native » en mode simulation ; le paquet doit rendre exactement la simulation de l'hôte,
 * refus compris, avec la même lecture des champs du formulaire.
 */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { ajouterNiveau, modeleVide, modifierSolFini, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, poserEtudeEscalierDepuisCarte } from "./escaliers-droit-raccord-hote";

const paquet = JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;

function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
/** Simulation rendue par l'hôte, comme le panneau la demandait avant ce lot. */
async function hote(type: string, conception: Record<string, string>) {
  const bas = ok(ajouterNiveau(modeleVide(), { nom:"RDC", altitude:0, hauteur:3 }));
  const haut = ok(ajouterNiveau(bas.modele, { nom:"R+1", altitude:3, hauteur:3 }));
  const modele = ok(modifierSolFini(haut.modele, bas.id, 0)).modele;
  const canalOfficiel = {};
  const etat = { planche:{}, modele, canalActif:canalOfficiel, revision:1, racine:true, lectureSeule:false };
  const r = await poserEtudeEscalierDepuisCarte({ paquet, canalOfficiel, donnees:{ type, mode:"simulation", conception }, langue:"fr",
    lire:() => ({ ...etat }), lirePreuve:() => empreinteEscaliersActifs(paquet),
    dialoguer:async() => null, appliquerSiCourant:() => false });
  return JSON.parse(JSON.stringify(ok(r).resultat)) as Record<string, unknown>;
}
/** Simulation du paquet seul, dans un contexte isolé : aucune Planche, aucun hôte. */
function horsLigne(type: string, conception: Record<string, string>) {
  return JSON.parse(runInNewContext(`${paquet.code}\nJSON.stringify(simulationEtudeRadiale(type, conception))`, {
    type, conception, planche: { sur() {}, panneau: { sur() {} } },
  }) as string) as Record<string, unknown>;
}
const sansSource = ({ source, ...reste }: Record<string, unknown>) => { expect(source).toBe("paquet"); return reste; };

const commun = { hauteur:"2,88", nombre:"16", largeur:"1,00", epaisseurMarche:"0,04", materiau:"bois", exposition:"interieur" };
const CALCULABLES: readonly (readonly [string, string, Record<string, string>])[] = [
  ["hélicoïdal par défaut", "helicoidal", { ...commun, giron:"0,25", echappeeCible:"2,1" }],
  ["hélicoïdal droite, foulée, garde-corps", "helicoidal", { ...commun, giron:"0,25", rayon:"0,4", foulee:"0,5", sens:"droite", echappeeCible:"2,1", gardeCote:"deux", gardeHauteur:"1" }],
  ["hélicoïdal par rotation", "helicoidal", { ...commun, rayon:"0,35", foulee:"0,5", rotation:"300", echappeeCible:"2,1" }],
  ["hélicoïdal de 30 contremarches", "helicoidal", { ...commun, hauteur:"5.6", nombre:"30", giron:"0.25", largeur:"0.8", rayon:"0.3", echappeeCible:"2.1" }],
  ["courbe sur rayon", "courbe", { ...commun, nombre:"12", hauteur:"2,16", giron:"0,3", rayon:"1,5" }],
  ["courbe par rotation, droite", "courbe", { ...commun, rayon:"1.5", foulee:"0.525", rotation:"120", sens:"droite", giron:"0.30" }],
];
const REFUS: readonly (readonly [string, string, Record<string, string>, string])[] = [
  ["rotation au-delà d’un demi-tour", "courbe", { ...commun, hauteur:"2.85", largeur:"1.05", foulee:"0.525", rotation:"200", giron:"0.30", rayon:"1.5" }, "rotation"],
  ["P.118 transposé en courbe", "courbe", { ...commun, hauteur:"5.5", nombre:"32", largeur:"1.50", giron:"0.28625", rayon:"1.5" }, "rotation"],
  ["deux contremarches", "helicoidal", { ...commun, nombre:"2", giron:"0,25", echappeeCible:"2,1" }, "hauteurs"],
  ["épaisseur au-delà de la contremarche", "courbe", { ...commun, giron:"0,3", epaisseurMarche:"0,5" }, "dimensions"],
  ["giron absent", "courbe", { ...commun }, "dimensions"],
  ["garde-corps sans hauteur", "helicoidal", { ...commun, giron:"0,25", echappeeCible:"2,1", gardeCote:"gauche" }, "garde-corps"],
  ["dégagement entre tours absent", "helicoidal", { ...commun, giron:"0,25" }, "degagement"],
];

describe("simulation hors ligne du paquet Escaliers", () => {
  it.each(CALCULABLES)("rend la simulation de l’hôte : %s", async (_nom, type, conception) => {
    const attendu = await hote(type, conception);
    expect(attendu).not.toHaveProperty("erreur");
    expect(sansSource(horsLigne(type, conception))).toEqual(attendu);
  });

  it.each(REFUS)("refuse avec le même motif que l’hôte : %s", async (_nom, type, conception, motif) => {
    expect(await hote(type, conception)).toEqual({ erreur: motif });
    expect(sansSource(horsLigne(type, conception))).toEqual({ erreur: motif });
  });

  it("garde l’hôte pour le divergent et la courbe sur tracé, qui ne passent pas par le calcul hors ligne", () => {
    const code = paquet.code;
    expect(runInNewContext(`${code}\nJSON.stringify(TYPES_SIMULATION_PAQUET)`, { planche: { sur() {}, panneau: { sur() {} } } })).toBe('["helicoidal","courbe"]');
    expect(code).not.toMatch(/simulationEtudeRadiale\([^)]*trajet/i);
    const panneau = paquet.pages["panneau.js"]!;
    // Le panneau n'appelle l'hôte en mode simulation que hors simulation du paquet.
    expect(panneau).toContain('var simulationPaquet=onglet==="generer"&&simulation.source==="paquet";');
    const appel = panneau.indexOf('fadi.action("poser-etude-native",{mode:"simulation"');
    const branche = panneau.indexOf('else if(onglet==="generer"&&Object.hasOwn(typesEtude,type)){');
    expect(panneau.indexOf("if(simulationPaquet){")).toBeLessThan(branche);
    expect(branche).toBeGreaterThan(0);
    expect(appel).toBeGreaterThan(branche);
  });
});
