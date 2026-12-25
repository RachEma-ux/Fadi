import { describe, expect, it } from "vitest";
import { ErreurGeoData } from "../client";
import { MESSAGES_AXONOMETRIE } from "../panneaux/diagramme/messages";
import { MOTIFS_ECHEC_AXONOMETRIE, echecAxonometrie } from "./echec-axonometrie";

const absente = MESSAGES_AXONOMETRIE.refus["geometrie-indisponible"];

describe("échec de lecture de la géométrie 3D (relecture P2-2)", () => {
  it("dit une coupure réseau et une erreur 500 comme une panne à réessayer", () => {
    for (const e of [new ErreurGeoData(0, "reseau", "Réseau indisponible"), new ErreurGeoData(500, "interne", "Erreur"), new TypeError("x")]) {
      const r = echecAxonometrie(e);
      expect(r).toEqual({ etat: "echec", motif: MOTIFS_ECHEC_AXONOMETRIE.panne, reessayer: true });
      expect(r.motif).not.toBe(absente);
    }
  });
  it("dit l'actualisation requise avec sa cause", () => {
    expect(echecAxonometrie(new ErreurGeoData(409, "actualisation_requise", "", { cause: "couche" })).motif).toBe(MOTIFS_ECHEC_AXONOMETRIE.couche);
    expect(echecAxonometrie(new ErreurGeoData(409, "actualisation_requise", "", { cause: "zone", revisionZone: 3 })).motif).toBe(MOTIFS_ECHEC_AXONOMETRIE.zone);
    expect(echecAxonometrie(new ErreurGeoData(409, "actualisation_requise", "", { cause: "composition" })).reessayer).toBe(false);
  });
  it("laisse réessayer quand la limite par minute est atteinte", () => {
    expect(echecAxonometrie(new ErreurGeoData(429, "trop_de_demandes", "Trop d'ouvertures."))).toEqual(
      { etat: "echec", motif: "Trop d'ouvertures.", reessayer: true });
  });
  it("reprend le refus du serveur", () => {
    expect(echecAxonometrie(new ErreurGeoData(403, "interdit", "Accès refusé à cette révision.")).motif).toBe("Accès refusé à cette révision.");
    expect(echecAxonometrie(new ErreurGeoData(404, "absent", " ")).motif).toBe(MOTIFS_ECHEC_AXONOMETRIE.refus);
  });
});
