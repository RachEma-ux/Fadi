import { modeleVide } from "@parcours/atelier-model";
import { describe, expect, it, vi } from "vitest";
import { fichierEtModele } from "./export-ifc";

/** Serveur simulé : sa révision avance quand un autre membre enregistre ; le client ne la connaît qu'en relisant. */
function banc({ ecran, serveur, avance = () => 0, lots = [] }: { ecran: number; serveur: number; avance?: (production: number) => number; lots?: unknown[] }) {
  let productions = 0, revision = serveur, vue = ecran;
  const modeles = new Map<number, ReturnType<typeof modeleVide>>();
  const modele = (r: number) => modeles.get(r) ?? modeles.set(r, modeleVide()).get(r)!;
  const client = {
    demarrage: Promise.resolve(), envoyer: vi.fn(async () => {}),
    relireServeur: vi.fn(async () => { vue = revision; }),
    getSnapshot: () => ({ etat: modele(vue), revisionServeur: vue, lots }),
  };
  const produire = vi.fn(async () => { const f = { revision }; revision += avance(++productions); return f; });
  return { client, produire, modele };
}

describe("fichier IFC et rapport de la même révision", () => {
  it("même révision : aucun aller-retour de plus", async () => {
    const b = banc({ ecran: 4, serveur: 4 });
    const r = await fichierEtModele(b.client, b.produire);
    expect(r.etat).toBe(b.modele(4));
    expect(b.client.relireServeur).not.toHaveBeenCalled();
  });

  it("un autre membre a enregistré avant l'export : le modèle est relu à la révision du fichier", async () => {
    const b = banc({ ecran: 4, serveur: 6 });
    const r = await fichierEtModele(b.client, b.produire);
    expect(r.fichier.revision).toBe(6);
    expect(r.etat).toBe(b.modele(6));
    expect(b.produire).toHaveBeenCalledTimes(1);
  });

  it("le modèle avance pendant l'export : le fichier est redemandé, jamais décrit par une autre révision", async () => {
    const b = banc({ ecran: 4, serveur: 5, avance: (n) => (n === 1 ? 1 : 0) });
    const r = await fichierEtModele(b.client, b.produire);
    expect(r.fichier.revision).toBe(6);
    expect(r.etat).toBe(b.modele(6));
  });

  it("le modèle avance sans cesse, ou la révision du fichier manque : arrêt expliqué", async () => {
    const b = banc({ ecran: 4, serveur: 5, avance: () => 1 });
    b.client.envoyer.mockImplementation(async () => { await b.produire(); });
    await expect(fichierEtModele(b.client, b.produire)).rejects.toThrow(/aucun fichier n'a été enregistré/);
    const sans = banc({ ecran: 4, serveur: 4 });
    await expect(fichierEtModele(sans.client, async () => ({ revision: Number.NaN }))).rejects.toThrow(/Relancez l'export/);
  });

  it("modification locale non envoyée : refus avant de produire le fichier", async () => {
    const b = banc({ ecran: 4, serveur: 4, lots: [{}] });
    await expect(fichierEtModele(b.client, b.produire)).rejects.toThrow(/1 modification pas encore enregistrée/);
    expect(b.produire).not.toHaveBeenCalled();
  });
});
