import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, type EnveloppeSiteGeoData } from "@parcours/geodata-model";
import { ecrireFixture, ficheSynthetique } from "./fixtures-synthetiques.js";
import { absencesK1, autoriserReliefsSite, resoudreK1 } from "./raccord-k1.js";
import { empreinteAltitude, type Executeur, type SourceTerrain } from "./services.js";
import { empreinteFichier, StockageTerrain } from "./stockage.js";

it("ne divulgue pas une empreinte ambiguë ou distante", async () => {
  const ex = { query: async () => ({ rows: [{ empreinte: "a".repeat(64) },{ empreinte: "a".repeat(64) }] }) } as unknown as Executeur;
  const s = { id: "version", altitude: "derive", droits: { calcul: "autorise" } } as SourceTerrain;
  expect(await empreinteAltitude(ex,s)).toBeNull();
  expect(await empreinteAltitude(ex,{...s,altitude:null})).toBeNull();
});

it("X-015 : chaque lacune dit si le relief s'arrête avant le point ou n'y porte aucune donnée", () => {
  const points = [[0, 0], [5, 5], [10, 10], [11, 5], [5, -1]] as const;
  expect(absencesK1([0, 0, 10, 10], points, [null, { valeur: 0 }, null, null, null])).toEqual({ horsEmprise: 2, sansDonnee: 2 });
  expect(absencesK1(undefined, points, [null, null, null, null, null])).toBeNull();
});

it("GWS-475 : le relief cité par le site se vérifie parmi les reliefs : publié, même empreinte, partage et export permis", async () => {
  const empreinte = "a".repeat(64);
  let droits = {}, publie = true;
  const ex = { query: async (sql: string) => {
    if (sql.includes("SELECT empreinte")) return { rows: [{ empreinte }] };
    const declaration = ficheSynthetique();
    return { rows: publie ? [{ id: "r1", altitude: "derives/r1.tif", produit: "MNT", etat_le: new Date(), srid_natif: 2056,
      reference_verticale: declaration["referenceVerticale"], entete: { pas: [1, 1], bornes: [-8, -8, 8, 8] }, nodata: -9999,
      declaration: { ...declaration, droits: { ...declaration["droits"] as object, ...droits } } }] : [] };
  } } as unknown as Executeur;
  const sources = (e = empreinte, rubrique = "terrain") => [{ rubrique, versionId: "r1", sourceId: null, empreinteVersion: e }] as unknown as EnveloppeSiteGeoData["sources"];
  await expect(autoriserReliefsSite(ex, sources())).resolves.toBeUndefined();
  await expect(autoriserReliefsSite(ex, sources("b".repeat(64)))).rejects.toMatchObject({ statut: 403, code: "k1_indisponible" });
  for (const usage of ["partage", "export"]) {
    droits = { [usage]: "inconnu" };
    await expect(autoriserReliefsSite(ex, sources())).rejects.toMatchObject({ statut: 403, code: "usage_refuse" });
  }
  droits = {}; publie = false;
  await expect(autoriserReliefsSite(ex, sources())).rejects.toMatchObject({ statut: 403, code: "k1_indisponible" });
  // Une autre rubrique reste à la garde des couches : rien n'est lu ici.
  await expect(autoriserReliefsSite(ex, sources(empreinte, "prix"))).resolves.toBeUndefined();
});

it("K1 relit la grille entière et ses droits, sans altitude ni reçu dans le contrat", async () => {
  const racine = mkdtempSync(join(tmpdir(), "grille-k1-"));
  try {
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    const altitude = "derives/k1.tif", chemin = stockage.chemin(altitude);
    ecrireFixture(chemin, { largeur: 16, hauteur: 16, pas: 1, origine: [-8,8], valeur: (x) => x === 9 ? -9999 : 0 });
    const { empreinte } = await empreinteFichier(chemin);
    const maintenant = new Date("2026-11-30T12:00:00Z");
    const l = assemblerLectureSite({ entree: { nature: "point", point: { lon: 0, lat: 0 }, rayonM: 3,
      crs: "EPSG:4326", repere: "geographic" }, maintenant, fiche: null, prix: null, terrain: null, services: null, unites: null });
    const e = constituerEnveloppeSite(constituerReferenceSite(l,[],maintenant));
    if (!e.ok) throw new Error(e.erreur);
    const terrain = { versionId: "k1", empreinte, produit: "MNT", systemeVertical: "EPSG:5728" };
    const entree = { site: e.enveloppe, zero: 0, nord: 0, terrain };
    let droits = "autorise", lectures = 0;
    const ex = { query: async (sql: string, args: [number[],number[]]) => {
      if (sql.includes("ST_Dump")) return { rows: args[0].map((x,i) => ({ x,y: args[1][i] })) };
      if (sql.includes("SELECT empreinte")) return { rows: [{ empreinte }] };
      if (!sql.includes("WHERE v.id = $1")) throw new Error("Repli de version interdit");
      const declaration = ficheSynthetique();
      return { rows: [{ id: "k1", altitude, produit: "MNT", etat_le: maintenant, srid_natif: 2056,
        reference_verticale: declaration["referenceVerticale"], entete: { pas: [1,1], bornes: [-8,-8,8,8] }, nodata: -9999,
        declaration: { ...declaration, droits: { ...declaration["droits"] as object, partage: droits } } }] };
    } } as unknown as Executeur;
    const lire = (brut: unknown, retrait = false) => resoudreK1(ex,stockage,brut,async () => {
      if (++lectures === 2 && retrait) droits = "inconnu";
    });
    const r = await lire(entree);
    expect(lectures).toBe(2);
    expect(r.recu?.profils.flat().some(p => p.altitude === 0)).toBe(true);
    expect(r.recu?.profils.flat().some(p => p.altitude === null)).toBe(true);
    expect(JSON.stringify(r.contrat)).not.toMatch(/"altitude":(?:null|[-0-9])|echantillons|cle_stockage|derives\//);
    expect(r.contrat.terrain?.profils.length).toBe(7);
    expect((await lire({ ...entree,terrain:null,zero:null })).recu).toBeNull();
    await expect(lire({ ...entree,zero:null })).rejects.toMatchObject({ code:"k1_incompatible" });
    await expect(lire({ ...entree,terrain:{ ...terrain,produit:"MNS" } })).rejects.toMatchObject({ code:"produit_incompatible" });
    await expect(lire({ ...entree,terrain:{ ...terrain,systemeVertical:"autre" } })).rejects.toMatchObject({ code:"k1_incompatible" });
    lectures = 0;
    await expect(lire(entree,true)).rejects.toMatchObject({ code:"usage_refuse" });
    droits = "autorise";
    await expect(lire({ ...entree, site: { ...entree.site, empreinte: "0".repeat(64) } })).rejects.toMatchObject({ code: "k1_incompatible" });
    await expect(lire({ ...entree, nord: 360 })).rejects.toMatchObject({ code: "k1_incompatible" });
    const horsZone = { query: async (sql: string, args: [number[], number[]]) =>
      sql.includes("ST_Dump") ? { rows: args[0].map((x,i) => ({ x,y: i < 7 ? 15 : args[1][i] })) } : ex.query(sql, args) } as unknown as Executeur;
    // Un rang entier hors du relevé reste une lacune ; le reste du relief se charge.
    const partiel = await resoudreK1(horsZone, stockage, entree, async () => {});
    expect(partiel.recu?.profils[0]!.every(p => p.altitude === null)).toBe(true);
    expect(partiel.contrat.terrain?.profils[0]!.every(p => !p.couverte)).toBe(true);
    expect(partiel.recu?.profils.slice(1).flat().some(p => p.altitude === 0)).toBe(true);
    const lus = partiel.recu!.profils.flat().filter(p => p.altitude !== null).length;
    expect(partiel.qualification?.couverture).toBe(`${lus} / 49`);
    // Le rang hors du relief compte 7 points ; les autres lacunes sont les cellules sans donnée de la grille.
    expect(partiel.qualification?.absences).toEqual({ horsEmprise: 7, sansDonnee: 49 - lus - 7 });
    expect(partiel.qualification?.nomsVerticaux).toContain("EPSG:5728");
    // Rien de couvert : refus.
    const ailleurs = { query: async (sql: string, args: [number[], number[]]) =>
      sql.includes("ST_Dump") ? { rows: args[0].map(x => ({ x, y: 15 })) } : ex.query(sql, args) } as unknown as Executeur;
    await expect(resoudreK1(ailleurs, stockage, entree, async () => {})).rejects.toMatchObject({ code: "k1_incompatible" });
    writeFileSync(chemin,"remplacé");
    await expect(lire(entree)).rejects.toMatchObject({ code:"empreinte_divergente" });
  } finally { rmSync(racine,{ recursive:true, force:true }); }
});
