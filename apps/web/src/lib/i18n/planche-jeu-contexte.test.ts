/**
 * T12-6 · textes de la commande C3 « Jeu de contexte » traduits par le vrai traducteur (`traduire.ts` sur `en.json`).
 * Hors du Sandbox, dont les fichiers n'importent que `lib/i18n` (test d'indépendance).
 */
import { describe, expect, it } from "vitest";
import { Traducteur } from "./traduire";
import en from "./en.json";
import * as ops from "../../modules/sandbox/planche/jeu-contexte-planche";

const couche = (id: string, role: unknown, etat: Record<string, unknown> = { etat: "prete", disponibles: 12, retenus: 12, plafond: 500 }, titre: string | null = id) =>
  ({ coucheId: id, versionId: `${id}-v`, titre, role, etat });
const corpsEtat = (couches: unknown[]) => ({ id: "j1", revision: 4, emprise: [6.6, 46.5, 6.7, 46.6], couches, resume: {} });
const etat = ops.lireEtatJeuPlanche(corpsEtat([
  couche("voirie", { declare: "voirie", compatibles: ["voirie"] }),
  couche("canaux", { declare: null, compatibles: ["voirie"] }),
  couche("bati", { declare: "bati", compatibles: ["bati"] }, { etat: "depassement", disponibles: 6200, retenus: 0, plafond: 5000, gestes: [] }),
  couche("secret", null, { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 500, motif: "couche-non-lisible" }, null),
]))!;

describe("T12-6 · textes de l'écran traduits en anglais (traduire.ts sur en.json)", () => {
  it("aucun texte produit ne reste en français", () => {
    const t = new Traducteur(en as Record<string, string>);
    const textes = [
      ops.resumeJeuPlanche(etat), ops.resumeJeuPlanche(ops.lireEtatJeuPlanche(corpsEtat([couche("a", null)]))!), ops.resumeJeuPlanche(ops.lireEtatJeuPlanche(corpsEtat([]))!),
      ...etat.couches.map(ops.ligneCouchePlanche),
      ...["couche-matricielle", "filtre-refuse", "maille-non-lue", "site-supprime", "centre-invalide", "etat-illisible"].map((motif) =>
        ops.ligneCouchePlanche({ coucheId: "c", versionId: "v", titre: null, etat: "non-evaluee", disponibles: null, plafond: 5, motif, role: null })),
      ops.ligneCouchePlanche({ coucheId: "c", versionId: "v", titre: "Voirie P.118", etat: "depassement", disponibles: null, plafond: 5000, motif: null, role: null }),
      ops.ligneCouchePlanche({ coucheId: "c", versionId: "v", titre: "Voirie P.118", etat: "prete", disponibles: 1, plafond: 5000, motif: null, role: null }),
      // T12-7 : couche retirée du catalogue, avec le nom gardé à l'enregistrement du jeu.
      ops.ligneCouchePlanche({ coucheId: "c", versionId: "v", titre: null, titreEnregistre: "Voirie P.118", etat: "non-evaluee", disponibles: null, plafond: 5, motif: "couche-non-lisible", role: null }),
      ops.texteJeuChange(3, 5)!, ops.texteJeuChange(3, null)!, ops.texteRole("voirie"), ops.texteRole("bati"),
      "Côté libre", "Jeu de contexte", "Origine du contexte", "Lecture des jeux de contexte…", "Aucun jeu de contexte : préparez-en un dans GeoData.",
      "Bornage du jeu", "Carré de 1 000 m", "Relire le jeu", "Lecture de l’état du jeu…", "État recompté", "Bornage du jeu non évalué : recentrez le jeu dans GeoData.",
      "Écart à l’emplacement", "Centre du jeu à 37 m de l’emplacement", "L’emplacement de la Planche est hors du bornage de ce jeu.", "Rôle non déclaré", "Choisir un rôle",
      "Sans rôle choisi, la couche n’est pas posée.", "Aucun rôle possible pour cette géométrie : couche non posée.", "Couche de voirie",
      "Aucune couche de voirie prête dans ce jeu : rien n’est posé.", "Lire le jeu", "Jeu modifié dans GeoData depuis son ouverture : relisez-le.",
      "Une couche n’est plus prête : rien n’est lu. Les états ont été recomptés.", "Source du bâti", "Version du bâti", "Aucun axe de voirie dans le bornage.",
    ];
    const restes = textes.filter((s) => { const r = t.traduire(s); return r === s || /[éèàùôê]|\b(de|le|la|les|du|des|une?|sur|couches?|objets?|prêtes?|refusées?|plafond|jeu)\b/.test(r.replace(/Voirie P\.118/g, "")); });
    expect(restes.map((s) => `${s} => ${t.traduire(s)}`)).toEqual([]);
  });
});

describe("T12-6 · côté du jeu en anglais (capture anglaise du 22.12.2026)", () => {
  it("le côté est écrit en français, langue source ; en anglais « 1,000 m », jamais relu comme une décimale", () => {
    const t = new Traducteur(en as Record<string, string>);
    const cote = (1000).toLocaleString("fr-FR");
    expect(cote).toBe("1\u202f000");
    expect(t.traduire(`Carré de ${cote} m`)).toBe("1,000 m square");
    expect(t.traduire(`Carré de ${(750.5).toLocaleString("fr-FR")} m`)).toBe("750.5 m square");
    // Le défaut corrigé : un côté formaté en anglais (« 1,000 ») était relu comme décimal français (« 1.000 »).
    expect(t.traduire(`Carré de ${cote} m`)).not.toContain("1.000");
  });
});
