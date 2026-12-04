import { describe, expect, it } from "vitest";
import { fusionnerRegistres, lireInfosPlancheCompte, lireRegistreCompte, memesRegistres, registreCompte } from "./versions-compte.js";
import { registreVide, type Jalon, type RegistreVersions } from "./versions-l7.js";

const jalon = (id: string, date: string): Jalon => ({ id, nom: id, date, statut: "", indice: "", empreinte: "a".repeat(64), objets: 1 });

describe("F19, jalons sur le compte", () => {
  it("relit les informations de la Planche, sans rien compléter, et refuse une forme fautive", () => {
    expect(lireInfosPlancheCompte({ altitudeRef: null })).toEqual({ altitudeRef: null });
    expect(lireInfosPlancheCompte({ altitudeRef: 412.5, origine: { planche: "p-1", nomPlanche: "Esquisse", jalon: "j-1", nomJalon: "Permis" }, brouillonDe: "p-0" })).toEqual({ altitudeRef: 412.5, origine: { planche: "p-1", nomPlanche: "Esquisse", jalon: "j-1", nomJalon: "Permis" }, brouillonDe: "p-0" });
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
