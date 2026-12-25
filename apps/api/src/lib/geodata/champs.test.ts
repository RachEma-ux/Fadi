/**
 * SU-6b — contrôles serveur purs des champs et récits (sans base) : reconstruction en liste blanche, refus motivés,
 * qualification des versions citées, fichier livré valide.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHAMP_VALEURS_MAX, lireCoucheChamp, lireFichierChamps, lireFichiersChamps, lireRecit, ligneBilanChamps, motifsQualification, niveauDeCouche, type VersionCitee } from "./champs.js";
import { couche, fichierChamps, grille, recit } from "../../test-helpers/champs.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const ok = <T>(r: { ok: true; valeur: T } | { ok: false; champ: string; detail: string }): T => { if (!r.ok) throw new Error(`${r.champ} — ${r.detail}`); return r.valeur; };

describe("SU-6b — couches de champ reçues", () => {
  it("reconstruit en liste blanche (un champ inconnu n'est jamais gardé) ; niveau déduit de la nature, jamais déclaré", () => {
    const c = ok(lireCoucheChamp({ ...couche("temp", "r1", "v1", { inconnu: true }), niveau: "E3" }));
    expect(c).not.toHaveProperty("cleFournisseur");
    expect(c).not.toHaveProperty("niveau");
    expect(niveauDeCouche(c)).toBe("E2");
    expect(niveauDeCouche(ok(lireCoucheChamp(couche("t", "r1", "v1", { nature: "observed" }))))).toBe("E3");
    expect(niveauDeCouche(ok(lireCoucheChamp(couche("t", "r1", "v1", { nature: "scenario" }))))).toBe("E0");
  });

  it("refuse preuve incomplète, lacune remplacée par du texte, instants désordonnés, grilles différentes, taille", () => {
    const base = couche("t", "r1", "v1");
    const sansPreuve = { ...base, resultat: { ...base.resultat, qualityReportId: "" } };
    expect(lireCoucheChamp(sansPreuve).ok).toBe(false);
    expect(lireCoucheChamp({ ...base, pas: [{ instant: "2026-07-01T12:00:00Z", grille: grille([1, "0", 3, 4] as never) }] })).toMatchObject({ ok: false, champ: "couche.pas[0].grille.values" });
    expect(lireCoucheChamp({ ...base, pas: [...base.pas].reverse() })).toMatchObject({ ok: false, detail: expect.stringContaining("ordre") });
    expect(lireCoucheChamp({ ...base, pas: [base.pas[0], { instant: "2026-07-01T13:00:00Z", grille: grille([1, 2, 3, 4, 5, 6], 3, 2) }] })).toMatchObject({ ok: false, detail: expect.stringContaining("grille") });
    expect(lireCoucheChamp({ ...base, id: "a b" }).ok).toBe(false);
    const grosse = Math.ceil(Math.sqrt(CHAMP_VALEURS_MAX)) + 1;
    expect(lireCoucheChamp({ ...base, pas: [{ instant: "2026-07-01T12:00:00Z", grille: grille(new Array(grosse * grosse).fill(1), grosse, grosse) }] })).toMatchObject({ ok: false, detail: expect.stringContaining("valeurs au plus") });
  });

  it("couche vectorielle : m/s et cadre east_north exigés", () => {
    const base = couche("vent", "r1", "v1");
    const v = { ...base, sorte: "vectoriel", unite: "m/s", cadre: "east_north", resultat: { ...base.resultat, unit: "m/s" }, pas: [{ instant: "2026-07-01T12:00:00Z", u: grille([1, 1, 1, 1]), v: grille([0, 0, 0, 0]) }] };
    expect(ok(lireCoucheChamp(v)).sorte).toBe("vectoriel");
    expect(lireCoucheChamp({ ...v, unite: "km/h" }).ok).toBe(false);
  });
});

describe("SU-6b — récits et fichier", () => {
  it("récit reconstruit ; étapes bornées ; fichier : en-tête, identifiants uniques", () => {
    expect(ok(lireRecit({ ...recit("r", "1", [{ id: "t", revision: "r1" }]), auteur: "x" }))).not.toHaveProperty("auteur");
    expect(lireRecit({ ...recit("r", "1", []), etapes: [] }).ok).toBe(false);
    expect(lireFichierChamps({ ...fichierChamps([]), schema: "autre" })).toMatchObject({ ok: false, champ: "schema" });
    expect(lireFichierChamps(fichierChamps([couche("t", "r1", "v1"), couche("t", "r2", "v1")]))).toMatchObject({ ok: false, champ: "couches[1].id" });
    expect(ok(lireFichierChamps(fichierChamps([couche("t", "r1", "v1")], [recit("r", "1", [{ id: "t", revision: "r1" }])])))).toMatchObject({ version: "1" });
  });

  it("fichier livré : valide, sans aucune valeur recopiée ; ses champs sont décrits par la source qui les publie", () => {
    const f = lireFichiersChamps(DOSSIER);
    expect(f.map((x) => x.chemin)).toEqual(["champs/champs.json"]);
    const livre = ok(lireFichierChamps(JSON.parse(f[0]!.contenu.toString("utf8"))));
    expect(livre).toMatchObject({ couches: [], recits: [] });
    expect(livre.couchesDeVersion.map((c) => [c.id, c.nature, c.pas.length])).toEqual([["pluie-annuelle-2024", "estimated", 1], ["pluie-mensuelle-2025", "estimated", 12], ["vent-moyen-100m", "modelled", 1]]);
  });
});

describe("SU-6b — qualification des versions citées", () => {
  const droits = (commercial = "autorise") => ({ consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial, partage: "inconnu", telechargement: "inconnu", export: "inconnu" });
  const v = (o: Partial<VersionCitee> = {}): VersionCitee => ({ id: "v1", sourceId: "gdsrc_champs", etat: "publiee", qualification: "qualifiee", public: true, synthetique: false, droits: droits(), ...o });
  const c = ok(lireCoucheChamp(couche("t", "r1", "v1")));
  it("version publiée, publique, qualifiée, droits autorisés : retenue ; chaque défaut est dit", () => {
    expect(motifsQualification(c, new Map([["v1", v()]]))).toEqual([]);
    expect(motifsQualification(c, new Map())).toEqual(["v1 : version inconnue"]);
    expect(motifsQualification(c, new Map([["v1", v({ etat: "preparation" })]]))).toEqual(["v1 : version non publiée"]);
    expect(motifsQualification(c, new Map([["v1", v({ public: false, synthetique: true, qualification: "provisoire" })]]))).toHaveLength(3);
    expect(motifsQualification(c, new Map([["v1", v({ sourceId: "autre" })]]))[0]).toContain("n'appartient pas");
    expect(motifsQualification(c, new Map([["v1", v({ droits: droits("inconnu") })]]))[0]).toContain("non qualifié");
  });
  it("bilan lisible", () => {
    expect(ligneBilanChamps({ fichiers: 1, couches: { chargees: 1, inchangees: 0, retirees: 0, refusees: [{ id: "t", motifs: ["v1 : version inconnue"] }] }, recits: { charges: 0, inchanges: 0, retires: 0 } }))
      .toContain("1 refusée (t — v1 : version inconnue)");
  });
});
