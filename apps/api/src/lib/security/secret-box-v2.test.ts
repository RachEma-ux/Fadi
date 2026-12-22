import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { aResceller, EncryptionUnavailable, kidDe, openSecret, ouvrir, sceller, sealSecret, type ClesChiffrement } from "./secret-box.js";

/** T11-1 : secrets des fournisseurs de cartes scellés en v2 (identifiant de clé, données associées à la ligne). */
const k1 = randomBytes(32);
const k2 = randomBytes(32);
const avec = (courante: Buffer | null, precedente: Buffer | null = null): ClesChiffrement => ({ courante, precedente });
const LIEN = "fournisseurs_carte_secrets:osm-relais:cle-api";

describe("secret-box v2", () => {
  it("scelle puis ouvre avec la même clé et le même lien ; la valeur n'apparaît pas dans le scellé", () => {
    const s = sceller("valeur-de-recette", LIEN, avec(k1));
    expect(s.startsWith(`v2.${kidDe(k1)}.`)).toBe(true);
    expect(s).not.toContain("valeur-de-recette");
    expect(ouvrir(s, LIEN, avec(k1))).toBe("valeur-de-recette");
  });

  it("un scellé recopié dans une autre ligne (autre lien) ne s'ouvre pas", () => {
    const s = sceller("valeur-de-recette", LIEN, avec(k1));
    expect(() => ouvrir(s, "fournisseurs_carte_secrets:autre:cle-api", avec(k1))).toThrow();
  });

  it("un scellé altéré ne s'ouvre pas", () => {
    const s = sceller("valeur-de-recette", LIEN, avec(k1)).split(".");
    s[4] = Buffer.from("autre").toString("base64url");
    expect(() => ouvrir(s.join("."), LIEN, avec(k1))).toThrow();
  });

  it("rotation : l'ancienne clé ouvre encore ses scellés, qui sont signalés à re-sceller", () => {
    const ancien = sceller("valeur-de-recette", LIEN, avec(k1));
    const cles = avec(k2, k1);
    expect(ouvrir(ancien, LIEN, cles)).toBe("valeur-de-recette");
    expect(aResceller(ancien, cles)).toBe(true);
    expect(aResceller(sceller("valeur-de-recette", LIEN, cles), cles)).toBe(false);
    expect(() => ouvrir(ancien, LIEN, avec(k2))).toThrow(/clé de chiffrement absente/);
  });

  it("sans clé courante, rien n'est scellé ni ouvert (refus déclaré)", () => {
    expect(() => sceller("x", LIEN, avec(null))).toThrow(EncryptionUnavailable);
    expect(() => ouvrir(sceller("x", LIEN, avec(k1)), LIEN, avec(null))).toThrow(EncryptionUnavailable);
  });

  it("le format v1 du secret TOTP reste inchangé et n'est pas lu comme v2", () => {
    const v1 = sealSecret("totp", k1);
    expect(openSecret(v1, k1)).toBe("totp");
    expect(() => ouvrir(v1, LIEN, avec(k1))).toThrow(/illisible/);
  });
});
