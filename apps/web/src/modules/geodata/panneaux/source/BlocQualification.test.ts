import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CelluleDisponibilite } from "@parcours/geodata-model";
import type { RegistreSourcesRecu, SourceRegistreRecue } from "../../client";
import { BlocQualification, type BlocQualificationProps } from "./BlocQualification";
import { NaturesReference } from "./NaturesReference";
import { PastilleEtat } from "./PastilleEtat";
import { QualificationSource, type QualificationSourceProps } from "./QualificationSource";

const source: SourceRegistreRecue = {
  id: "ref", producteur: "Producteur témoin", jeu_ou_service: "Produit témoin", taxonomie: ["A01.01"],
  niveau_preuve: "D", preuve: "Document", territoire_declare: "Zone déclarée", url_documentaire: null,
  acces: "", formats: "", licence_indicative: "", limites: "", statut: "", verification_connecteur: "",
  couverture_effective: "", stockage_effectif: "", droits: {}, politique_candidate: [], autorisation_exploitation: false,
};
const registre: RegistreSourcesRecu = {
  empreinte: "generation", sources: [source], total: 1, schema: "", date: null, statut: null, taxonomieReference: null,
  chargeLe: "", niveauxPreuve: [], domaines: [], familles: [], sousFamilles: [],
};
const projections = {
  regroupements: { registreRevision: "generation" },
  references: [{ id: source.id, natures: [
    { code: "N04", provenance: "Document principal" },
    { code: "N07", provenance: "Document complémentaire" },
  ] }],
};
const cellule: CelluleDisponibilite = {
  code: "A01.01", famille: "A01", nom: "Témoin", etat: "publie",
  sources: { publie: 1, verifie: 0, declare: 0, candidat: 0 },
  entrees: [
    { type: "publication", ref: "ref", etat: "publie", motif: "objets-dans-territoire", justification: null },
    { type: "registre", ref: "ref", etat: "hors-territoire", motif: "territoire-autre-pays", justification: null },
  ],
};
const resultat = { sourceId: "ref", sousFamilles: [cellule.code], retenue: false };
const pret = {
  etat: "pret", registre, projections, cellules: [cellule], resultats: [resultat],
  onOuvrirDonnee: vi.fn(), onOuvrirFournisseur: vi.fn(), onRetenir: vi.fn(),
} satisfies BlocQualificationProps;

function rendre(props: BlocQualificationProps) {
  return renderToStaticMarkup(createElement(BlocQualification, props));
}

describe("SRC-2a : les résultats de la sélection croisée", () => {
  it("distingue chargement, erreur et liste vide", () => {
    expect(rendre({ etat: "chargement" })).toContain("Chargement");
    expect(rendre({ etat: "erreur", onReessayer: vi.fn() })).toContain("Réessayer");
    expect(rendre({ ...pret, resultats: [] })).toContain("Aucun résultat");
  });

  it("affiche l’état de la référence sans lui attribuer la publication de la cellule", () => {
    const html = rendre(pret);
    expect(html).toContain("Produit témoin");
    expect(html).toContain("Producteur témoin");
    expect(html).toContain('data-etat="hors-territoire"');
    expect(html).toContain("Hors du territoire");
    expect(html).not.toContain("Publié et consultable");
    expect(html).toMatch(/N04.*N07.*Preuve .*D</);
    expect(html).toContain("Fiches");
    expect(pret.onRetenir).not.toHaveBeenCalled();
    expect(pret.onOuvrirFournisseur).not.toHaveBeenCalled();
  });

  it("écarte les références disparues et les rattachements d’une sélection périmée", () => {
    expect(rendre({ ...pret, resultats: [{ ...resultat, sourceId: "retiree" }] })).toContain("Aucun résultat");
    const html = rendre({ ...pret, resultats: [{ ...resultat, sousFamilles: ["A01.02"] }] });
    expect(html).not.toContain("A01.02");
    expect(html).toContain("Non évalué");
  });

  it("rend les deux provenances dans l’ordre et refuse une projection d’une autre révision", () => {
    const html = renderToStaticMarkup(createElement(NaturesReference, { sourceId: "ref", registre, projections }));
    expect(html).toMatch(/N04.*Document principal.*N07.*Document complémentaire/);
    const ancienne = rendre({ ...pret, projections: { ...projections, regroupements: { registreRevision: "autre" } } });
    expect(ancienne).toContain("Nature inconnue");
    expect(ancienne).not.toContain("N07");
  });

  it("explicite un blocage et laisse au parent l’état retenu", () => {
    const refus = rendre({ ...pret, resultats: [{ ...resultat, motif: "Choix bloqué" }] });
    expect(refus).toMatch(/disabled="" aria-describedby="[^"]+">Retenir/);
    expect(refus).toContain("Choix bloqué");
    expect(rendre({ ...pret, resultats: [{ ...resultat, retenue: true }] })).toMatch(/aria-pressed="true" disabled="">Retenue/);
    expect(rendre({ ...pret, onRetenir: undefined })).toContain("La sélection de données est indisponible.");
  });

  it("ne propose la suite mobile que pour plusieurs références visibles", () => {
    expect(rendre(pret)).not.toContain("Voir les autres résultats");
    const html = rendre({ ...pret, registre: { ...registre, sources: [source, { ...source, id: "autre" }] },
      resultats: [resultat, { ...resultat, sourceId: "autre" }] });
    expect(html).toMatch(/aria-expanded="false">Voir les autres résultats/);
  });

  it("associe chaque motif visuel à une indication textuelle", () => {
    for (const etat of ["publie", "verifie", "declare", "candidat", "aucun", "hors-territoire"] as const) {
      const html = renderToStaticMarkup(createElement(PastilleEtat, { etat }));
      expect(html).toContain('data-etat="' + etat + '"');
      expect(html).toMatch(/<span>[^<]+<\/span>/);
    }
  });
});

describe("raccord du bloc 2 à PR-S2", () => {
  const extrait = { ...source, taxonomie: ["B01.01", "A01.01"] };
  const natif = {
    ...registre, sources: [extrait, { ...source, id: "ecarte", jeu_ou_service: "Hors filtre" }],
    familles: [{ code: "A01", domaine: "A", nom: "Premier" }, { code: "B01", domaine: "B", nom: "Second" }],
    sousFamilles: [{ code: "A01.01", famille: "A01", nom: "Un" }, { code: "B01.01", famille: "B01", nom: "Deux" }],
  };
  const generation = { registreRevision: natif.empreinte, revision: "courante", chargeLe: "" };
  const lecture = { ...projections, regroupements: generation };
  function panneau(props: Partial<QualificationSourceProps> = {}) {
    return renderToStaticMarkup(createElement(QualificationSource, {
      etat: "pret", registre: { ...natif, sources: [extrait] }, natif, sources: [extrait],
      generation, projections: lecture, matrice: null, zone: null,
      familles: [], domaine: "", famille: "", sous: "", nature: "",
      onReessayer: vi.fn(), onOuvrirPublication: vi.fn(), ...props,
    }));
  }

  it.each(["A", "A01", "A01.01"])("n’ouvre que les fiches de l’axe %s dans un produit multi-familles", (axe) => {
    const html = panneau({ familles: [axe] });
    expect(html).toContain("A01.01");
    expect(html).not.toContain("B01.01");
    expect(html).not.toContain("Hors filtre");
    expect(html).toContain("La sélection de données est indisponible.");
  });

  it("croise les filtres du panneau, y compris la nature secondaire, et conserve l’ordre transmis", () => {
    expect(panneau({ domaine: "B", familles: ["A"] })).toContain("Aucun résultat");
    expect(panneau({ famille: "A01", nature: "N07" })).toContain("Produit témoin");
    expect(panneau({ nature: "N01" })).toContain("Aucun résultat");
    expect(panneau({ sources: [...natif.sources].reverse() })).toMatch(/Hors filtre.*Produit témoin/);
  });

  it("attend le registre complet, distingue une sélection vide et rejette les révisions incohérentes", () => {
    expect(panneau({ natif: null })).toContain("Chargement");
    expect(panneau({ sources: [] })).toContain("Aucun résultat");
    expect(panneau({ natif: { ...natif, empreinte: "autre" } })).toContain("Réessayer");
    expect(panneau({ generation: { ...generation, registreRevision: "autre" } })).toContain("Réessayer");
    expect(panneau({ generation: { ...generation, revision: "autre" } })).toContain("Réessayer");
  });
});
