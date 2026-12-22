import { describe, expect, it } from "vitest";
import { TRACES_INFOS_MAX, fusionnerRegistres, lireInfosPlancheCompte, lireRegistreCompte, lireTracesInfos, memesRegistres, registreCompte, reunirInfosCompte, tracerInfos } from "./versions-compte.js";
import { registreVide, type Jalon, type RegistreVersions } from "./versions-l7.js";

const jalon = (id: string, date: string): Jalon => ({ id, nom: id, date, statut: "", indice: "", empreinte: "a".repeat(64), objets: 1 });

describe("F19, jalons sur le compte", () => {
  it("la marque « session » posée d'un côté reste, quoi que dise l'autre", () => {
    const nue = { altitudeRef: null }, marquee = { altitudeRef: null, session: true as const };
    expect(reunirInfosCompte(marquee, nue, null).session).toBe(true);
    expect(reunirInfosCompte(marquee, nue, marquee).session).toBe(true);
    expect(reunirInfosCompte(nue, marquee, nue).session).toBe(true);
    expect("session" in reunirInfosCompte(nue, nue, null)).toBe(false);
  });

  it("relit les informations de la Planche, sans rien compléter, et refuse une forme fautive", () => {
    expect(lireInfosPlancheCompte({ altitudeRef: null })).toEqual({ altitudeRef: null });
    expect(lireInfosPlancheCompte({ altitudeRef: 412.5, origine: { planche: "p-1", nomPlanche: "Esquisse", jalon: "j-1", nomJalon: "Permis" }, brouillonDe: "p-0" })).toEqual({ altitudeRef: 412.5, origine: { planche: "p-1", nomPlanche: "Esquisse", jalon: "j-1", nomJalon: "Permis" }, brouillonDe: "p-0" });
    expect(lireInfosPlancheCompte({ altitudeRef: null, session: true })).toEqual({ altitudeRef: null, session: true });
    expect(lireInfosPlancheCompte({ altitudeRef: null, session: "non" })).toBeNull();
    expect(lireInfosPlancheCompte({})).toBeNull();
    expect(lireInfosPlancheCompte({ altitudeRef: "412" })).toBeNull();
    expect(lireInfosPlancheCompte({ altitudeRef: null, origine: { planche: "p 1", nomPlanche: "x" } })).toBeNull();
    expect(lireInfosPlancheCompte({ altitudeRef: null, brouillonDe: "../x" })).toBeNull();
  });

  it("le registre fait l'aller et retour sous la forme envoyée ; une forme fautive est refusée", () => {
    const r: RegistreVersions = { jalons: [jalon("j-1", "2026-11-30T10:00:00Z")], emissions: [] };
    expect(lireRegistreCompte(registreCompte(r))).toEqual(r);
    expect(lireRegistreCompte({ jalons: [], emissions: [] })).toBeNull();
    expect(lireRegistreCompte({ ...registreCompte(r), jalons: [{ id: "j" }] })).toBeNull();
  });

  it("deux appareils posent chacun un jalon : la réunion garde les deux, du plus récent au plus ancien, sans doublon", () => {
    const a: RegistreVersions = { jalons: [jalon("j-a", "2026-11-30T10:00:00Z"), jalon("j-0", "2026-11-29T10:00:00Z")], emissions: [{ id: "e-1", date: "2026-11-30T09:00:00Z", jalon: null, indice: "", format: "IFC", fichier: "a.ifc", genre: "emission", destinataire: "Bureau" }] };
    const b: RegistreVersions = { jalons: [jalon("j-b", "2026-11-30T11:00:00Z"), jalon("j-0", "2026-11-29T10:00:00Z")], emissions: [{ id: "e-1", date: "2026-11-30T09:00:00Z", jalon: null, indice: "", format: "IFC", fichier: "a.ifc", genre: "emission", destinataire: null }] };
    const f = fusionnerRegistres(a, b);
    expect(f.jalons.map((j) => j.id)).toEqual(["j-b", "j-a", "j-0"]);
    expect(f.emissions).toHaveLength(1);
    expect(f.emissions[0]!.destinataire).toBe("Bureau");
    expect(memesRegistres(fusionnerRegistres(f, registreVide()), f)).toBe(true);
    expect(memesRegistres(f, a)).toBe(false);
  });
});

describe("informations du compte : « non lu » n'est jamais « vide »", () => {
  const connu = { altitudeRef: 42.84, altitudeQualite: { systemeVertical: "EGM2008", statut: "estimee" as const } };
  const origine = { planche: "p0", nomPlanche: "Origine" };

  it("sans base, rien de connu ne s'efface ; une valeur saisie passe", () => {
    expect(reunirInfosCompte({ ...connu, origine, brouillonDe: "p0" }, { altitudeRef: null }, null)).toEqual({ ...connu, origine, brouillonDe: "p0" });
    expect(reunirInfosCompte(connu, { altitudeRef: 42.84 }, null)).toEqual(connu);
    expect(reunirInfosCompte(connu, { altitudeRef: 50 }, null)).toEqual({ altitudeRef: 50 });
    expect(reunirInfosCompte(null, connu, null)).toEqual(connu);
    // Un brouillon devenu variante n'est plus un brouillon.
    expect(reunirInfosCompte({ ...connu, brouillonDe: "p0" }, { altitudeRef: null, origine }, null)).toEqual({ ...connu, origine });
  });

  it("avec une base, seul ce qui a changé ici l'emporte, effacement compris", () => {
    expect(reunirInfosCompte(connu, { altitudeRef: null }, { altitudeRef: null })).toEqual(connu);
    expect(reunirInfosCompte(connu, { altitudeRef: null }, connu)).toEqual({ altitudeRef: null });
    expect(reunirInfosCompte({ altitudeRef: 50, origine }, connu, connu)).toEqual({ altitudeRef: 50, origine });
    // On ne retire que ce qu'on a vu : base jamais lue du compte (14 saisi puis annulé) ou périmée.
    expect(reunirInfosCompte(connu, { altitudeRef: null }, { altitudeRef: 14 })).toEqual(connu);
    // Le statut seul est un changement ; l'altitude et sa qualité restent ensemble.
    const declaree = { altitudeRef: 42.84, altitudeQualite: { systemeVertical: "EGM2008", statut: "declaree" as const } };
    expect(reunirInfosCompte(connu, declaree, connu)).toEqual(declaree);
  });

  it("une valeur connue changée laisse sa trace, bornée ; une première valeur n'en laisse pas", () => {
    expect(tracerInfos([], null, connu, "d1")).toEqual([]);
    expect(tracerInfos([], { altitudeRef: null }, connu, "d1")).toEqual([]);
    const t = tracerInfos([], connu, { altitudeRef: null }, "d2");
    expect(t).toEqual([{ le: "d2", champ: "altitude", geste: "efface", avant: connu }]);
    expect(lireTracesInfos(JSON.parse(JSON.stringify([...t, { le: 3 }, null])))).toEqual(t);
    let l = t;
    for (let i = 0; i < 30; i++) l = tracerInfos(l, { altitudeRef: i }, { altitudeRef: i + 1 }, `e${i}`);
    expect(l).toHaveLength(TRACES_INFOS_MAX);
    expect(l[0]).toEqual({ le: "e29", champ: "altitude", geste: "remplace", avant: { altitudeRef: 29 } });
  });
});
