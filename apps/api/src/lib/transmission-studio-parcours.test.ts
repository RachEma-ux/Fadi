import { describe, expect, it, vi } from "vitest";
import { FORMAT_K4, FORMAT_K5, type ContratK4, type ContratK5, type DecisionK4, type DecisionK5 } from "@parcours/domain-model";
import type { Tx } from "./step-rows.js";
import { qualifierElementPortfolio, type AutoritePortfolio, type SourcePortfolio } from "./transmission-studio-parcours.js";
import { controlerMigration } from "../db/migrations-lint.js";
import { readFileSync } from "node:fs";

const domaine = { dossier: "A", projetStudio: "A", utilisateur: "utilisateur" };
const tx = {} as Tx;
const h = (c: string) => c.repeat(64);
const etude = { projet: "A", etude: "S", variante: "V", revision: "R1" };
const modele = { origine: "planche", id: "PL", revision: 2 } as const;
const k5: ContratK5 = {
  format: FORMAT_K5, decision: "a5", dossier: "A", projetStudio: "A",
  etudes: [{ ref: etude, empreinte: h("a") }],
  conclusions: [{ id: "C1", source: etude, texte: "Conclusion originale.", empreinte: h("b") }, { id: "C2", source: etude, texte: "Seconde conclusion.", empreinte: h("c") }],
};
const k4: ContratK4 = {
  format: FORMAT_K4, decision: "a4", dossier: "A", modeles: [{ ref: modele, sha256: h("d") }],
  livrables: [{ id: "L", revision: 1, modele, format: "pdf", sha256: h("e") }],
};
const decision5: DecisionK5 = { dossier: "A", projetStudio: "A", id: "a5", etat: "approuvee", etudes: k5.etudes, conclusions: k5.conclusions };
const decision4: DecisionK4 = { dossier: "A", id: "a4", etat: "approuvee", modeles: k4.modeles, livrables: k4.livrables };
const id5 = { famille: "k5", decision: "a5" } as const;
const id4 = { famille: "k4", decision: "a4" } as const;
const k5Source: SourcePortfolio = { contrat: k5, titre: "Étude 1", revision: "R1", chemin: "/studio/projets/A/etudes/S/variantes/V?revision=R1" };
const k4Source: SourcePortfolio = { contrat: k4, titre: "Planche 2", revision: 2, chemin: "/projets/A?module=documents" };
const make = (dec: Awaited<ReturnType<AutoritePortfolio["decision"]>>, src: SourcePortfolio | null) => ({
  familles: ["k4", "k5"],
  identifiants: vi.fn(async () => [id5, id4]),
  source: vi.fn(async () => src),
  decision: vi.fn(async () => dec),
} satisfies AutoritePortfolio);

describe("S04/P01 — dossiers, décisions et source indépendants", () => {
  it("retient les conclusions exactes et le lien privé vers la révision K5", async () => {
    const a = make({ famille: "k5", decision: decision5 }, k5Source);
    const x = await qualifierElementPortfolio(tx, a, domaine, id5);
    expect(x).toMatchObject({ titre: "Étude 1", revision: "R1", chemin: k5Source.chemin, ref: { decision: "a5", famille: "k5", sha256: expect.stringMatching(/^[a-f0-9]{64}$/) }, conclusions: ["Conclusion originale.", "Seconde conclusion."] });
    expect(a.decision).toHaveBeenCalledWith(tx, domaine, id5);
    expect(a.source).toHaveBeenCalledWith(tx, domaine, id5);
  });

  it("accepte K4 séparément sans URL de téléchargement ni conclusion inventée", async () => {
    const a = make({ famille: "k4", decision: decision4 }, k4Source);
    expect(await qualifierElementPortfolio(tx, a, domaine, id4)).toMatchObject({ titre: "Planche 2", revision: 2, chemin: k4Source.chemin, ref: { famille: "k4", decision: "a4" } });
    expect(await qualifierElementPortfolio(tx, a, domaine, id5)).toBeNull();
  });

  it("rejette hypothèse S03, exemple sans autorité, approbation retirée et révision manquante", async () => {
    const absent = make(null, { ...k5Source, contrat: { titre: "Scénario A", categorie: "hypothese" } });
    expect(await qualifierElementPortfolio(tx, absent, domaine, id5)).toBeNull();
    expect(absent.source).not.toHaveBeenCalled();
    for (const etat of ["retiree", "perimee", "non-validee"] as const) {
      expect(await qualifierElementPortfolio(tx, make({ famille: "k5", decision: { ...decision5, etat } }, k5Source), domaine, id5)).toBeNull();
    }
    expect(await qualifierElementPortfolio(tx, make({ famille: "k5", decision: decision5 }, null), domaine, id5)).toBeNull();
  });

  it("n’interroge pas un registre K4 absent tandis que K5 fonctionne", async () => {
    const a: AutoritePortfolio = { ...make({ famille: "k5", decision: decision5 }, k5Source), familles: ["k5"] };
    expect(await qualifierElementPortfolio(tx, a, domaine, id4)).toBeNull();
    expect(a.decision).not.toHaveBeenCalled();
    expect(await qualifierElementPortfolio(tx, a, domaine, id5)).not.toBeNull();
  });

  it("ne traite pas un dossier étranger ni un autre projet Studio comme le dossier courant", async () => {
    const a = make({ famille: "k5", decision: decision5 }, k5Source);
    expect(await qualifierElementPortfolio(tx, a, { ...domaine, dossier: "B" }, id5)).toBeNull();
    expect(await qualifierElementPortfolio(tx, a, { ...domaine, projetStudio: "B" }, id5)).toBeNull();
  });

  it("rejette conclusion modifiée malgré la même empreinte, ajout, format et révision substitués", async () => {
    const dec = { famille: "k5", decision: decision5 } as const;
    for (const contrat of [
      { ...k5, conclusions: [{ ...k5.conclusions[0], texte: "Autre conclusion." }, k5.conclusions[1]] },
      { ...k5, conclusions: [...k5.conclusions, { ...k5.conclusions[0], id: "C3" }] },
      { ...k5, format: "studio-vers-parcours/2" },
      { ...k5, etudes: [{ ...k5.etudes[0], ref: { ...etude, revision: "R2" } }] },
    ]) {
      expect(await qualifierElementPortfolio(tx, make(dec, { ...k5Source, contrat }), domaine, id5)).toBeNull();
    }
    expect(await qualifierElementPortfolio(tx, make(dec, { ...k5Source, revision: "R2" }), domaine, id5)).toBeNull();
  });

  it("refuse la variante voisine et un fichier K4 en dehors de la navigation native", async () => {
    expect(await qualifierElementPortfolio(tx, make({ famille: "k5", decision: decision5 }, { ...k5Source, chemin: "/studio/projets/B/etudes/S/variantes/V?revision=R1" }), domaine, id5)).toMatchObject({ chemin: null });
    expect(await qualifierElementPortfolio(tx, make({ famille: "k5", decision: decision5 }, { ...k5Source, chemin: "/studio/projets/A/etudes/S/variantes/V" }), domaine, id5)).toMatchObject({ chemin: null });
    expect(await qualifierElementPortfolio(tx, make({ famille: "k4", decision: decision4 }, { ...k4Source, chemin: "https://sinon.test/fichier.pdf" }), domaine, id4)).toMatchObject({ chemin: null });
  });

  it("fige l'empreinte même si le registre réordonne les objets et distingue le renommage", async () => {
    const dec = { famille: "k5", decision: decision5 } as const;
    const lire = (s: SourcePortfolio) => qualifierElementPortfolio(tx, make(dec, s), domaine, id5);
    const a = await lire(k5Source);
    const b = await lire({ ...k5Source, contrat: { ...k5, conclusions: [...k5.conclusions].reverse() } });
    const c = await lire({ ...k5Source, titre: "Nouveau titre" });
    expect(a?.ref.sha256).toBe(b?.ref.sha256);
    expect(a?.ref.sha256).not.toBe(c?.ref.sha256);
  });
});

it("migration 0042 additive, conforme au lint BD-2.5", () => {
  const fichier = new URL("../db/migrations/0042_portfolio_projet.sql", import.meta.url);
  expect(controlerMigration("0042_portfolio_projet.sql", readFileSync(fichier, "utf8"))).toEqual([]);
});
