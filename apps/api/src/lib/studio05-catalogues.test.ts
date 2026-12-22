/** Catalogue du globe (ASP-L16-1) : chargement sans base, contenus d'essai fictifs. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { ContenuCatalogueGlobeSchema, type CatalogueGlobe } from "@parcours/geodata-model";
import { CHEMIN_CATALOGUE_GLOBE, chargerCatalogueGlobe, ligneBilanCatalogueGlobe, restreindreCatalogue } from "./studio05-catalogues.js";

const racine = mkdtempSync(join(tmpdir(), "catalogue-globe-"));
afterAll(() => rmSync(racine, { recursive: true, force: true }));

const notice = (id: string, paysId: string, fournisseurId: string) =>
  ({ id, paysId, fournisseurId, categories: [], titre: `Titre ${id}`, theme: "essai", lien: null, periodeDeclaree: null, anneeDeclaree: null, derive: null, licenceDeclaree: null });
const contenu = {
  reference: { format: "studio.globe-catalogue-reference/1", catalogue: { id: "essai", revision: "1" }, geometrieAffichage: { id: "fond", revision: "1" }, dateInstantane: "2026-01-01", attribution: "Essai" },
  pays: [{ id: "P1", nom: "Pays 1", marqueur: null }, { id: "P2", nom: "Pays 2", marqueur: null }],
  fournisseurs: [{ id: "f1", nom: "Producteur 1" }, { id: "f2", nom: "Producteur 2" }],
  notices: [notice("a", "P1", "f1"), notice("b", "P2", "f2")],
};

function dossier(nom: string, octets: string): string {
  const d = join(racine, nom);
  mkdirSync(join(d, "registre"), { recursive: true });
  writeFileSync(join(d, CHEMIN_CATALOGUE_GLOBE), octets);
  return d;
}

/** Table en mémoire. */
function base() {
  const lignes: { id: string; revision: string; empreinte: string; catalogue: CatalogueGlobe }[] = [];
  return {
    lignes,
    async query(sql: string, v: unknown[] = []) {
      const trouvee = lignes.find((l) => l.id === v[0] && l.revision === v[1]);
      if (sql.startsWith("INSERT")) {
        if (trouvee) return { rows: [] };
        lignes.push({ id: String(v[0]), revision: String(v[1]), empreinte: String(v[2]), catalogue: JSON.parse(String(v[3])) as CatalogueGlobe });
        return { rows: [{ catalogue_id: v[0] }] };
      }
      return { rows: trouvee ? [trouvee] : [] };
    },
  };
}

describe("catalogue du globe : chargement", () => {
  it("sans fichier livré, rien n'est écrit", async () => {
    const b = base();
    expect(await chargerCatalogueGlobe(b as never, join(racine, "vide"))).toEqual({ etat: "absent" });
    expect(b.lignes).toEqual([]);
  });

  it("range la révision avec l'empreinte du fichier ; la relancer ne crée pas de doublon", async () => {
    const octets = JSON.stringify(contenu);
    const d = dossier("un", octets);
    const b = base();
    expect(await chargerCatalogueGlobe(b as never, d)).toEqual({ etat: "charge", id: "essai", revision: "1", notices: 2 });
    const second = await chargerCatalogueGlobe(b as never, d);
    expect(second.etat).toBe("inchange");
    expect(ligneBilanCatalogueGlobe(second)).toBe("Catalogue du globe essai, révision 1 : 2 source(s), déjà en base.");
    expect(b.lignes).toHaveLength(1);
    expect(b.lignes[0]!.catalogue.sha256Archive).toBe(createHash("sha256").update(octets).digest("hex"));
  });

  it("refuse un autre contenu sous une révision déjà rangée, et un fichier invalide", async () => {
    const b = base();
    await chargerCatalogueGlobe(b as never, dossier("a", JSON.stringify(contenu)));
    await expect(chargerCatalogueGlobe(b as never, dossier("b", JSON.stringify({ ...contenu, notices: [contenu.notices[0]] })))).rejects.toThrow(/nouvelle révision/);
    await expect(chargerCatalogueGlobe(b as never, dossier("c", JSON.stringify({ ...contenu, pays: [] })))).rejects.toThrow();
    expect(b.lignes).toHaveLength(1);
  });
});

it("réduire à des sources garde leurs seuls pays et producteurs, sans changer l'original", () => {
  const c = { ...contenu, sha256Archive: "a".repeat(64) } as CatalogueGlobe;
  const reduit = restreindreCatalogue(c, new Set(["b"]));
  expect(reduit.notices.map((n) => n.id)).toEqual(["b"]);
  expect(reduit.pays.map((p) => p.id)).toEqual(["P2"]);
  expect(reduit.fournisseurs.map((f) => f.id)).toEqual(["f2"]);
  expect(restreindreCatalogue(c, new Set()).notices).toEqual([]);
  expect(c.notices).toHaveLength(2);
});

describe("catalogue livré", () => {
  const sources = fileURLToPath(new URL("../../../../docs/geodata/sources/", import.meta.url));
  const livre = ContenuCatalogueGlobeSchema.parse(JSON.parse(readFileSync(join(sources, CHEMIN_CATALOGUE_GLOBE), "utf8")));

  it("compte 1 pays et 64 sources, sans catégorie devinée", () => {
    expect(livre.pays).toEqual([{ id: "MA", nom: "Maroc", marqueur: null }]);
    expect(livre.notices).toHaveLength(64);
    expect(livre.notices.filter((n) => n.lien === null)).toHaveLength(41);
    expect(livre.notices.every((n) => n.categories.length === 0 && n.derive === null)).toBe(true);
  });

  it("chaque notice reprend sa fiche qualifiée, rien d'autre", () => {
    for (const n of livre.notices) {
      const chemin = join(sources, `${n.id}.json`);
      expect(existsSync(chemin), n.id).toBe(true);
      const texte = readFileSync(chemin, "utf8");
      const fiche = JSON.parse(texte) as { cle: string; titre: string; producteur: string; theme: string; version: { licence: string; periode: string | null; droits: { consultation: string } } };
      expect({ cle: n.id, titre: n.titre, producteur: livre.fournisseurs.find((f) => f.id === n.fournisseurId)?.nom, theme: n.theme, licence: n.licenceDeclaree, periode: n.periodeDeclaree })
        .toEqual({ cle: fiche.cle, titre: fiche.titre, producteur: fiche.producteur, theme: fiche.theme, licence: fiche.version.licence, periode: fiche.version.periode ?? null });
      expect(fiche.version.droits.consultation, n.id).toBe("autorise");
      if (n.anneeDeclaree !== null) expect(String(n.anneeDeclaree)).toBe(fiche.version.periode);
      if (n.lien !== null) expect(texte, n.id).toContain(n.lien);
    }
  });
});
