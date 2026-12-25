import { NUMEROS_MACRO } from "./numeros-macro.js";
import { describe, expect, it } from "vitest";
import {
  EXTENSIONS_SANDBOX,
  basculerExtension,
  clesMasquees,
  contenuExtension,
  defautsExtensions,
  entreeOfferte,
  entreesOffertes,
  extensionActive,
  extensionDeCle,
  extensionsActives,
  validerChoixExtensions,
} from "./extensions-sandbox.js";
import { PREFERENCES_SANDBOX_DEFAUT, PROFILS_METIER, barreDuProfilSandbox, barreGaucheSandbox, validerPreferencesSandbox } from "./personnalisation-sandbox.js";
import { REGISTRE_SANDBOX } from "./registre-sandbox.js";

describe("Extensions du Sandbox — liste", () => {
  it("est cohérente avec le registre : identifiants, entrées présentes, aucune entrée dans deux extensions", () => {
    expect(defautsExtensions()).toEqual([]);
  });

  it("détecte une liste incohérente (garde construite)", () => {
    const fausse = [
      { id: "Mauvais Id", libelle: "x", description: "x", pictogramme: "outil:ligne", version: "1.0.0", activeParDefaut: true, entrees: ["outil:absent"] },
      { id: "double", libelle: "x", description: "x", pictogramme: "outil:union", version: "1.0.0", activeParDefaut: true, entrees: ["outil:union"] },
      { id: "double", libelle: "x", description: "x", pictogramme: "outil:union", version: "1.0.0", activeParDefaut: true, entrees: ["outil:union"] },
    ];
    const defauts = defautsExtensions(fausse);
    expect(defauts.some((d) => d.includes("mal formé"))).toBe(true);
    expect(defauts.some((d) => d.includes("absente du registre"))).toBe(true);
    expect(defauts.some((d) => d.includes("hors de ses entrées"))).toBe(true);
    expect(defauts.some((d) => d.includes("cité deux fois"))).toBe(true);
    expect(defauts.some((d) => d.includes("déjà dans"))).toBe(true);
  });

  it("regroupe des outils existants : « Bois et menuiserie » (14 outils, 10 commandes, 2 panneaux) et « Volumes et solides » (7 outils)", () => {
    const bois = EXTENSIONS_SANDBOX.find((x) => x.id === "bois")!;
    const volumes = EXTENSIONS_SANDBOX.find((x) => x.id === "volumes")!;
    expect(contenuExtension(bois)).toEqual({ outil: 14, commande: 10, panneau: 2 });
    expect(contenuExtension(volumes)).toEqual({ outil: 7, commande: 0, panneau: 0 });
    expect(extensionDeCle("panneau:debit")?.id).toBe("bois");
    expect(extensionDeCle("outil:ligne")).toBeUndefined();
  });

  it("garde les outils de base hors de toute extension : la barre gauche Standard n'en dépend pas", () => {
    for (const id of barreGaucheSandbox(PREFERENCES_SANDBOX_DEFAUT)) expect(extensionDeCle(`outil:${id}`)).toBeUndefined();
  });
});

describe("Extensions du Sandbox — choix du compte", () => {
  it("sans choix, les extensions faites d'outils existants sont actives : personne ne perd un outil", () => {
    expect(extensionsActives({}).map((x) => x.id)).toEqual(["bois", "volumes"]);
    // Seules les extensions nouvelles attendent d'être activées : rien d'existant n'est masqué.
    expect([...clesMasquees({})].sort()).toEqual(["commande:afficher-nord", "commande:ajuster-face-dynamique", "commande:composant-dynamique", "commande:controle-decoupe-laser", "commande:controle-impression-3d", "commande:controler", "commande:corriger-defaut", "commande:defaut-precedent", "commande:defaut-suivant", "commande:deplier", "commande:designer-cote-fond-dao", "commande:disperser-faces", "commande:editer-languette", "commande:emplacement", "commande:executer-script", "commande:exporter-gabarit", "commande:fusionner-volumes", "commande:macro-1", "commande:macro-2", "commande:macro-3", "commande:macro-4", "commande:macro-5", "commande:macro-6", "commande:macro-7", "commande:macro-8", "commande:macro-9", "commande:mettre-a-plat", "commande:nettoyer", "commande:nord-arete", "commande:objets-lourds", "commande:pieces-permis", "commande:point-de-base", "commande:preparer-fond-dao", "commande:profils-rendu", "commande:redessiner-composant", "commande:reparer-solide", "commande:reunir-patron", "commande:scripts", "commande:separer-patron", "commande:varier-hasard", "commande:varier-loi", "commande:verifier-exigences-bim", "commande:visite-virtuelle", "outil:interagir", "panneau:controle", "panneau:dynamique", "panneau:emplacement", "panneau:scripts"]);
    expect(entreesOffertes({})).toHaveLength(REGISTRE_SANDBOX.length - 39 - NUMEROS_MACRO.length);
    expect(extensionsActives(basculerExtension({}, "controle", true)).map((x) => x.id)).toEqual(["bois", "volumes", "controle"]);
    expect(basculerExtension({}, "controle", true)).toEqual({ controle: true });
    expect(entreeOfferte("commande", "visite-virtuelle", {})).toBe(false);
    expect(entreeOfferte("commande", "visite-virtuelle", basculerExtension({}, "visite-virtuelle", true))).toBe(true);
    expect(entreeOfferte("commande","macro-1",{})).toBe(false);
    expect(entreeOfferte("commande","macro-1",basculerExtension({},"scripts",true))).toBe(true);
    expect(entreeOfferte("commande", "profils-rendu", {})).toBe(false);
    expect(entreeOfferte("commande", "profils-rendu", basculerExtension({}, "profils-rendu", true))).toBe(true);
  });

  it("une extension désactivée retire ses entrées, et seulement elles", () => {
    const choix = basculerExtension({}, "bois", false);
    expect(extensionActive("bois", choix)).toBe(false);
    expect(extensionActive("volumes", choix)).toBe(true);
    expect(entreeOfferte("outil", "profile", choix)).toBe(false);
    expect(entreeOfferte("panneau", "debit", choix)).toBe(false);
    expect(entreeOfferte("commande", "liste-debit", choix)).toBe(false);
    expect(entreeOfferte("outil", "panneau", choix)).toBe(false);
    expect(entreeOfferte("outil", "union", choix)).toBe(true);
    expect(entreeOfferte("outil", "ligne", choix)).toBe(true);
    expect(entreesOffertes(choix)).toHaveLength(REGISTRE_SANDBOX.length - 26 - 39 - NUMEROS_MACRO.length);
  });

  it("retient le geste du compte tel quel, même quand il rejoint le réglage d'origine", () => {
    const off = basculerExtension({}, "bois", false);
    expect(off).toEqual({ bois: false });
    expect(basculerExtension(off, "bois", true)).toEqual({ bois: true });
    expect(basculerExtension({}, "inconnue", false)).toEqual({});
  });

  it("une extension inconnue n'est jamais active", () => {
    expect(extensionActive("inconnue", { inconnue: true })).toBe(false);
  });

  it("valide un choix reçu : forme, booléens, identifiants connus — jamais de filtrage silencieux", () => {
    expect(validerChoixExtensions({ bois: false })).toEqual({ ok: true, choix: { bois: false } });
    expect(validerChoixExtensions({ bois: true, controle: false })).toEqual({ ok: true, choix: { bois: true, controle: false } });
    expect(validerChoixExtensions([])).toMatchObject({ ok: false, erreur: "forme_invalide" });
    expect(validerChoixExtensions({ bois: "non" })).toMatchObject({ ok: false, erreur: "forme_invalide" });
    expect(validerChoixExtensions({ fantome: false })).toMatchObject({ ok: false, erreur: "extension_inconnue", inconnues: ["extension:fantome"] });
  });
});

describe("Extensions du Sandbox — préférences", () => {
  const base = { profil: "standard", barrePersonnelle: [], favoris: [], regroupements: [] };

  it("un corps sans le champ (avant le 25 novembre 2026) vaut « aucun choix »", () => {
    const r = validerPreferencesSandbox(base);
    expect(r.ok && r.preferences.extensions).toEqual({});
  });

  it("un corps avec le champ le garde, vérifié", () => {
    const r = validerPreferencesSandbox({ ...base, extensions: { volumes: false } });
    expect(r.ok && r.preferences.extensions).toEqual({ volumes: false });
    expect(validerPreferencesSandbox({ ...base, extensions: { fantome: true } })).toMatchObject({ ok: false, erreur: "extension_inconnue" });
    expect(validerPreferencesSandbox({ ...base, extensions: "tout" })).toMatchObject({ ok: false, erreur: "forme_invalide" });
  });

  it("la barre gauche d'un profil perd les outils d'une extension désactivée, sans changer le profil", () => {
    const metier = PROFILS_METIER.find((m) => m.id === "metier:bois")!;
    const actif = { ...PREFERENCES_SANDBOX_DEFAUT, profil: metier.id };
    expect(barreGaucheSandbox(actif)).toEqual(metier.barre);
    const sans = barreGaucheSandbox({ ...actif, extensions: { bois: false } });
    expect(sans).not.toContain("profile");
    expect(sans).toContain("ligne");
    expect(sans).toEqual(metier.barre.filter((id) => !["profile", "profiles-aretes", "onglet", "coupe-profil", "allonger-piece", "aligner-face"].includes(id)));
    // La barre du profil, elle, garde ses outils : c'est elle qu'une édition de la barre réécrit.
    expect(barreDuProfilSandbox({ ...actif, extensions: { bois: false } })).toEqual(metier.barre);
  });
});
