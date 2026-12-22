import { describe, expect, it } from "vitest";
import { creerRepriseEnvoi } from "./reprise-envoi";

/** Simule le crochet d'enregistrement : compte les envois réellement lancés. */
function banc() {
  const r = creerRepriseEnvoi();
  let envois = 0, envoiEnCours = false, enveloppe = true, enLigne = false;
  return {
    get envois() { return envois; },
    set enveloppe(v: boolean) { enveloppe = v; },
    set enLigne(v: boolean) { enLigne = v; },
    debutEnvoi() { envoiEnCours = true; envois++; },
    retour() { enLigne = true; if (r.retourEnLigne({ enveloppe, envoiEnCours }) === "envoyer") this.debutEnvoi(); },
    fin() { envoiEnCours = false; if (r.finEnvoi({ enveloppe, enLigne, actif: true })) this.debutEnvoi(); },
  };
}

describe("reprise des enveloppes au retour du réseau (E-16)", () => {
  it("le réseau revient pendant l'écriture de l'enveloppe : l'envoi repart une seule fois à la fin", () => {
    const b = banc();
    b.debutEnvoi(); // « Enregistrer » hors ligne : le POST échoue, l'enveloppe s'écrit sur l'appareil
    b.retour(); // le réseau revient pendant cette écriture
    expect(b.envois).toBe(1);
    b.fin();
    expect(b.envois).toBe(2);
    b.fin(); // fin du renvoi : rien de plus
    expect(b.envois).toBe(2);
  });

  it("retour du réseau sans envoi en cours : envoi immédiat, et rien de plus à la fin", () => {
    const b = banc();
    b.retour();
    expect(b.envois).toBe(1);
    b.fin();
    expect(b.envois).toBe(1);
  });

  it("deux retours du réseau pendant le même envoi : un seul renvoi", () => {
    const b = banc();
    b.debutEnvoi();
    b.retour();
    b.enLigne = false;
    b.retour();
    b.fin();
    expect(b.envois).toBe(2);
  });

  it("réseau reperdu avant la fin de l'envoi : rien ne part, le retour suivant relance", () => {
    const b = banc();
    b.debutEnvoi();
    b.retour();
    b.enLigne = false;
    b.fin();
    expect(b.envois).toBe(1);
    b.retour();
    expect(b.envois).toBe(2);
  });

  it("conflit 409 ou session expirée pendant l'envoi : l'enveloppe est retirée, rien ne repart", () => {
    for (const _motif of ["409 stale_revision", "401 authentication_required"]) {
      const b = banc();
      b.debutEnvoi();
      b.retour();
      b.enveloppe = false; // la réponse retire l'enveloppe (conflit conservé, ou session perdue)
      b.fin();
      expect(b.envois).toBe(1);
    }
  });

  it("aucune enveloppe : le retour du réseau ne fait rien", () => {
    const b = banc();
    b.enveloppe = false;
    b.retour();
    b.fin();
    expect(b.envois).toBe(0);
  });

  it("page fermée avant la fin : rien ne repart", () => {
    const r = creerRepriseEnvoi();
    expect(r.retourEnLigne({ enveloppe: true, envoiEnCours: true })).toBe("attendre");
    expect(r.finEnvoi({ enveloppe: true, enLigne: true, actif: false })).toBe(false);
  });
});
