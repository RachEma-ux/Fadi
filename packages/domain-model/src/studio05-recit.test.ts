import { describe, expect, it } from "vitest";
import {
  ajouterCarteRecit, borneIndexRecit, cartesPresentables, cleReferenceRecit, deplacerCarteRecit, etatCitationCarte, etatsCitationRecit, lireRecit,
  MOTIF_CARTE_DOUBLON, MOTIF_CARTE_NON_CITABLE,
  MAX_CARTES_RECIT, modifierCarteRecit, rattacherCarteRecit, recitCitable, retirerCarteRecit,
  type CarteRecit, type EntreeRecit,
} from "./studio05-recit.js";
import { lireConfigurationStudio05, type ConfigurationStudio05 } from "./studio05-configuration.js";

const diagramme = { format: "geospatial-diagram/1" as const, id: "gdd_1", revision: 3, zone: { id: "z1", revision: 1 }, empreinte: "a".repeat(64) };
const carte = (id: string, reference: CarteRecit["reference"] = { genre: "diagramme", diagramme }, vue = "Plan 2D"): CarteRecit => ({
  format: "studio05-recit/2", id, titre: "Superposition du site", legende: "Texte de l'auteur.", mode: "Territorial / SIG", vue, reference,
});
const importee = { titre: "Trajectoires solaires", mode: "Environnemental", vue: "Perspective" };
const ok = (r: ReturnType<typeof ajouterCarteRecit>) => { if (!r.ok) throw new Error(r.motif); return r.recit; };

describe("ASP-L13a · contrat de carte de récit", () => {
  it("accepte les trois genres de référence enregistrée et les cartes importées du prototype", () => {
    const recit: unknown[] = [
      carte("c1"),
      carte("c2", { genre: "situation", zone: { id: "z1", revision: 2 } }),
      carte("c3", { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "v", revision: "2" } }),
      importee,
    ];
    expect(lireRecit(JSON.parse(JSON.stringify(recit)))).toEqual(recit);
  });
  it.each([
    ["sans référence", { ...carte("c1"), reference: undefined }],
    ["vue de travail", { ...carte("c1"), reference: { genre: "travail" } }],
    ["brouillon de diagramme mal formé", { ...carte("c1"), reference: { genre: "diagramme", diagramme: { ...diagramme, empreinte: "x" } } }],
    ["titre avec espaces", { ...carte("c1"), titre: " Titre " }],
    ["titre trop long", { ...carte("c1"), titre: "x".repeat(181) }],
    ["légende trop longue", { ...carte("c1"), legende: "x".repeat(1201) }],
    ["vue inconnue", { ...carte("c1"), vue: "Hologramme" }],
    ["champ en plus (texte généré)", { ...carte("c1"), synthese: "Phrase générée" }],
    ["identifiant invalide", { ...carte("c1"), id: "../x" }],
    ["carte importée hors familles", { ...importee, titre: "Titre libre" }],
  ])("refuse : %s", (_nom, entree) => {
    expect(() => lireRecit([entree])).toThrow();
  });
  it("refuse plus de 24 entrées et deux cartes au même identifiant", () => {
    expect(() => lireRecit(Array(MAX_CARTES_RECIT + 1).fill(importee))).toThrow();
    expect(() => lireRecit([carte("c1"), carte("c1", { genre: "situation", zone: { id: "z1", revision: 1 } })])).toThrow();
  });
  it("la configuration d'étude garde son format /1 ou /2 et valide les cartes v2", () => {
    const dossier: ConfigurationStudio05 = {
      schema: "studio05-brouillon/1",
      cadre: { nom: "Étude", question: "", territoire: "", phase: "Conception", scenario: "B" },
      revision: 1, references: [], poids: [25, 25, 25, 25], contraintes: false, mode: "Environnemental", vue: "Plan 2D",
      couleurs: { Bâti: "#112233", Végétation: "#445566", Eau: "#778899", Voirie: "#AABBCC" },
      recit: [importee, carte("c1")],
    };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(dossier)))).toEqual(dossier);
    expect(() => lireConfigurationStudio05({ ...dossier, recit: [{ ...carte("c1"), reference: null }] })).toThrow();
  });
});

describe("ASP-L13a · opérations de l'auteur", () => {
  it("ajoute une vue enregistrée, refuse la vue sans référence, le doublon et le récit plein", () => {
    let recit: EntreeRecit[] = ok(ajouterCarteRecit([], carte("c1")));
    expect(ajouterCarteRecit(recit, { ...carte("c2"), reference: undefined })).toEqual({ ok: false, motif: "sans_reference" });
    const { reference: _r, ...sansCle } = carte("c2");
    expect(ajouterCarteRecit(recit, sansCle)).toEqual({ ok: false, motif: "sans_reference" });
    // Même objet, même mode et même vue, clés dans un autre ordre : doublon.
    const inverse = { ...carte("c2"), reference: { diagramme: { empreinte: diagramme.empreinte, zone: diagramme.zone, revision: 3, id: "gdd_1", format: "geospatial-diagram/1" }, genre: "diagramme" } };
    expect(ajouterCarteRecit(recit, inverse)).toEqual({ ok: false, motif: "doublon" });
    expect(ajouterCarteRecit(recit, carte("c1", { genre: "situation", zone: { id: "z1", revision: 1 } }))).toEqual({ ok: false, motif: "identifiant_pris" });
    // Le même diagramme dans une autre vue est une autre carte.
    recit = ok(ajouterCarteRecit(recit, carte("c2", undefined, "Axonométrie")));
    expect(recit.map(c => "id" in c && c.id)).toEqual(["c1", "c2"]);
    const plein = Array.from({ length: MAX_CARTES_RECIT }, () => importee);
    expect(ajouterCarteRecit(plein, carte("c9"))).toEqual({ ok: false, motif: "plein" });
  });
  it("modifie seulement le texte de l'auteur ; la référence reste figée", () => {
    const recit = [carte("c1"), importee];
    const r = ok(modifierCarteRecit(recit, "c1", { titre: "Nouveau titre", legende: "" }));
    expect(r[0]).toEqual({ ...carte("c1"), titre: "Nouveau titre", legende: "" });
    // Un titre vide reste vide : ni refusé, ni remplacé par un texte généré.
    expect(ok(modifierCarteRecit(recit, "c1", { titre: "", legende: "" }))[0]).toEqual({ ...carte("c1"), titre: "", legende: "" });
    expect(modifierCarteRecit(recit, "c1", { titre: " T", legende: "" })).toEqual({ ok: false, motif: "invalide" });
    expect(ok(ajouterCarteRecit([], { ...carte("c5"), titre: "" }))[0]).toMatchObject({ id: "c5", titre: "" });
    expect(modifierCarteRecit(recit, "inconnue", { titre: "T", legende: "" })).toEqual({ ok: false, motif: "introuvable" });
    expect(recit[0]).toEqual(carte("c1"));
  });
  it("déplace, retire et rattache une carte importée sans toucher aux autres", () => {
    const recit: EntreeRecit[] = [carte("c1"), importee, carte("c2", { genre: "situation", zone: { id: "z1", revision: 1 } })];
    expect(ok(deplacerCarteRecit(recit, 0, 1))).toEqual([importee, carte("c1"), recit[2]]);
    expect(deplacerCarteRecit(recit, 0, -1)).toEqual({ ok: false, motif: "introuvable" });
    expect(deplacerCarteRecit(recit, 2, 1)).toEqual({ ok: false, motif: "introuvable" });
    expect(ok(retirerCarteRecit(recit, 1))).toEqual([carte("c1"), recit[2]]);
    expect(retirerCarteRecit(recit, 5)).toEqual({ ok: false, motif: "introuvable" });
    const rattache = ok(rattacherCarteRecit(recit, 1, carte("c3", undefined, "Axonométrie")));
    expect(rattache[1]).toEqual(carte("c3", undefined, "Axonométrie"));
    expect(rattacherCarteRecit(recit, 0, carte("c4"))).toEqual({ ok: false, motif: "invalide" });
    expect(recit).toHaveLength(3);
  });
});

describe("ASP-L13a · référence de résultat canonique (suite de la revue C, P2 trim)", () => {
  const resultat = (r: string, v: string) => ({ genre: "resultat" as const, resultat: { id: "r", revision: r }, representation: { id: "v", revision: v } });
  const variantes = [
    { genre: "resultat", resultat: { id: "r ", revision: "1" }, representation: { id: "v", revision: "2" } },
    { genre: "resultat", resultat: { id: "r", revision: "1 " }, representation: { id: "v", revision: "2" } },
    { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: " v", revision: "2" } },
    { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "v", revision: "\t2" } },
  ] as const;

  it("refuse à l'entrée du récit une référence avec des espaces, sur les quatre champs", () => {
    for (const reference of variantes) {
      const saisie = { ...carte("c2"), reference };
      expect(ajouterCarteRecit([], saisie)).toEqual({ ok: false, motif: "invalide" });
      expect(rattacherCarteRecit([importee], 0, saisie)).toEqual({ ok: false, motif: "invalide" });
      expect(() => lireRecit([saisie])).toThrow();
    }
    expect(ajouterCarteRecit([], { ...carte("c2"), reference: resultat("", "2") })).toEqual({ ok: false, motif: "invalide" });
  });

  it("rend la référence identique à toutes les lectures, et une édition du titre ne la change pas", () => {
    const c = carte("c1", resultat("1", "2"));
    const configuration: ConfigurationStudio05 = {
      schema: "studio05-brouillon/1",
      cadre: { nom: "Étude", question: "", territoire: "", phase: "Conception", scenario: "B" },
      revision: 1, references: [], poids: [25, 25, 25, 25], contraintes: false, mode: "Environnemental", vue: "Plan 2D",
      couleurs: { Bâti: "#112233", Végétation: "#445566", Eau: "#778899", Voirie: "#AABBCC" },
      recit: [c],
    };
    expect(() => lireConfigurationStudio05({ ...configuration, recit: [{ ...c, reference: variantes[1] }] })).toThrow();
    const brut = lireConfigurationStudio05(JSON.parse(JSON.stringify(configuration))).recit;
    const modifie = ok(modifierCarteRecit(lireRecit(brut), "c1", { titre: "Autre titre", legende: "" }));
    expect((cartesPresentables(lireRecit(brut))[0] as CarteRecit).reference).toEqual(c.reference);
    expect(recitCitable({ recit: brut })[0]!.reference).toEqual(c.reference);
    expect((modifie[0] as CarteRecit).reference).toEqual(c.reference);
    expect(ajouterCarteRecit(lireRecit(brut), { ...carte("c2"), reference: resultat("1", "2") })).toEqual({ ok: false, motif: "doublon" });
  });
});

describe("ASP-L13a · citation et lecture", () => {
  it("recitCitable rend les cartes à référence dans l'ordre de l'auteur, sans les cartes importées", () => {
    const configuration = { recit: [importee, carte("c2", undefined, "Axonométrie"), carte("c1")] };
    expect(recitCitable(configuration).map(c => c.id)).toEqual(["c2", "c1"]);
    expect(recitCitable({ recit: [importee] })).toEqual([]);
    expect(() => recitCitable({ recit: [{ ...carte("c1"), reference: { genre: "travail" } }] })).toThrow();
    expect(cartesPresentables([importee, carte("c1")])).toEqual([carte("c1")]);
  });
  it("la clé de référence ignore l'ordre des clés", () => {
    const a = { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "v", revision: "2" } } as const;
    const b = { representation: { revision: "2", id: "v" }, resultat: { revision: "1", id: "r" }, genre: "resultat" } as const;
    expect(cleReferenceRecit(b)).toBe(cleReferenceRecit(a));
    expect(cleReferenceRecit({ ...a, representation: { id: "v", revision: "3" } })).not.toBe(cleReferenceRecit(a));
  });
  it("borne l'index du lecteur", () => {
    expect([borneIndexRecit(0, 0), borneIndexRecit(-3, 3), borneIndexRecit(7, 3), borneIndexRecit(1.7, 3), borneIndexRecit(NaN, 3)]).toEqual([-1, 0, 2, 1, 0]);
  });
});

describe("ASP-L13a · cartes historiques du prototype (arbitrage du coordinateur)", () => {
  const avecId = { id: "c1", ...importee };
  it("restent lisibles et importables, avec ou sans id, marquées non citables avec leur motif", () => {
    for (const historique of [importee, avecId]) {
      expect(lireRecit([historique])).toEqual([historique]);
      expect(etatCitationCarte(lireRecit([historique])[0]!)).toEqual({ citable: false, motif: MOTIF_CARTE_NON_CITABLE });
      expect(recitCitable({ recit: [historique] })).toEqual([]);
      expect(cartesPresentables(lireRecit([historique]))).toEqual([]);
    }
    expect(etatCitationCarte(carte("c2"))).toEqual({ citable: true });
  });
  it("une carte historique avec id ne devient jamais citable, même à côté d'une carte au même id", () => {
    const recit = lireRecit([avecId, carte("c1")]);
    expect(recit).toEqual([avecId, carte("c1")]);
    expect(recitCitable({ recit: [avecId, carte("c1")] })).toEqual([carte("c1")]);
    expect(modifierCarteRecit([avecId], "c1", { titre: "Nouveau", legende: "" })).toEqual({ ok: false, motif: "introuvable" });
  });
  it("la reprise d'une configuration qui porte une carte historique avec id n'est pas refusée", () => {
    const dossier: ConfigurationStudio05 = {
      schema: "studio05-brouillon/1",
      cadre: { nom: "Étude", question: "", territoire: "", phase: "Conception", scenario: "B" },
      revision: 1, references: [], poids: [25, 25, 25, 25], contraintes: false, mode: "Environnemental", vue: "Plan 2D",
      couleurs: { Bâti: "#112233", Végétation: "#445566", Eau: "#778899", Voirie: "#AABBCC" },
      recit: [avecId, importee],
    };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(dossier)))).toEqual(dossier);
  });
  it("une carte historique hors familles ou avec un champ inconnu reste refusée", () => {
    expect(() => lireRecit([{ ...avecId, titre: "Titre libre" }])).toThrow();
    expect(() => lireRecit([{ ...avecId, reference: null }])).toThrow();
    expect(() => lireRecit([{ ...avecId, id: "../x" }])).toThrow();
  });
});

describe("ASP-L13a · doublons importés (suite P3 de #879)", () => {
  const situation = { genre: "situation", zone: { id: "z1", revision: 2 } } as const;
  // Même référence (clés dans un autre ordre), même mode, même vue, sous deux identifiants.
  const double = { ...carte("c2"), titre: "Autre titre", reference: { genre: "diagramme" as const,
    diagramme: { empreinte: diagramme.empreinte, zone: { revision: 1, id: "z1" }, revision: 3, id: "gdd_1", format: diagramme.format } } };
  it("la reprise d'un récit qui répète une vue sous deux identifiants n'est pas refusée", () => {
    expect(lireRecit(JSON.parse(JSON.stringify([carte("c1"), double])))).toEqual([carte("c1"), double]);
  });
  it("seule la première carte est citable et présentée, la suivante est non citable avec le motif doublon", () => {
    const recit = lireRecit([importee, carte("c1"), carte("c3", situation), double]);
    expect(etatsCitationRecit(recit)).toEqual([
      { citable: false, motif: MOTIF_CARTE_NON_CITABLE }, { citable: true }, { citable: true },
      { citable: false, motif: MOTIF_CARTE_DOUBLON },
    ]);
    expect(cartesPresentables(recit).map(c => c.id)).toEqual(["c1", "c3"]);
    expect(recitCitable({ recit }).map(c => c.id)).toEqual(["c1", "c3"]);
  });
  it("même référence sous un autre mode ou une autre vue : deux vues distinctes, toutes deux citables", () => {
    const recit = [carte("c1"), carte("c2", undefined, "Axonométrie"), { ...carte("c3"), mode: "Environnemental" }];
    expect(etatsCitationRecit(recit).every(e => e.citable)).toBe(true);
    expect(recitCitable({ recit }).map(c => c.id)).toEqual(["c1", "c2", "c3"]);
  });
  it("l'ordre de l'auteur décide : déplacer le doublon en tête le rend citable, l'autre ne l'est plus", () => {
    const recit = ok(deplacerCarteRecit([carte("c1"), double], 1, -1));
    expect(recitCitable({ recit }).map(c => c.id)).toEqual(["c2"]);
    expect(etatsCitationRecit(recit)[1]).toEqual({ citable: false, motif: MOTIF_CARTE_DOUBLON });
  });
  it("retirer le doublon rend un récit sans doublon ; ajouter la même vue reste refusé", () => {
    const recit = ok(retirerCarteRecit([carte("c1"), double], 1));
    expect(etatsCitationRecit(recit)).toEqual([{ citable: true }]);
    expect(ajouterCarteRecit([carte("c1"), double], { ...carte("c9") })).toEqual({ ok: false, motif: "doublon" });
  });
});
