import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Traducteur } from "../../lib/i18n/traduire";
import en from "../../lib/i18n/en.json";
import { LIMITES_LECTURE_EMPRISE, METRES_PAR_DEGRE, type GabaritContexte } from "@parcours/geodata-model";
import {
  corpsDeSaisie, coteLimiteServeurM, etatGabarit, libelleMotifGabarit, nombreSaisi, resumeGabarit, SAISIE_VIDE, saisieDeGabarit,
} from "./gabarits-contexte-ops";

const NB = "\u202f";
const g: GabaritContexte = {
  id: "g1", nom: "Voirie et bâti", description: "", etat: "actif", revision: 3, coteDefautM: 1000, coteMaxM: 2000,
  couches: [{ propriete: "highway", geometrie: "ligne", plafond: 5000 }, { propriete: "building", geometrie: "polygone", plafond: 2000 }],
};

describe("T12-4 · résumé d'une ligne d'un gabarit plié", () => {
  it("couches, côtés et état", () => {
    expect(resumeGabarit(g, undefined)).toBe(`highway, ligne : 5${NB}000 · building, polygone : 2${NB}000 · côté 1${NB}000 m, au plus 2${NB}000 m · Actif`);
  });
  it("un archivé dit dans combien de jeux il reste lisible ; un compte absent se lit « aucun jeu »", () => {
    const a = { ...g, etat: "archive" as const };
    expect(etatGabarit(a, 3)).toBe("Archivé · lisible dans 3 jeux");
    expect(etatGabarit(a, 1)).toBe("Archivé · lisible dans 1 jeu");
    expect(etatGabarit(a, undefined)).toBe("Archivé · aucun jeu");
  });
});

describe("T12-4 · saisie validée par la fonction du serveur", () => {
  it("aller-retour d'un gabarit lu", () => {
    const v = corpsDeSaisie(saisieDeGabarit(g));
    expect(v).toEqual({ ok: true, corps: { nom: g.nom, description: "", coteDefautM: 1000, coteMaxM: 2000, couches: g.couches } });
  });
  it("nombres saisis à la française ; vide ou illisible refusé, jamais lu comme zéro", () => {
    expect(nombreSaisi(`1${NB}000`)).toBe(1000);
    expect(nombreSaisi("1 500,5")).toBe(1500.5);
    expect(nombreSaisi("")).toBeNull();
    expect(nombreSaisi("abc")).toBeNull();
    expect(corpsDeSaisie(SAISIE_VIDE)).toEqual({ ok: false, motifs: ["saisie-invalide"] });
  });
  it("plafond au-delà de la limite du serveur, côté par défaut trop grand, critère en double : motifs du serveur", () => {
    const s = saisieDeGabarit(g);
    const trop = { ...s, couches: [{ ...s.couches[0]!, plafond: String(LIMITES_LECTURE_EMPRISE.objetsMax + 1) }] };
    expect(corpsDeSaisie(trop)).toEqual({ ok: false, motifs: ["plafond-au-dela-de-la-limite"] });
    expect(corpsDeSaisie({ ...s, coteDefautM: "3000" })).toMatchObject({ ok: false, motifs: ["cote-defaut-au-dela-du-maximum"] });
    expect(corpsDeSaisie({ ...s, couches: [s.couches[0]!, s.couches[0]!] })).toEqual({ ok: false, motifs: ["critere-en-double"] });
    expect(corpsDeSaisie({ ...s, coteMaxM: String(coteLimiteServeurM() + 10) })).toMatchObject({ ok: false, motifs: ["cote-au-dela-de-la-limite"] });
  });
  it("limites lues du modèle ; motif inconnu rendu tel quel", () => {
    expect(coteLimiteServeurM()).toBe(Math.floor(LIMITES_LECTURE_EMPRISE.coteMaxDegres * METRES_PAR_DEGRE));
    expect(libelleMotifGabarit("plafond-au-dela-de-la-limite")).toBe(`Un plafond au-dessus de 5${NB}000 est refusé : c'est la limite du serveur.`);
    expect(libelleMotifGabarit("autre-motif")).toBe("autre-motif");
  });
});

describe("T12-4 · écran réservé et icônes", () => {
  const ici = dirname(fileURLToPath(import.meta.url));
  const ecran = readFileSync(join(ici, "panneaux", "GabaritsContexte.tsx"), "utf8");
  it("l'écran ne s'affiche que si le serveur dit le compte administrateur ; entrée ☰ réservée à la capacité", () => {
    expect(ecran).toMatch(/r\.administrateur \?/);
    expect(ecran).toMatch(/setRefuse\(!r\.administrateur\);/);
    expect(ecran).toMatch(/if \(refuse\) return null;/);
    const page = readFileSync(join(ici, "PageGeoData.tsx"), "utf8");
    expect(page).toContain('const administrateurGeoData = espace?.capacites.includes("gerer-gabarits-contexte") ?? false;');
    expect(page).toMatch(/\.\.\.\(administrateurGeoData \? \[\{ cle: "gabarits"/);
    expect(page).toContain('{administration === "gabarits" && administrateurGeoData && <GabaritsContexte');
    // LIV-004 : même titre de menu, chaque entrée garde sa propre capacité.
    expect(page).toMatch(/\.\.\.\(responsablePublication \? \[\{ cle: "emprise"/);
    expect(page).toContain('{administration === "emprise" && responsablePublication && <EmpriseCouverte');
  });
  it("chaque commande a sa propre icône Tabler", () => {
    const icones = [...ecran.matchAll(/data-gabarit-(enregistrer|archiver|reactiver|nouveau|annuler|fermer|ajouter-couche|retirer-couche)[^>]*>\s*<IconeTabler nom="([a-z-]+)"/g)].map((m) => m[2]);
    expect(icones.length).toBe(8);
    expect(new Set(icones).size).toBe(8);
  });
});

describe("T12-4 · textes de l'écran traduits en anglais (traduire.ts sur en.json)", () => {
  it("résumés, états, motifs et annonces", () => {
    const t = new Traducteur(en as Record<string, string>);
    const textes = [resumeGabarit(g, undefined), resumeGabarit({ ...g, etat: "archive" }, 3), etatGabarit({ etat: "archive" }, 1), etatGabarit({ etat: "archive" }, undefined),
      ...["saisie-invalide", "plafond-au-dela-de-la-limite", "cote-defaut-au-dela-du-maximum", "cote-au-dela-de-la-limite", "critere-en-double"].map(libelleMotifGabarit),
      "« Voirie » créé.", "« Voirie » archivé.", "Gabarits illisibles : 503", "Lecture des gabarits…", "Réessayer", "Gabarits de contexte", "Administration GeoData", "Retour à la carte",
      `Réservé à l'administrateur GeoData. Un gabarit préremplit un jeu de contexte ; ses valeurs restent sous les limites du serveur (côté d'environ 2 km, 5${NB}000 objets par couche).`];
    const restes = textes.filter((s) => { const r = t.traduire(s); return r === s || /[éèàùô]|\b(de|le|la|les|du|des|une?|côté)\b/.test(r); });
    expect(restes).toEqual([]);
  });
});
