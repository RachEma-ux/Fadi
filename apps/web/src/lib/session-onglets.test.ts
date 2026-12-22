import { describe, expect, it, vi } from "vitest";
import { CLE_DERNIER_COMPTE, ecouterCompteAutreOnglet, estChangementCompte } from "./session-onglets";

/** Contre-revue de A (P2, T11) : changement de compte vu depuis un autre onglet. */
const evenement = (key: string | null, oldValue: string | null, newValue: string | null) => Object.assign(new Event("storage"), { key, oldValue, newValue });
const compte = (id: string) => JSON.stringify({ id, email: `${id}@example.org` });

describe("changement de compte dans un autre onglet", () => {
  it("déconnexion, autre compte ou stockage vidé : changement ; même compte ou autre clé : rien", () => {
    expect(estChangementCompte({ key: CLE_DERNIER_COMPTE, oldValue: compte("A"), newValue: null })).toBe(true);
    expect(estChangementCompte({ key: CLE_DERNIER_COMPTE, oldValue: compte("A"), newValue: compte("B") })).toBe(true);
    expect(estChangementCompte({ key: CLE_DERNIER_COMPTE, oldValue: null, newValue: compte("B") })).toBe(true);
    expect(estChangementCompte({ key: null, oldValue: null, newValue: null })).toBe(true);
    expect(estChangementCompte({ key: CLE_DERNIER_COMPTE, oldValue: compte("A"), newValue: JSON.stringify({ id: "A", displayName: "x" }) })).toBe(false);
    expect(estChangementCompte({ key: "fadi.autre", oldValue: "1", newValue: "2" })).toBe(false);
  });

  it("l'écoute appelle le rappel seulement pour un changement de compte, et se retire", () => {
    const onglet = new EventTarget();
    const rappel = vi.fn();
    const retirer = ecouterCompteAutreOnglet(onglet, rappel);
    onglet.dispatchEvent(evenement("fadi.autre", "1", "2"));
    expect(rappel).not.toHaveBeenCalled();
    onglet.dispatchEvent(evenement(CLE_DERNIER_COMPTE, compte("A"), compte("B")));
    expect(rappel).toHaveBeenCalledTimes(1);
    retirer();
    onglet.dispatchEvent(evenement(CLE_DERNIER_COMPTE, compte("B"), null));
    expect(rappel).toHaveBeenCalledTimes(1);
  });

  it("même clé que l'application et Parcelle", async () => {
    const { readFileSync } = await import("node:fs");
    const { join, dirname } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const ici = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(ici, "auth-context.tsx"), "utf8")).toContain(`LAST_USER_KEY = "${CLE_DERNIER_COMPTE}"`);
    expect(readFileSync(join(ici, "../../public/parcelle/index.html"), "utf8")).toContain(`e.key==='${CLE_DERNIER_COMPTE}'`);
  });
});
