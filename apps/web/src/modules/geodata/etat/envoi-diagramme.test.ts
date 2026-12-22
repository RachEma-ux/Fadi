import { describe, expect, it, vi } from "vitest";
import { ErreurGeoData } from "../client";
import { EnregistrementIncertain, envoyerRevision, type AccesRevisions, type CorpsRevision, type EnvoiEnAttente } from "./envoi-diagramme";

type Ligne = { id: string; revision: number; nom: string };
/** Serveur d'essai : même règle que l'API (clé de demande, révision suivante, conflit), avec des réponses perdues à la demande. */
function serveur() {
  const lignes: Ligne[] = [], parCle = new Map<string, Ligne>();
  let perdre = false;
  const acces: AccesRevisions<Ligne> = {
    envoyer: vi.fn(async (corps: CorpsRevision, cle: string) => {
      const { precedent } = corps;
      let l = parCle.get(cle);
      if (!l) {
        const courante = precedent && Math.max(...lignes.filter((x) => x.id === precedent.id).map((x) => x.revision));
        if (precedent && courante !== precedent.revision) throw new ErreurGeoData(409, "conflit", "autre révision");
        l = { id: precedent?.id ?? `d${lignes.length + 1}`, revision: (precedent?.revision ?? 0) + 1, nom: String(corps["nom"]) };
        lignes.push(l);
        parCle.set(cle, l);
      }
      if (perdre) { perdre = false; throw new ErreurGeoData(0, "reseau", "coupé"); }
      return l;
    }),
    enregistree: vi.fn(async (e: EnvoiEnAttente) => parCle.has(e.cle)),
  };
  return { acces, lignes, perdreLaReponse: () => { perdre = true; } };
}
const attenteDe = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(EnregistrementIncertain);
  return (e as EnregistrementIncertain).envoi;
};

describe("réponse perdue à l'enregistrement d'un diagramme (GDE-L06)", () => {
  it("un nouvel essai retrouve le diagramme enregistré, sans doublon ni nouveau calcul", async () => {
    const s = serveur(), corps = vi.fn(async () => ({ nom: "Gamma" }));
    s.perdreLaReponse();
    const attente = await attenteDe(envoyerRevision(s.acces, undefined, "e1", corps));
    expect(await envoyerRevision(s.acces, attente, "e1", corps)).toMatchObject({ id: "d1", revision: 1 });
    expect(s.lignes).toHaveLength(1);
    expect(corps).toHaveBeenCalledTimes(1);
  });

  it("avec un brouillon, l'essai suivant n'entre pas en conflit avec sa propre révision", async () => {
    const s = serveur();
    const v1 = (await envoyerRevision(s.acces, undefined, "e0", async () => ({ nom: "Delta" })))!;
    const corps = async () => ({ nom: "Delta", precedent: { id: v1.id, revision: v1.revision } });
    s.perdreLaReponse();
    const attente = await attenteDe(envoyerRevision(s.acces, undefined, "e1", corps));
    expect(await envoyerRevision(s.acces, attente, "e1", corps)).toMatchObject({ id: v1.id, revision: 2 });
    expect(s.lignes).toHaveLength(2);
  });

  it("modifié depuis : devient la révision suivante de ce qui a été enregistré, ou une création si rien ne l'a été", async () => {
    const s = serveur();
    s.perdreLaReponse();
    const attente = await attenteDe(envoyerRevision(s.acces, undefined, "e1", async () => ({ nom: "Gamma" })));
    expect(await envoyerRevision(s.acces, attente, "e2", async () => ({ nom: "Gamma bis" }))).toMatchObject({ id: "d1", revision: 2 });
    const jamais: EnvoiEnAttente = { cle: "jamais-recue", signature: "e3", corps: { nom: "Zeta" } };
    expect(await envoyerRevision(s.acces, jamais, "e4", async () => ({ nom: "Zeta bis" }))).toMatchObject({ id: "d3", revision: 1 });
  });

  it("un refus net reste un refus, et rien ne part sans corps", async () => {
    const s = serveur();
    vi.mocked(s.acces.envoyer).mockRejectedValueOnce(new ErreurGeoData(422, "resultat_indisponible", "refus"));
    await expect(envoyerRevision(s.acces, undefined, "e1", async () => ({}))).rejects.toMatchObject({ statut: 422 });
    expect(await envoyerRevision(s.acces, undefined, "e1", async () => null)).toBeNull();
  });
});
