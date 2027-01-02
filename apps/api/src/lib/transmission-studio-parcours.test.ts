import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import {
  FORMAT_K4, type ContenuK5, type ContratK4, type DecisionHandoffK5, type HandoffEtude, type PublicationEconomique, type PublicationHandoffK5,
  type PublicationSite,
} from "@parcours/domain-model";
import { enregistrerVersionPortfolio } from "./portfolio-projet.js";
import type { Tx } from "./step-rows.js";
import {
  autoritePortfolioNonQualifiee, composerAutoritesPortfolio, empreintePortfolio, possedeStudio05, possedeStudio06, qualifierElementPortfolio,
  type AutoritePortfolio, type ContextePortfolio,
  type DecisionPortfolio, type DroitsPortfolio, type SourcePortfolio,
} from "./transmission-studio-parcours.js";

const contexte: ContextePortfolio = { dossier: "A", projetStudio: "A", utilisateur: "destinataire" };
const tx = {} as Tx;
const h = (c: string) => c.repeat(64);
const relire = <T>(ref: T): T => structuredClone(ref);
const relectures = { auteur: relire, destinataire: relire };
const id5 = { famille: "k5", decision: "a5" } as const;
const id4 = { famille: "k4", decision: "a4" } as const;

const etude = { ref: { projet: "A", etude: "S", variante: "V", revision: "R1" }, empreinte: h("a") };
const autreEtude = { ref: { ...etude.ref, etude: "autre" }, empreinte: h("f") };
const contenu: ContenuK5 = {
  dossier: "A", projetStudio: "A", decision: "a5", etudes: [etude, autreEtude],
  conclusions: [
    { id: "C1", source: etude.ref, texte: "Conclusion originale.", empreinte: h("b") },
    { id: "C2", source: autreEtude.ref, texte: "Seconde conclusion.", empreinte: h("c") },
  ],
};
const publication = { id: "publication", revision: "P1" };
const remise: HandoffEtude = {
  format: "studio.parcours-handoff/1", publication,
  transfert: {
    format: "fadi.private-transfer/1", requeteId: "demande", ressource: publication,
    espaceSource: "espace", destinataireId: "destinataire", usage: "consultation",
  },
  preuves: [{ id: "preuve", revision: "1" }], artefacts: [], permissions: [{ id: "permission", revision: "1" }], recu: null,
};
const publicationLue: PublicationHandoffK5 = {
  publication, projetStudio: "A", espaceSource: "espace", auteurId: "auteur",
  workStatus: "approuve", diffusionStatus: "diffuse", empreinteManifeste: h("a"), empreinteManifesteApprouvee: h("a"),
  contenu, preuves: remise.preuves, artefacts: remise.artefacts, permissions: remise.permissions,
};
const decisionLue: DecisionHandoffK5 = {
  publication, empreinteManifeste: h("a"), auteurId: "auteur", destinataireId: "destinataire", usage: "consultation", etape: 8,
  decision: { id: id5.decision, etat: "approuvee", dossier: "A", projetStudio: "A", etudes: contenu.etudes, conclusions: contenu.conclusions },
};
const sourceK5 = {
  famille: "k5", handoff: remise, publication: publicationLue,
  presentation: { reference: etude, titre: "Étude 1", chemin: "/studio/projets/A/etudes/S/variantes/V?revision=R1" },
} satisfies SourcePortfolio;
const decisionK5 = { famille: "k5", decision: decisionLue } satisfies DecisionPortfolio;
const droitsK5 = {
  famille: "k5",
  contexte: {
    dossier: "A", projetStudio: "A", auteurId: "auteur", destinataireId: "destinataire", espaceSource: "espace",
    requeteId: "demande", usage: "consultation", etape: 8,
  },
  etape: (numero: number) => numero === 8 ? { number: numero } : null,
  droitsHandoff: relectures, droitsK5: relectures,
} satisfies DroitsPortfolio;

const modele = { ref: { origine: "planche", id: "PL", revision: 2 } as const, sha256: h("d") };
const contratK4: ContratK4 = {
  format: FORMAT_K4, decision: id4.decision, dossier: "A", modeles: [modele],
  livrables: [{ id: "L", revision: 1, modele: modele.ref, format: "pdf", sha256: h("e") }],
};
const sourceK4 = {
  famille: "k4", contrat: contratK4,
  presentation: { reference: modele, titre: "Planche 2", chemin: "/projets/A?module=documents" },
} satisfies SourcePortfolio;
const decisionK4 = {
  famille: "k4", decision: { id: id4.decision, etat: "approuvee", dossier: "A", modeles: contratK4.modeles, livrables: contratK4.livrables },
} satisfies DecisionPortfolio;
const droitsK4 = { famille: "k4", references: relectures } satisfies DroitsPortfolio;

function autoriteDeRecette(
  source: SourcePortfolio | null = sourceK5, decision: DecisionPortfolio | null = decisionK5, droits: DroitsPortfolio | null = droitsK5,
) {
  return {
    familles: ["k4", "k5"],
    identifiants: vi.fn(async () => [id5, id4]),
    source: vi.fn(async () => source === null ? null : structuredClone(source)),
    decision: vi.fn(async () => decision === null ? null : structuredClone(decision)),
    droits: vi.fn(async () => droits),
  } satisfies AutoritePortfolio;
}

const lireK5 = (autorite: AutoritePortfolio) => qualifierElementPortfolio(tx, autorite, contexte, id5);
const lireK4 = (autorite: AutoritePortfolio) => qualifierElementPortfolio(tx, autorite, contexte, id4);

describe("S04 : qualification des sources du Portfolio", () => {
  it("conserve le lien épinglé et les conclusions K5 après trois relectures indépendantes dans la même transaction", async () => {
    const etape = vi.fn(droitsK5.etape);
    const autorite = autoriteDeRecette(sourceK5, decisionK5, { ...droitsK5, etape });
    expect(await lireK5(autorite)).toEqual({
      titre: "Étude 1", revision: "R1", chemin: sourceK5.presentation.chemin,
      ref: { decision: "a5", famille: "k5", sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      conclusions: ["Conclusion originale.", "Seconde conclusion."],
    });
    for (const lecture of [autorite.decision, autorite.droits, autorite.source]) {
      expect(lecture).toHaveBeenCalledExactlyOnceWith(tx, contexte, id5);
    }
    expect(etape).toHaveBeenCalledExactlyOnceWith(8);
  });

  it("laisse l'autorité de production absente et n'interroge pas la famille absente", async () => {
    expect(autoritePortfolioNonQualifiee).toBeNull();
    const autorite = { ...autoriteDeRecette(), familles: ["k5"] as const };
    expect(await lireK4(autorite)).toBeNull();
    expect(autorite.decision).not.toHaveBeenCalled();
    expect(autorite.droits).not.toHaveBeenCalled();
    expect(autorite.source).not.toHaveBeenCalled();
    expect(await lireK5(autorite)).not.toBeNull();
  });

  it("ne transmet rien à un autre dossier ou à un autre lecteur du même dossier", async () => {
    const autorite = autoriteDeRecette();
    expect(await qualifierElementPortfolio(tx, autorite, { ...contexte, dossier: "ailleurs" }, id5)).toBeNull();
    expect(autorite.decision).not.toHaveBeenCalled();
    expect(await qualifierElementPortfolio(tx, autorite, { ...contexte, utilisateur: "autre-lecteur" }, id5)).toBeNull();
    expect(autorite.source).not.toHaveBeenCalled();
  });

  it("n'expose rien sans décision active, source exacte ou droits actuels", async () => {
    const refus = autoriteDeRecette(sourceK5, null);
    expect(await lireK5(refus)).toBeNull();
    expect(refus.source).not.toHaveBeenCalled();
    for (const etat of ["retiree", "perimee", "non-validee"] as const) {
      const decision = { ...decisionLue, decision: { ...decisionLue.decision, etat } };
      expect(await lireK5(autoriteDeRecette(sourceK5, { famille: "k5", decision }))).toBeNull();
    }
    expect(await lireK5(autoriteDeRecette(null))).toBeNull();
    expect(await lireK5(autoriteDeRecette(sourceK5, decisionK5, null))).toBeNull();
    const autorite = autoriteDeRecette();
    autorite.droits.mockResolvedValueOnce(droitsK5).mockResolvedValueOnce({ ...droitsK5, droitsHandoff: { ...relectures, destinataire: () => null } });
    expect(await lireK5(autorite)).not.toBeNull();
    expect(await lireK5(autorite)).toBeNull();
    expect(await lireK5(autoriteDeRecette(sourceK5, decisionK5, { ...droitsK5, droitsK5: { ...relectures, auteur: () => null } }))).toBeNull();
  });

  it("refuse un reçu apporté par le demandeur, un brouillon, le format de stock et une destination sans résolution native", async () => {
    for (const handoff of [
      { ...remise, recu: { id: "recu", revision: "1" } },
      { titre: "Scénario A", categorie: "hypothese" },
      { ...contenu, format: "studio-vers-parcours/1" },
      { ...remise, transfert: { ...remise.transfert, ressource: { ...publication, revision: "autre" } } },
    ]) {
      expect(await lireK5(autoriteDeRecette({ ...sourceK5, handoff }))).toBeNull();
    }
    expect(await lireK5(autoriteDeRecette(sourceK5, decisionK5, { ...droitsK5, etape: () => null }))).toBeNull();
    const retiree = { ...sourceK5, publication: { ...publicationLue, diffusionStatus: "retire" } };
    expect(await lireK5(autoriteDeRecette(retiree))).toBeNull();
  });

  it("refuse le texte modifié ou une présentation qui partage seulement le numéro de révision", async () => {
    const conclusions = [{ ...contenu.conclusions[0]!, texte: "Autre conclusion." }, contenu.conclusions[1]!];
    const differente = { ...sourceK5, publication: { ...publicationLue, contenu: { ...contenu, conclusions } } };
    expect(await lireK5(autoriteDeRecette(differente))).toBeNull();
    for (const reference of [{ ...etude, ref: { ...etude.ref, variante: "voisine" } }, { ...etude, empreinte: h("0") }]) {
      expect(await lireK5(autoriteDeRecette({ ...sourceK5, presentation: { ...sourceK5.presentation, reference } }))).toBeNull();
    }
    const chemin = "/studio/projets/A/etudes/autre/variantes/V?revision=R1";
    expect(await lireK5(autoriteDeRecette({ ...sourceK5, presentation: { ...sourceK5.presentation, chemin } }))).toMatchObject({ chemin: null });
  });

  it("conserve l'empreinte des jeux réordonnés et distingue la présentation modifiée", async () => {
    const source = { ...sourceK5, publication: { ...publicationLue, contenu: {
      ...contenu, etudes: [...contenu.etudes].reverse(), conclusions: [...contenu.conclusions].reverse(),
    } } };
    const original = await lireK5(autoriteDeRecette());
    const reordonne = await lireK5(autoriteDeRecette(source));
    const renomme = await lireK5(autoriteDeRecette({ ...sourceK5, presentation: { ...sourceK5.presentation, titre: "Nouveau titre" } }));
    expect(original).not.toBeNull();
    expect(reordonne?.ref.sha256).toBe(original?.ref.sha256);
    expect(renomme?.ref.sha256).not.toBe(original?.ref.sha256);
  });

  it("réutilise K4 avec deux relectures exactes, un modèle complet et le seul lien Documents", async () => {
    const autorite = autoriteDeRecette(sourceK4, decisionK4, droitsK4);
    expect(await lireK4(autorite)).toEqual({
      titre: "Planche 2", revision: 2, chemin: sourceK4.presentation.chemin,
      ref: { famille: "k4", decision: "a4", sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    const voisin = { ...modele, ref: { ...modele.ref, id: "autre" } };
    const relectureVoisine = { ...relectures, destinataire: () => voisin };
    expect(await lireK4(autoriteDeRecette(sourceK4, decisionK4, { ...droitsK4, references: relectureVoisine }))).toBeNull();
    expect(await lireK4(autoriteDeRecette({ ...sourceK4, presentation: { ...sourceK4.presentation, reference: voisin } }, decisionK4, droitsK4))).toBeNull();
    const chemin = "https://exemple.test/fichier.pdf";
    expect(await lireK4(autoriteDeRecette({ ...sourceK4, presentation: { ...sourceK4.presentation, chemin } }, decisionK4, droitsK4))).toMatchObject({ chemin: null });
  });
});

describe("ASP-L14e : autorité composite Studio 05 + Studio 06", () => {
  const ids05 = [{ famille: "k5", decision: "s05-3" }] as const;
  const ids06 = [{ famille: "k5", decision: "12" }] as const;
  function part(ids: readonly { famille: "k5"; decision: string }[], etiquette: string) {
    return {
      familles: ["k5"],
      identifiants: vi.fn(async () => [...ids, { famille: "k5" as const, decision: "etranger" }]),
      decision: vi.fn(async () => ({ etiquette }) as unknown as DecisionPortfolio),
      droits: vi.fn(async () => ({ etiquette }) as unknown as DroitsPortfolio),
      source: vi.fn(async () => ({ etiquette }) as unknown as SourcePortfolio),
    } satisfies AutoritePortfolio;
  }

  it("liste les identités de chaque part qu'elle possède, et adresse chaque lecture à sa seule part", async () => {
    const a05 = part(ids05, "05"), a06 = part(ids06, "06");
    const composite = composerAutoritesPortfolio([{ autorite: a05, possede: possedeStudio05 }, { autorite: a06, possede: possedeStudio06 }]);
    expect(composite.familles).toEqual(["k5"]);
    expect(await composite.identifiants(tx, contexte)).toEqual([...ids05, ...ids06]);
    expect(await composite.decision(tx, contexte, ids05[0])).toEqual({ etiquette: "05" });
    expect(await composite.source(tx, contexte, ids06[0])).toEqual({ etiquette: "06" });
    expect(await composite.droits(tx, contexte, ids06[0])).toEqual({ etiquette: "06" });
    expect(a05.decision).toHaveBeenCalledExactlyOnceWith(tx, contexte, ids05[0]);
    expect(a06.decision).not.toHaveBeenCalled();
    // Une identité que personne ne possède, ou d'une autre famille, n'est pas qualifiée.
    expect(await composite.decision(tx, contexte, { famille: "k5", decision: "etranger" })).toBeNull();
    expect(await composite.source(tx, contexte, id4)).toBeNull();
    expect(await qualifierElementPortfolio(tx, composite, contexte, { famille: "k5", decision: "etranger" })).toBeNull();
  });

  it("ne qualifie pas une identité revendiquée par deux parts", async () => {
    const a = part(ids06, "a"), b = part(ids06, "b");
    const composite = composerAutoritesPortfolio([{ autorite: a, possede: possedeStudio06 }, { autorite: b, possede: possedeStudio06 }]);
    expect(await composite.identifiants(tx, contexte)).toEqual([]);
    expect(await composite.decision(tx, contexte, ids06[0])).toBeNull();
    expect(a.decision).not.toHaveBeenCalled();
    expect(b.decision).not.toHaveBeenCalled();
  });

  it("distingue les préfixes : s05- pour Studio 05, numéro nu pour Studio 06", () => {
    expect([possedeStudio05(ids05[0]), possedeStudio06(ids05[0])]).toEqual([true, false]);
    expect([possedeStudio05(ids06[0]), possedeStudio06(ids06[0])]).toEqual([false, true]);
    expect(possedeStudio06({ famille: "k4", decision: "12" })).toBe(false);
    expect(possedeStudio05({ famille: "k5", decision: "s05-0" })).toBe(false);
  });
});

describe("publication Studio 05 reçue par le Portfolio", () => {
  it("ne transmet du rapport que le titre et la conclusion approuvée, jamais la référence du site", async () => {
    const ref = { projet: "A", etude: "s05-12", variante: "40", revision: "3" };
    const c: ContenuK5 = {
      dossier: "A", projetStudio: "A", decision: "s05-7", etudes: [{ ref, empreinte: h("1") }],
      conclusions: [{ id: "c", source: ref, texte: "Conclusion de recette.", empreinte: h("2") }],
    };
    const publication05 = {
      format: "studio05.publication-site/1", etude: "12", etudeRevision: 3, projet: "A", empreinte: h("1"),
      rapport: {
        cadre: { nom: "Étude de recette", question: "Q", territoire: "Lieu-Fictif", phase: "", scenario: "" },
        recit: [], referenceSite: { entree: { point: [-20.1234567, 30.7654321] } }, contexteSite: { perimetres: [{ anneau: [[-20.1234567, 30.7654321]] }] },
        conclusion: "Conclusion de recette.",
      },
    } as unknown as PublicationSite;
    const element = await qualifierElementPortfolio(tx, {
      ...autoriteDeRecette(
        { famille: "k5", origine: "studio05", auteur: "auteur", publicationId: "40", publication: publication05, contenu: c },
        { famille: "k5", origine: "studio05", decision: { id: "s05-7", etat: "approuvee", dossier: "A", projetStudio: "A", etudes: c.etudes, conclusions: c.conclusions } },
        { famille: "k5", origine: "studio05", contexte: { dossier: "A", projetStudio: "A" }, lecteur: "destinataire", droitsK5: relectures },
      ), familles: ["k5"],
    }, contexte, { famille: "k5", decision: "s05-7" });
    expect(element).toEqual({
      ref: { famille: "k5", decision: "s05-7", sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      titre: "Étude de recette", revision: "3", chemin: null, conclusions: ["Conclusion de recette."], zoneNonMontree: true,
    });
  });
});

// ECO-L08b-3 : réception d'une publication figée de Studio 06 (aucune remise Studio, aucun montant).
const pub06 = {
  format: "studio06.publication-economique/1", etude: "12", etudeRevision: 3,
  rattachement: { type: "projet", projectId: "A" }, empreinte: h("1"), cles: [],
  rapport: { question: "Question de recette", conclusion: "Conclusion de recette." },
} as unknown as PublicationEconomique;
const ref06 = { projet: "A", etude: "12", variante: "40", revision: "3" };
const conclusion06 = { id: "conclusion-40", source: ref06, texte: "Conclusion de recette.", empreinte: h("2") };
const contenu06: ContenuK5 = { dossier: "A", projetStudio: "A", decision: "7", etudes: [{ ref: ref06, empreinte: h("1") }], conclusions: [conclusion06] };
const id06 = { famille: "k5", decision: "7" } as const;
const source06 = { famille: "k5", origine: "studio06", publicationId: "40", publication: pub06, contenu: contenu06 } satisfies SourcePortfolio;
const decision06 = {
  famille: "k5", origine: "studio06",
  decision: { id: "7", etat: "approuvee", dossier: "A", projetStudio: "A", etudes: contenu06.etudes, conclusions: contenu06.conclusions },
} satisfies DecisionPortfolio;
const droits06 = {
  famille: "k5", origine: "studio06", contexte: { dossier: "A", projetStudio: "A" }, lecteur: "destinataire", droitsK5: relectures,
} satisfies DroitsPortfolio;
const lire06 = (source: SourcePortfolio | null = source06, decision: DecisionPortfolio | null = decision06, droits: DroitsPortfolio | null = droits06) =>
  qualifierElementPortfolio(tx, { ...autoriteDeRecette(source, decision, droits), familles: ["k5"] }, contexte, id06);

describe("ECO-L08b-3 : publication Studio 06 reçue par le Portfolio", () => {
  it("reçoit la référence approuvée, avec la question pour titre, sans lien fabriqué ni montant", async () => {
    const element = await lire06();
    expect(element).toEqual({
      ref: { famille: "k5", decision: "7", sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      titre: "Question de recette", revision: "3", chemin: null, conclusions: ["Conclusion de recette."],
    });
    expect(await lire06()).toEqual(element);
  });

  it("refuse une décision non approuvée, retirée ou d'un autre dossier", async () => {
    for (const etat of ["non-validee", "retiree", "perimee"] as const) {
      expect(await lire06(source06, { ...decision06, decision: { ...decision06.decision, etat } })).toBeNull();
    }
    expect(await lire06(source06, { ...decision06, decision: { ...decision06.decision, id: "8" } })).toBeNull();
    expect(await lire06(source06, decision06, { ...droits06, contexte: { dossier: "B", projetStudio: "B" } })).toBeNull();
  });

  it("refuse un autre lecteur et des droits retirés au demandeur ou au lecteur", async () => {
    expect(await lire06(source06, decision06, { ...droits06, lecteur: "autre" })).toBeNull();
    expect(await lire06(source06, decision06, { ...droits06, droitsK5: { ...relectures, auteur: () => null } })).toBeNull();
    expect(await lire06(source06, decision06, { ...droits06, droitsK5: { ...relectures, destinataire: () => null } })).toBeNull();
    expect(await lire06(source06, decision06, { ...droits06, droitsK5: null })).toBeNull();
  });

  it("vérifie memePublication à la réception : autre empreinte, autre révision ou autre publication refusées", async () => {
    expect(await lire06({ ...source06, publication: { ...pub06, empreinte: h("9") } })).toBeNull();
    expect(await lire06({ ...source06, publication: { ...pub06, etudeRevision: 4 } })).toBeNull();
    expect(await lire06({ ...source06, publicationId: "41" })).toBeNull();
    expect(await lire06({ ...source06, publication: { ...pub06, rattachement: { type: "autonome" } } as unknown as PublicationEconomique })).toBeNull();
    const intrus = { ref: { ...ref06, etude: "13" }, empreinte: h("1") };
    const etudes = [...contenu06.etudes, intrus];
    expect(await lire06({ ...source06, contenu: { ...contenu06, etudes } }, { ...decision06, decision: { ...decision06.decision, etudes } })).toBeNull();
  });

  it("ne mélange jamais une source Studio 06 avec une décision ou des droits de remise Studio", async () => {
    expect(await lire06(source06, decisionK5, droits06)).toBeNull();
    expect(await lire06(source06, decision06, droitsK5)).toBeNull();
    expect(await lire06(sourceK5, decision06, droits06)).toBeNull();
  });
});

// GDE-L12c : publication Studio 05 dont le récit figé cite des diagrammes GeoData publiés.
const diagramme = (id: string, revision: number, zoneRevision: number) => ({
  format: "geospatial-diagram/1", id, revision, zone: { id: "z-1", revision: zoneRevision }, empreinte: h(id.slice(-1)),
});
const carte = (id: string, reference: unknown) => ({ format: "studio05-recit/2", id, titre: "", legende: "", mode: "Territorial / SIG", vue: "Plan 2D", reference });
const pub05 = (recit: unknown[], zoneEtude?: unknown) => ({
  format: "studio05.publication-site/1", etude: "12", etudeRevision: 3, projet: "A", empreinte: h("1"),
  rapport: { cadre: { nom: "Étude de recette", question: "" }, recit, ...(zoneEtude ? { zoneEtude } : {}) },
}) as unknown as PublicationSite;
const ref05 = { projet: "A", etude: "s05-12", variante: "40", revision: "3" };
const contenu05: ContenuK5 = { dossier: "A", projetStudio: "A", decision: "s05-7", etudes: [{ ref: ref05, empreinte: h("1") }], conclusions: [] };
const id05 = { famille: "k5", decision: "s05-7" } as const;
const decision05 = {
  famille: "k5", origine: "studio05",
  decision: { id: "s05-7", etat: "approuvee", dossier: "A", projetStudio: "A", etudes: contenu05.etudes, conclusions: [] },
} satisfies DecisionPortfolio;
const droits05 = {
  famille: "k5", origine: "studio05", contexte: { dossier: "A", projetStudio: "A" }, lecteur: "destinataire", droitsK5: relectures,
} satisfies DroitsPortfolio;
// Par défaut, le lecteur (« destinataire ») est l'auteur de la publication.
const lire05 = (recit: unknown[], auteur = "destinataire", zoneEtude?: unknown, exporte?: boolean) => qualifierElementPortfolio(tx, {
  ...autoriteDeRecette({ famille: "k5", origine: "studio05", publicationId: "40", publication: pub05(recit, zoneEtude), contenu: contenu05, auteur, ...(exporte === undefined ? {} : { exporte }) },
    decision05, droits05),
  familles: ["k5"],
}, contexte, id05);

describe("GDE-L12c : diagrammes cités par une publication Studio 05, reçus par le Portfolio", () => {
  it("garde l'empreinte d'avant GDE-L12c pour une publication sans diagramme cité", async () => {
    const element = await lire05([carte("c-1", { genre: "situation", zone: { id: "z-1", revision: 2 } })]);
    // Formule d'avant GDE-L12c, recopiée : les versions du Portfolio déjà enregistrées gardent leur référence.
    const avant = empreintePortfolio([
      "studio05.publication-site/1", "40", "12", 3, h("1"), "A", "A", "s05-7", "Étude de recette",
      [JSON.stringify([JSON.stringify(["A", "s05-12", "40", "3"]), h("1")])].sort(), [],
    ]);
    expect(element).toEqual({ ref: { famille: "k5", decision: "s05-7", sha256: avant }, titre: "Étude de recette", revision: "3", chemin: null, conclusions: [] });
    expect(element).not.toHaveProperty("diagrammes");
  });

  it("liste les diagrammes cités, sans doublon, hors de l'empreinte de l'élément (GDE-L12c-r1)", async () => {
    const d1 = diagramme("d-a", 3, 2), d2 = diagramme("d-b", 1, 2);
    const element = await lire05([
      carte("c-1", { genre: "diagramme", diagramme: d1 }), carte("c-2", { genre: "situation", zone: { id: "z-1", revision: 2 } }),
      carte("c-3", { genre: "diagramme", diagramme: d2 }), carte("c-4", { genre: "diagramme", diagramme: d1 }),
    ]);
    // GDE-L12d : identifiants du diagramme et de sa zone, pour l'adresse directe vers GeoData (aucune position).
    expect(element?.diagrammes).toEqual([
      { id: "d-a", zoneId: "z-1", revision: 3, zoneRevision: 2 }, { id: "d-b", zoneId: "z-1", revision: 1, zoneRevision: 2 }]);
    // E66 : un autre lecteur du Portfolio ne reçoit ni l'identifiant ni la révision, du diagramme comme de la zone.
    const autrui = await lire05([carte("c-1", { genre: "diagramme", diagramme: d1 })], "autre-compte");
    expect(autrui?.diagrammes).toEqual([{ reserve: "auteur" }]);
    expect(autrui?.ref).toEqual(element?.ref);
    // Élément ancien (enregistré avant L12c) dont la publication cite un diagramme : son empreinte est celle de
    // l'ancienne formule, recopiée ; la publication figée (empreinte h("1")) couvre déjà le récit.
    const avant = empreintePortfolio([
      "studio05.publication-site/1", "40", "12", 3, h("1"), "A", "A", "s05-7", "Étude de recette",
      [JSON.stringify([JSON.stringify(["A", "s05-12", "40", "3"]), h("1")])].sort(), [],
    ]);
    expect(element?.ref.sha256).toBe(avant);
    const autre = await lire05([carte("c-1", { genre: "diagramme", diagramme: diagramme("d-a", 4, 2) })]);
    expect(autre?.ref.sha256).toBe(avant);
  });

  it("dit à tout autre lecteur que l'auteur « réservé », sans identifiant ; la zone d'étude passe par nom et surface, hors empreinte", async () => {
    const recit = [carte("c-1", { genre: "diagramme", diagramme: diagramme("d-a", 3, 2) }), carte("c-2", { genre: "diagramme", diagramme: diagramme("d-b", 1, 2) })];
    const membre = await lire05(recit, "auteur-de-l-etude", { nom: "Zone nord", surfaceM2: 1235 }, true);
    expect(membre?.diagrammes).toEqual([{ reserve: "auteur" }, { reserve: "auteur" }]);
    expect(JSON.stringify(membre)).not.toMatch(/d-a|d-b|z-1/);
    expect(membre?.zoneEtude).toEqual({ nom: "Zone nord", surfaceM2: 1235 });
    expect(membre).not.toHaveProperty("zoneNonMontree");
    expect(membre?.ref.sha256).toBe((await lire05(recit))?.ref.sha256);
    // Auteur inconnu de la source : réservé aussi (jamais l'adresse par défaut).
    const sansAuteur = await qualifierElementPortfolio(tx, { ...autoriteDeRecette({ famille: "k5", origine: "studio05", auteur: "", publicationId: "40",
      publication: pub05(recit), contenu: contenu05 }, decision05, droits05), familles: ["k5"] }, contexte, id05);
    expect(sansAuteur?.diagrammes).toEqual([{ reserve: "auteur" }, { reserve: "auteur" }]);
  });

  const situation = [carte("c-1", { genre: "situation", zone: { id: "z-1", revision: 2 } })];
  const figee = { nom: "Zone nord", surfaceM2: 1235 };
  it.each([
    ["nom et surface figés, membre qui peut exporter", figee, "autre", true, figee, undefined],
    ["nom et surface figés, membre sans ce droit", figee, "autre", false, undefined, true],
    ["nom et surface figés, droit non précisé", figee, "autre", undefined, undefined, true],
    ["nom et surface figés, auteur", figee, "destinataire", false, figee, undefined],
    ["zone désignée sans nom ni surface figés, membre qui peut exporter", undefined, "autre", true, undefined, true],
    ["zone désignée sans nom ni surface figés, membre sans ce droit", undefined, "autre", false, undefined, true],
    ["zone désignée sans nom ni surface figés, auteur", undefined, "destinataire", true, undefined, undefined],
  ])("zone d'étude, %s", async (_cas, zone, auteur, exporte, lue, nonMontree) => {
    const element = await lire05(situation, auteur, zone, exporte);
    expect([element?.zoneEtude, element?.zoneNonMontree]).toEqual([lue, nonMontree]);
  });

  it("ne dit rien de la zone d'étude quand la publication n'en désigne aucune", async () => {
    expect(await lire05([], "autre", undefined, false)).not.toHaveProperty("zoneNonMontree");
  });
});

/** Table des versions en mémoire : ajoute, et cherche par la clé de demande, par l'empreinte, ou la tête. */
function versionsEnMemoire() {
  type Ligne = { version: number; parent: number | null; creeLe: Date; demande: string; sha256: string };
  const lignes: Ligne[] = [];
  const lire = (filtre: SQL) => {
    const { params } = new PgDialect().sqlToQuery(filtre);
    const parValeur = (trouver: (l: Ligne) => string) => lignes.filter((l) => params.includes(trouver(l)));
    return {
      limit: async (n: number) => [...parValeur((l) => l.demande), ...parValeur((l) => l.sha256)].slice(0, n),
      orderBy: () => ({ limit: async (n: number) => [...lignes].reverse().slice(0, n) }),
    };
  };
  const memoire = {
    select: () => ({ from: () => ({ where: lire }) }),
    insert: () => ({ values: (l: Omit<Ligne, "creeLe">) => ({ returning: async () => { const cree = { ...l, creeLe: new Date(0) }; lignes.push(cree); return [cree]; } }) }),
  };
  return { lignes, tx: memoire as unknown as Tx };
}

describe("enregistrement d'une version Portfolio", () => {
  it("une clé de demande n'est dite enregistrée que si elle est gardée", async () => {
    const autorite = autoriteDeRecette(), { lignes, tx } = versionsEnMemoire();
    const source = (await lireK5(autorite))!.ref;
    const proposer = (demande: string, parent: number | null) => enregistrerVersionPortfolio(tx, autorite, contexte, { demande, parent, sources: [source] });
    expect(await proposer("une", null)).toMatchObject({ etat: "cree", version: { version: 1 } });
    expect(await proposer("une", null)).toMatchObject({ etat: "rejoue", version: { version: 1 } });
    expect(await proposer("deux", null)).toEqual({ etat: "conflit" });
    expect(await proposer("deux", 1)).toMatchObject({ etat: "cree", version: { version: 2 } });
    expect(await proposer("deux", 1)).toMatchObject({ etat: "rejoue", version: { version: 2 } });
    expect(await proposer("une", 1)).toEqual({ etat: "conflit" });
    expect(lignes).toHaveLength(2);
  });
});
