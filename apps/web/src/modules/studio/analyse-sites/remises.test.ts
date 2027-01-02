import { describe, expect, it } from "vitest";
import { lireRemises, nomDestinataire, situationRemise, type Remise, type RemisesLues } from "./remises";

const planche = { id: "p1", nom: "Planche", etude: null, etudeNom: null };
const autre = { id: "p2", nom: "Autre", etude: null, etudeNom: null };
const remise = (id: string, revision: number, destination = planche, retireeLe: string | null = null): Remise =>
  ({ id, revision, producteur: "00", destination, envoyeeLe: "2026-12-25T10:00:00.000Z", retireeLe, revisionsRemises: 1 });
const lues = (x: Partial<RemisesLues> = {}): RemisesLues =>
  ({ remises: [], anterieures: [], destinations: { "00": [planche], "01": [], "04": [] }, export: true, motif: null, ...x });

describe("remises pour consultation : lecture et état", () => {
  it("lit une réponse complète et refuse une réponse mal formée", () => {
    const brut = lues({ remises: [remise("1", 2)] });
    expect(lireRemises(JSON.parse(JSON.stringify(brut)))).toEqual(brut);
    for (const faux of [null, {}, { ...brut, export: "oui" }, { ...brut, motif: "" }, { ...brut, destinations: { "00": [], "01": [] } },
      { ...brut, remises: [{ ...remise("1", 2), envoyeeLe: "hier" }] }, { ...brut, remises: [{ ...remise("1", 2), producteur: "06" }] }]) {
      expect(lireRemises(faux)).toBeNull();
    }
  });

  it("dit l'état du destinataire", () => {
    const etat = (x: Partial<RemisesLues>) => situationRemise(lues(x), "00").etat;
    expect(etat({})).toBe("non-envoyee");
    expect(etat({ destinations: { "00": [], "01": [], "04": [] } })).toBe("sans-destinataire");
    expect(etat({ remises: [remise("1", 2)] })).toBe("recue");
    expect(etat({ anterieures: [remise("1", 1)] })).toBe("nouvelle-revision");
    expect(etat({ remises: [remise("1", 2, planche, "2026-12-25T11:00:00.000Z")] })).toBe("retiree");
    expect(etat({ export: false })).toBe("refuse");
    expect(etat({ motif: "source_reference_unavailable" })).toBe("refuse");
    expect(etat({ motif: "source_reference_unavailable", remises: [remise("1", 2)] })).toBe("suspendue");
    // Reçue par une Planche, elle peut encore partir vers une autre ; l'état de 01 n'en dépend pas.
    const deux = lues({ remises: [remise("1", 2)], destinations: { "00": [planche, autre], "01": [], "04": [{ id: "d1", nom: "Dossier", etude: "e", etudeNom: "Étude" }] } });
    expect(situationRemise(deux, "00").restantes).toEqual([autre]);
    expect(situationRemise(deux, "01").etat).toBe("sans-destinataire");
    expect(situationRemise(deux, "04").etat).toBe("non-envoyee");
  });

  it("propose d'abord le destinataire qui a une révision plus ancienne, et garde son reçu", () => {
    const s = situationRemise(lues({ anterieures: [remise("1", 1, autre)], destinations: { "00": [planche, autre], "01": [], "04": [] } }), "00");
    expect(s.restantes.map((d) => d.id)).toEqual(["p2", "p1"]);
    expect(s.recus.map((r) => r.revision)).toEqual([1]);
  });

  it("nomme un dessin par son étude et sa variante", () => {
    expect(nomDestinataire(planche)).toBe("Planche");
    expect(nomDestinataire({ id: "v", nom: "Variante", etude: "e", etudeNom: "Étude" })).toBe("Étude · Variante");
  });
});
