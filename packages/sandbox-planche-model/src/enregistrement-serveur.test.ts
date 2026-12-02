import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { jugerOperationsDeclarees, lireEnregistrementPlanche } from "./enregistrement-serveur.js";

const dessin = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));

describe("Planches enregistrées sur le serveur — lecture et jugement (écart 7)", () => {
  it("lit un enregistrement : nom rogné, dessin relu, version de base, opérations", () => {
    const r = lireEnregistrementPlanche({ nom: " Maison ", modele: dessin(), versionBase: 3, operations: [{ extension: "escalier", nom: "Escalier droit" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.enregistrement.nom).toBe("Maison");
    expect(r.enregistrement.versionBase).toBe(3);
    expect(Object.keys(r.enregistrement.modele.racine.faces)).toHaveLength(1);
    expect(r.enregistrement.operations).toEqual([{ extension: "escalier", nom: "Escalier droit" }]);
  });

  it("nomme le champ fautif : dessin illisible, version négative ou décimale, opérations mal formées, nom trop long", () => {
    const base = { nom: "x", modele: dessin(), versionBase: 0, operations: [] };
    expect(lireEnregistrementPlanche({ ...base, modele: { racine: 1 } })).toEqual({ ok: false, champ: "modele" });
    expect(lireEnregistrementPlanche({ ...base, versionBase: -1 })).toEqual({ ok: false, champ: "versionBase" });
    expect(lireEnregistrementPlanche({ ...base, versionBase: 1.5 })).toEqual({ ok: false, champ: "versionBase" });
    expect(lireEnregistrementPlanche({ ...base, operations: [{ extension: "", nom: "a" }] })).toEqual({ ok: false, champ: "operations" });
    expect(lireEnregistrementPlanche({ ...base, operations: "x" })).toEqual({ ok: false, champ: "operations" });
    expect(lireEnregistrementPlanche({ ...base, nom: "n".repeat(121) })).toEqual({ ok: false, champ: "nom" });
    expect(lireEnregistrementPlanche(null)).toEqual({ ok: false, champ: "modele" });
  });

  it("juge les opérations avec la règle du navigateur : extension installée et permission « modifier le modèle »", () => {
    const installees = [{ id: "escalier", permissions: ["modele.lire", "modele.modifier"] as const }, { id: "lecteur", permissions: ["modele.lire"] as const }];
    expect(jugerOperationsDeclarees([{ extension: "escalier", nom: "Escalier droit" }], installees)).toBeNull();
    expect(jugerOperationsDeclarees([{ extension: "escalier", nom: "a" }, { extension: "inconnue", nom: "b" }], installees)).toEqual({ extension: "inconnue", nom: "b", motif: "extension-non-installee" });
    expect(jugerOperationsDeclarees([{ extension: "lecteur", nom: "c" }], installees)).toEqual({ extension: "lecteur", nom: "c", motif: "permission-refusee" });
    expect(jugerOperationsDeclarees([], [])).toBeNull();
  });
});
