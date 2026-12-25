/**
 * T12-3 r1 · traductions de l'onglet « Mettre à disposition », vérifiées avec le vrai traducteur (`traduire.ts`) sur
 * `en.json` : textes composés, motifs, options et messages produits par l'écran (avis du 22.12.2026, six trous).
 */
import { describe, expect, it } from "vitest";
import { etatCoucheJeu, mesurerZone } from "@parcours/geodata-model";
import { Traducteur } from "../../lib/i18n/traduire";
import en from "../../lib/i18n/en.json";
import * as ops from "./jeu-contexte-ops";

describe("T12-3 r1 · textes de l'onglet traduits en anglais", () => {
  it("aucun texte produit ne reste en français", () => {
    const t = new Traducteur(en as Record<string, string>);
    const z = [6.6, 46.5, 6.63, 46.53] as const;
  const mesure = mesurerZone([6.63, 46.51, 6.67, 46.55])!;
  const gen = [ops.texteMesureZone(mesure), ops.resumeZone(mesure), ...["zone-absente", "zone-au-dela-du-gabarit", "zone-au-dela-de-la-limite"].map(ops.libelleBornage),
    ops.etiquetteBornage(1000), ops.texteLimiteCote(1531), ops.resumeBornage("site", 1000), ops.resumeBornage("vue", 1000),
    ops.texteResumeJeu({ pretes: 2, depassement: 1, nonEvaluees: 1 }), ops.texteResumeJeu({ pretes: 1, depassement: 0, nonEvaluees: 0 }),
    `${ops.resumeCouche(etatCoucheJeu({ plafond: 5000 }, { etat: "compte", nombre: 6000, auDela: true })).chiffres}`,
    `${ops.resumeCouche(etatCoucheJeu({ plafond: 5000 }, { etat: "compte", nombre: 1284, auDela: false })).chiffres} · Prête`,
    `Non évalué · ${ops.texteZones(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue", zones: [z, z] }))}`,
    `Non évalué · ${ops.texteZones(etatCoucheJeu({ plafond: 5000 }, { etat: "non-evalue", motif: "maille-non-lue", zones: [z] }))}`,
    "Voirie · côté 1 000 m", "Voirie · côté 1 000 m · archivé", "Emplacement du site · aucun site confirmé", "Retenir la couche « Voirie OpenStreetMap »",
    "Plafond retenu invalide : un nombre entier de 1 à 5 000. Le plafond enregistré reste 5 000.", "Gabarit : côté de 2 000 m au plus.",
    "Jeu « Voirie » enregistré : Studio 05 peut l'importer.", "Jeu « Voirie » supprimé.", "Zones lues : la couche est recomptée.",
    "Studio 05 importera les 2 couches prêtes. Les couches en dépassement ou non évaluées restent visibles avec leur motif et ne sont pas importées.",
    "Studio 05 importera la couche prête. Les couches en dépassement ou non évaluées restent visibles avec leur motif et ne sont pas importées.",
    "Supprimer le jeu « Voirie » ? Son bornage et ses couches sont effacés ; Studio 05 ne pourra plus l'importer.",
    "Jeu rechargé : vos changements non enregistrés ont été abandonnés.", "Recentrer sur le site", "Recentrer sur la vue",
    ...["site-change", "plafond-de-jeux", "site-supprime", "centre-invalide"].map(ops.libelleBornage),
    ...["maille-non-lue", "filtre-refuse", "compte-non-demande"].map(ops.libelleMotif), "plus de 5 000", "aucun gabarit", "hors gabarit", "consultation et export autorisés",
  ];
    const restes = gen.filter((s) => { const r = t.traduire(s); return r === s || /[éèàùô]|\b(de|le|la|les|du|des|une?)\b/.test(r); });
    expect(restes).toEqual([]);
  });
});

describe("T12-3 r1 · au-delà de la limite du serveur, le plafond est traduit (avis E-27)", () => {
  it("« Disponibles : plus de 5 000 · plafond 5 000 » sort sans mot français", () => {
    const t = new Traducteur(en as Record<string, string>);
    const r = ops.resumeCouche(etatCoucheJeu({ plafond: 5000 }, { etat: "compte", nombre: 6000, auDela: true }));
    expect(t.traduire(r.chiffres)).toBe("Available: more than 5,000 · cap 5,000");
    expect(t.traduire(`${r.chiffres} · ${r.etat}`)).toBe("Available: more than 5,000 · cap 5,000 · Over the cap");
  });
});

describe("T12 · un seul objet disponible s'accorde au singulier (recette du parcours complet)", () => {
  it("« 1 disponible · plafond 1 · Prête », traduit", () => {
    const t = new Traducteur(en as Record<string, string>);
    const un = ops.resumeCouche(etatCoucheJeu({ plafond: 1 }, { etat: "compte", nombre: 1, auDela: false }));
    expect(`${un.chiffres} · ${un.etat}`).toBe("1 disponible · plafond 1 · Prête");
    expect(t.traduire(`${un.chiffres} · ${un.etat}`)).toBe("1 available · cap 1 · Ready");
    expect(ops.resumeCouche(etatCoucheJeu({ plafond: 5 }, { etat: "compte", nombre: 2, auDela: false })).chiffres).toBe("2 disponibles · plafond 5");
  });
});

describe("GEO-479 · mesure d'une zone", () => {
  it("garde le nombre et son unité ensemble en anglais aussi", () => {
    const r = new Traducteur(en as Record<string, string>).traduire(ops.texteMesureZone(mesurerZone([6.63, 46.51, 6.67, 46.55])!));
    expect(r).toMatch(/\d\u00a0m by /);
    expect(r).not.toMatch(/\d m\b/);
  });
});
