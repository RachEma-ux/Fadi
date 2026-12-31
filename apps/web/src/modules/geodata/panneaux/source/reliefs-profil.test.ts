import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { lireDroits } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { traductionsIncompletes } from "../../aide-essai-traduction";
import { ErreurGeoData, type JeuTerrainRecu, type ZoneRecue } from "../../client";
import { motifsModeTroisD, profilSource as m } from "./messages";
import { ligneCoupe, ModeProfil, refusProfil } from "./ModeProfil";
import { motifsRelief, motifSansRelief, reliefsProfil, type ChoixProfil } from "./reliefs-profil";
import type { SurfaceOuvrable, SurfacesSource } from "./surfaces-source";

const EMPREINTE = "a".repeat(64);
const jeu = (versionId: string, options: Partial<JeuTerrainRecu> = {}): JeuTerrainRecu => ({
  versionId, cle: versionId, titre: `Relief ${versionId}`, produit: "MNT", niveau: "mondial", etiquette: null, empreinte: EMPREINTE, acces: "local",
  pas: { metres: 30, declare: { valeur: 30, unite: "m" } }, unite: "m",
  referenceVerticale: { statut: "declaree", code: "TEST:1", libelle: "Système fictif", origine: "documentation", source: "essai" },
  qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, precisionDeclaree: null, date: null, publieeLe: "2026-11-01T09:00:00.000Z",
  attribution: "Producteur témoin", licence: { nom: "Licence", url: null }, couverture: null, droits: lireDroits({ consultation: "autorise", calcul: "autorise" }),
  plageAltitude: null, courbes: { equidistanceMinimale: 10, calculees: [] }, ...options,
} as JeuTerrainRecu);
const surface = (versionId: string, empreinte = EMPREINTE): SurfaceOuvrable => ({ cle: `c:${versionId}`, titre: `Donnée ${versionId}`, emprise: [0, 0, 1, 1],
  lien: { etat: "ouvert", versionId, empreinte, produit: "MNT", titre: `Relief ${versionId}`, emprise: [0, 0, 1, 1] } });
const surfaces = (...ouvertes: SurfaceOuvrable[]): SurfacesSource => ({ ouvertes, refusees: [] });
const zone = { id: "z", revision: 1, nature: "zone", nom: "Zone témoin", geometrie: { type: "Polygon", coordinates: [[[0, 10], [4, 10], [4, 20], [0, 10]]] } } as unknown as ZoneRecue;

describe("Reliefs du mode Profil / Coupe (C05-220)", () => {
  it("n'admet qu'un relief dont droits, fichier, système d'altitude et pas sont établis", () => {
    expect(motifsRelief(jeu("a"), true)).toEqual([]);
    expect(motifsRelief(jeu("a", { droits: lireDroits({ consultation: "autorise" }) }), false)).toEqual(["droits"]);
    expect(motifsRelief(jeu("a", { acces: "a-la-demande", empreinte: null }), false)).toEqual(["distant"]);
    expect(motifsRelief(jeu("a", { empreinte: null }), false)).toEqual(["fichier"]);
    expect(motifsRelief(jeu("a", { referenceVerticale: { statut: "non-declaree" } as never }), false)).toEqual(["reference"]);
    expect(motifsRelief(jeu("a", { pas: { metres: 0, declare: { valeur: 0, unite: "m" } } }), false)).toEqual(["pas"]);
  });
  it("écarte une grille de 90 m dès qu'une zone est active, même reliée ; la garde pour la vue régionale", () => {
    const large = jeu("glo90", { pas: { metres: 92.8, declare: { valeur: 3, unite: "seconde" } } as never });
    const avec = reliefsProfil([large], surfaces(surface("glo90")), true);
    expect(avec.admis).toEqual([]);
    expect(motifSansRelief(avec, true)).toBe(`${m.aucunLisible} : ${m.motifs.regional}`);
    expect(reliefsProfil([large], surfaces(), false).admis).toHaveLength(1);
  });
  it("cas de la préprod hors de Benslimane : le relief distant donne la cause principale, la grille régionale garde les siennes dans la liste", () => {
    const distant = jeu("mondial", { acces: "a-la-demande" }), glo90 = jeu("glo90", { produit: "MNS", pas: { metres: 1100, declare: { valeur: 1100, unite: "m" } }, referenceVerticale: { statut: "non-declaree" } as never });
    const r = reliefsProfil([glo90, distant], surfaces(), true), texte = motifSansRelief(r, true);
    expect(r.ecartes.map((e) => e.motifs)).toEqual([[m.motifs.distant], [m.motifs.reference, m.motifs.regional]]);
    expect(texte).toBe("Aucun relief lisible ici : lu à distance, non vérifiable en entier");
    expect(new Traducteur(en as Record<string, string>).traduire(texte)).toBe("No readable relief here : read remotely, cannot be fully verified");
  });
  it("place le relief relié d'abord, puis la grille la plus fine ; un fichier changé n'est plus dit relié", () => {
    const fin = jeu("fin", { pas: { metres: 1, declare: { valeur: 1, unite: "m" } } });
    const r = reliefsProfil([fin, jeu("moyen"), jeu("relie")], surfaces(surface("relie"), surface("moyen", "b".repeat(64))), true);
    expect(r.admis.map((x) => [x.jeu.versionId, x.liaison?.titre ?? null])).toEqual([["relie", "Donnée relie"], ["fin", null], ["moyen", null]]);
  });
  it("dit pourquoi un relief relié manque, et le motif d'un lien fermé, sans répéter une donnée jamais reliée", () => {
    const refusees = [{ cle: "x", titre: "Jamais reliée", motif: motifsModeTroisD.surfaceNonQualifiee }, { cle: "y", titre: "Fermée", motif: "Le lien a été retiré." }];
    const r = reliefsProfil([], { ouvertes: [surface("parti")], refusees }, true);
    expect(r.ecartes.map((e) => [e.titre, e.motifs.join()])).toEqual([["Fermée", "Le lien a été retiré."], ["Relief parti", m.motifs.horsZone]]);
    expect(motifSansRelief(r, true)).toBe("Le lien a été retiré.");
    expect(motifSansRelief(reliefsProfil([], { ...surfaces(surface("parti")), refusees: [] }, true), true)).toBe(`${m.aucunLisible} : ${m.motifs.horsZone}`);
    expect(motifSansRelief(reliefsProfil([], surfaces(), true), true)).toBe(m.aucunDansZone);
    expect(motifSansRelief(reliefsProfil([], surfaces(), false), false)).toBe(m.aucun);
  });
});

describe("Mode Profil / Coupe", () => {
  const rendre = (jeux: JeuTerrainRecu[], liees: SurfacesSource, z: ZoneRecue | null, choix: Partial<ChoixProfil> = {}) => renderToStaticMarkup(createElement(ModeProfil, { zone: z, etat: {
    lecture: { etat: "pret", reliefs: reliefsProfil(jeux, liees, !!z) }, relecture: false, relire: () => undefined, choisir: () => undefined,
    choix: { versionId: null, ligne: "ouest-est", place: 50, points: "", ...choix } } }));
  it("coupe d'un bord à l'autre de l'emprise, à la place choisie", () => {
    expect(ligneCoupe([0, 10, 4, 20], "ouest-est", 50)).toEqual([[0, 15], [4, 15]]);
    expect(ligneCoupe([0, 10, 4, 20], "sud-nord", 25)).toEqual([[1, 10], [1, 20]]);
  });
  it("sans zone ni donnée reliée, ne propose que les points saisis ; avec une zone, la nomme", () => {
    const seul = rendre([jeu("a", { produit: "MNS" })], surfaces(), null);
    expect(seul).not.toContain('value="ouest-est"');
    for (const t of [m.aidePoints, "MNS, surface avec bâtiments et végétation", "Système fictif (TEST:1)", "non déclarée"]) expect(seul).toContain(t);
    expect(rendre([jeu("a")], surfaces(), zone)).toContain("« Zone témoin »");
    expect(rendre([jeu("a")], surfaces(surface("a")), null)).toContain(m.dansCommune);
  });
  it("garde le relief choisi s'il existe encore, sinon montre le premier admis", () => {
    const choisi = (html: string) => /<option value="([^"]+)"[^>]* selected=""/.exec(html)?.[1];
    expect(choisi(rendre([jeu("a"), jeu("b")], surfaces(), zone, { versionId: "b" }))).toBe("b");
    expect(choisi(rendre([jeu("a")], surfaces(), zone, { versionId: "b" }))).toBe("a");
  });
  it("distingue un relief changé, une ligne sans altitude, une lecture non attestée et une panne", () => {
    const e = (statut: number) => new ErreurGeoData(statut, "x", "", {});
    for (const s of [404, 409, 410]) expect(refusProfil(e(s))).toEqual({ message: m.change, change: true });
    expect(refusProfil(e(422))).toEqual({ message: m.sansAltitude, change: false });
    expect(refusProfil(e(500))).toEqual({ message: m.echec, change: false });
    expect(refusProfil(new Error("Version numérique non attestée"))).toEqual({ message: m.nonAtteste, change: false });
    expect(refusProfil(new TypeError("fetch failed"))).toEqual({ message: m.echec, change: false });
  });
  it("existe en entier en anglais", () => {
    const t = new Traducteur(en as Record<string, string>);
    const { motifs, lignes, nReliefs: _n, unRelief: _u, ...simples } = m;
    expect(traductionsIncompletes((s) => t.traduire(s), [...Object.values(simples), ...Object.values(motifs), ...Object.values(lignes)])).toEqual([]);
  });
});
