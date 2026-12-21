import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USAGES } from "@parcours/geodata-model";
import { qualifierPrix, refusPrix, type PreuvePrix } from "./qualification.js";
import { resoudreFicheQualifiee } from "../acquisitions/fiches.js";
import { lireRegistrePrix } from "./registre.js";

const lire = (nom: string) => readFileSync(new URL("../../../../../../docs/geodata/sources/" + nom, import.meta.url));
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const registre = lire("prix/prix-sources.json");
const fiche = lire("feenway-barometre-casablanca.json");
const preuve: PreuvePrix = {
  cle: "feenway-barometre", statut: "active", produit: "agregat-publie",
  fiche_geodata: "feenway-barometre-casablanca", registre, fiche,
  jour: "2026-12-20", empreinte_registre: sha(registre),
};
const verifier = (p: Partial<PreuvePrix>) => qualifierPrix({ ...preuve, ...p }, preuve.produit);

describe("G02 — preuve par produit et par édition", () => {
  it("relie les huit usages de la fiche livrée à l'agrégat seul", () => {
    const f = resoudreFicheQualifiee(preuve.fiche_geodata!);
    expect(f.prix).toBe(true);
    const q = qualifierPrix(preuve, preuve.produit, f.empreinteFiche!);
    expect(q).toMatchObject({ ok: true, edition: sha(fiche), attribution: expect.stringContaining("FeenWay") });
    expect(refusPrix(q, USAGES)).toBeNull();
    expect(qualifierPrix(preuve, "observations").ok).toBe(false);
    expect(qualifierPrix(preuve, preuve.produit, "a".repeat(64)).ok).toBe(false);
  });

  it("aucun autre produit du registre ne peut hériter de la preuve, même après changement du statut en base", () => {
    const autres = JSON.parse(registre.toString()).sources.filter((s: PreuvePrix) => s.cle !== preuve.cle);
    expect(autres).toHaveLength(8);
    for (const s of autres) {
      expect(qualifierPrix({ ...preuve, cle: s.cle, produit: s.produit }, s.produit).ok).toBe(false);
    }
  });

  it("relit le statut et la date à la reprise, sans confondre absence et autorisation", () => {
    expect(verifier({ jour: "2027-01-30" }).ok).toBe(true);
    expect(verifier({ jour: "2027-01-31" })).toEqual({ ok: false, motif: "revue" });
    for (const p of [{ statut: "suspendue" }, { jour: "2026-02-30" }, { jour: "2026-10-30" },
      { registre: null }, { empreinte_registre: null }, { fiche: null }, { fiche_geodata: null },
      { fiche: Buffer.concat([fiche, Buffer.from(" ")]) }]) expect(verifier(p).ok).toBe(false);
  });

  it("un droit manquant, refusé ou illisible ne ferme que les opérations qui l'exigent", () => {
    for (const valeur of [undefined, "refuse", "inconnu", true]) {
      const f = JSON.parse(fiche.toString());
      f.version.droits.export = valeur;
      const b = Buffer.from(JSON.stringify(f));
      const r = JSON.parse(registre.toString());
      r.sources.find((s: PreuvePrix) => s.cle === preuve.cle).empreinteFiche = sha(b);
      const archive = Buffer.from(JSON.stringify(r));
      const q = verifier({ registre: archive, empreinte_registre: sha(archive), fiche: b });
      expect(refusPrix(q, ["consultation"])).toBeNull();
      expect(refusPrix(q, ["consultation", "export"])).toBe("export");
    }
  });
});

it("une restriction sourcée peut réduire les droits, jamais les étendre", () => {
  const brut = JSON.parse(registre.toString());
  const sources = lireRegistrePrix(brut).sources;
  expect(sources.find(s => s.cle === "mubawab")?.restrictions).toEqual(["commercial", "telechargement"]);
  expect(sources.every(s => s.avisJuridique === null)).toBe(true);
  const active = brut.sources.find((s: PreuvePrix) => s.cle === preuve.cle);
  active.restrictions = ["commercial"];
  expect(() => lireRegistrePrix(brut)).toThrow(/restrictions/);
  active.referenceRestrictions = "Restriction synthétique pour essai";
  const archive = Buffer.from(JSON.stringify(brut));
  const q = verifier({ registre: archive, empreinte_registre: sha(archive) });
  expect(refusPrix(q, ["commercial"])).toBe("commercial");
  expect(refusPrix(q, ["consultation"])).toBeNull();
  delete active.empreinteFiche;
  expect(() => lireRegistrePrix(brut)).toThrow(/empreinteFiche/);
});
