import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContexteTerritorial } from "./ContexteTerritorial";
import { describe, expect, it } from "vitest";
import { empriseSite, lireDroits, PERIMETRES_NON_DEFINIS, QUALIFIEE } from "@parcours/geodata-model";
import type { BlocRecu, FicheRecue, ReponseBlocs, SitePriveRecu, VersionRecue } from "../../client";
import { blocsConsultables, empriseValide, quartierConfirme, quartierDe, siteConfirme } from "./contexte-territorial";

const quartier = { coucheId: "quartiers-test", code: "004", versionId: "quartiers-v1" };

function fiche(version: Partial<VersionRecue> = {}): FicheRecue {
  return {
    niveau: "quartier", code: quartier.code, nom: null, proprietes: {}, indicateurs: [], geometrieReparee: false,
    emprise: { coordinates: [] }, centre: { coordinates: [0, 0] },
    couche: {
      id: quartier.coucheId, titre: "Quartiers", niveau: "quartier", description: "", typeGeometrie: "polygone", raster: null,
      proprietesExposees: [], indicateurs: [], styleDefaut: { mode: "categories" }, nombreObjets: 1, emprise: null,
      version: {
        id: quartier.versionId, qualification: QUALIFIEE, etat: "publiee", privee: false, synthetique: true,
        droits: lireDroits({ consultation: "autorise" }), libelle: "", empreinte: "", urlSource: null, recupereLe: null,
        periode: null, licence: "", attribution: "", crsSource: "", precision: null, transformations: [], publieeLe: null,
        source: { id: "source-test", titre: "", producteur: "", theme: "", couverture: "", description: "" },
        ...version,
      },
    },
  };
}

const bloc: BlocRecu = {
  identite: { sourceId: "source-test", code: "001" }, quartierParent: { ...quartier },
  objet: { coucheId: "blocs-test", code: "objet-1", versionId: "blocs-v3" },
  statut: "publiee", emprise: [-1, -1, 1, 1], nom: "Bloc test", type: "test", precision: null, provenance: "test",
};
const reponse: ReponseBlocs = { quartier: { ...quartier }, motif: null, blocs: [bloc] };

const site: SitePriveRecu = {
  id: "site-test", nom: "Test", actif: true, revision: 1, portee: "privee", origine: "emplacement",
  geometrie: { repere: "geographic", type: "Point", coordinates: [1, 2] },
  creeLe: "", modifieLe: "", perimetres: PERIMETRES_NON_DEFINIS,
};
const garde = { actif: true, motif: "test" };

describe("Cadrage du contexte territorial", () => {
  it("accepte les bornes de WGS 84 et le cas ponctuel SU-3, sans modifier l'entrée", () => {
    const limites = Object.freeze([-180, -90, 180, 90]);
    expect(empriseValide(limites)).toEqual(limites);
    expect(empriseValide(limites)).not.toBe(limites);
    expect(empriseValide(empriseSite(site.geometrie))).toEqual([1, 2, 1, 2]);
  });

  it("rejette les bornes absentes, incomplètes, non finies, inversées ou hors repère", () => {
    for (const e of [
      undefined, null, [], [0, 1, 2], [0, 1, 2, 3, 4], [0, NaN, 1, 2], [0, 0, Infinity, 2],
      [2, 0, 1, 1], [0, 2, 1, 1], [-181, 0, 1, 1], [0, -91, 1, 1], [0, 0, 181, 1], [0, 0, 1, 91],
    ]) expect(empriseValide(e)).toBeNull();
  });
});

describe("Quartier candidat à la consultation des Blocs", () => {
  it("préserve le code exact et laisse au serveur la vérification de la preuve masquée", () => {
    expect(quartierDe(fiche())).toEqual(quartier);
    expect(quartierDe(fiche({ etat: undefined }))).toEqual(quartier);
  });

  it("attend une confirmation explicite du serveur même si la fiche est encore consultable", () => {
    expect(quartierDe(fiche({ privee: undefined }))).toBeNull();
    expect(quartierConfirme(quartier, reponse)).toBe(true);
    expect(quartierConfirme(quartier, { quartier: null, blocs: [], motif: "quartier_parent_absent" })).toBe(false);
    expect(quartierConfirme(quartier, { quartier, blocs: [], motif: "quartier_parent_non_qualifie" })).toBe(false);
    expect(quartierConfirme(quartier, { quartier: { ...quartier, versionId: "autre" }, blocs: [], motif: null })).toBe(false);
    for (const motif of ["blocs_non_definis", "source_retiree"] as const) {
      expect(quartierConfirme(quartier, { quartier, blocs: [], motif })).toBe(true);
    }
  });

  it("exige le niveau de l'objet, même si la couche s'appelle Quartiers", () => {
    expect(quartierDe(null)).toBeNull();
    for (const niveau of [null, "commune", "quartier-commercial", "Quartier"]) {
      expect(quartierDe({ ...fiche(), niveau })).toBeNull();
    }
  });

  it("rejette une qualification absente ou provisoire et tout droit de consultation non autorisé", () => {
    expect(quartierDe(fiche({ qualification: undefined }))).toBeNull();
    expect(quartierDe(fiche({ qualification: { etat: "provisoire", motif: "test", decision: null } }))).toBeNull();
    for (const consultation of ["inconnu", "refuse", undefined]) {
      expect(quartierDe(fiche({ droits: lireDroits({ consultation }) }))).toBeNull();
    }
  });

  it("écarte les références incomplètes et les versions privées, retirées ou en préparation", () => {
    const f = fiche();
    expect(quartierDe({ ...f, code: "00\u00004" })).toBeNull();
    expect(quartierDe({ ...f, couche: { ...f.couche, id: "" } })).toBeNull();
    for (const v of [{ id: " " }, { privee: true }, { etat: "retiree" }, { etat: "preparation" }]) {
      expect(quartierDe(fiche(v))).toBeNull();
    }
  });
});

describe("D-GD-60 - lecture des Blocs du quartier", () => {
  it("conserve les révisions propres à chaque Bloc, distinctes de celle du quartier", () => {
    const revision = { ...bloc, objet: { ...bloc.objet, versionId: "blocs-v4" } };
    expect(blocsConsultables(quartier, { ...reponse, blocs: [bloc, revision] })).toEqual([bloc, revision]);
  });

  it("un motif de refus, une réponse incomplète ou un quartier absent ne livre aucun Bloc", () => {
    for (const motif of ["quartier_parent_absent", "quartier_parent_non_qualifie", "source_retiree", "blocs_non_definis"] as const) {
      expect(blocsConsultables(quartier, { ...reponse, motif })).toEqual([]);
    }
    expect(blocsConsultables(quartier, { ...reponse, quartier: null })).toEqual([]);
    expect(blocsConsultables(quartier, {} as ReponseBlocs)).toEqual([]);
  });

  it.each(["coucheId", "code", "versionId"] as const)("contrôle %s sur la réponse puis sur chaque parent", (champ) => {
    const autre = { ...quartier, [champ]: quartier[champ] + " " };
    expect(blocsConsultables(quartier, { ...reponse, quartier: autre })).toEqual([]);
    const blocs = [{ ...bloc, quartierParent: autre }, bloc];
    expect(blocsConsultables(quartier, { ...reponse, blocs })).toEqual([bloc]);
  });

  it("exclut les Blocs retirés, sans identité, sans objet distinct versionné ou sans emprise polygonale valide", () => {
    const blocs: BlocRecu[] = [
      { ...bloc, statut: "retiree" }, { ...bloc, identite: { ...bloc.identite, code: " " } },
      { ...bloc, identite: { ...bloc.identite, sourceId: "" } }, { ...bloc, objet: quartier },
      ...["coucheId", "code", "versionId"].map((champ) => ({ ...bloc, objet: { ...bloc.objet, [champ]: "" } })),
      { ...bloc, emprise: [0, 0, 0, 1] }, { ...bloc, emprise: [0, 0, 1, 91] }, { ...bloc, emprise: [0, 0, 1, NaN] },
    ];
    expect(blocsConsultables(quartier, { ...reponse, blocs })).toEqual([]);
  });
});

describe("SU-3 - site privé confirmé", () => {
  it("retient uniquement le site actif, quel que soit l'ordre de la liste", () => {
    expect(siteConfirme({ garde, sites: [{ ...site, id: "autre", actif: false }, site] })).toBe(site);
  });

  it("refuse un désaccord de garde et toute ambiguïté sur le site actif", () => {
    expect(siteConfirme({ garde: { ...garde, actif: false }, sites: [site] })).toBeNull();
    for (const sites of [[], [{ ...site, actif: false }], [site, { ...site, id: "autre" }]]) {
      expect(siteConfirme({ garde, sites })).toBeNull();
    }
  });

  it("n'autorise aucun cadrage avec une géométrie ou des périmètres invalides", () => {
    expect(siteConfirme({ garde, sites: [{ ...site, geometrie: { repere: "geographic", type: "Point", coordinates: [181, 0] } }] })).toBeNull();
    expect(siteConfirme({ garde, sites: [{ ...site, perimetres: [{ echelle: "urbain", rayonM: -1 }] }] })).toBeNull();
  });

  it("exige portée privée, identifiant et révision entière positive", () => {
    expect(siteConfirme({ garde, sites: [{ ...site, id: " " }] })).toBeNull();
    expect(siteConfirme({ garde, sites: [Object.assign({}, site, { portee: "publique" })] })).toBeNull();
    for (const revision of [0, -1, NaN, 1.5, Infinity]) {
      expect(siteConfirme({ garde, sites: [{ ...site, revision }] })).toBeNull();
    }
  });
});

describe("Contexte territorial dans Source", () => {
  const inattendu = () => { throw new Error("Action sans choix explicite"); };
  const afficher = (props: Partial<ComponentProps<typeof ContexteTerritorial>>) => renderToStaticMarkup(
    createElement(ContexteTerritorial, {
      unite: null, zone: null, fiche: null, empriseFiche: null, site: null, fond: null,
      neutreDisponible: true, neutreApplique: false,
      onCadrer: inattendu, onNavigation: inattendu, onFondNeutre: inattendu, ...props,
    }),
  );

  it("ne déduit aucun contexte de la caméra ni de la présence d’un site actif", () => {
    const html = afficher({ site: { ...site, nom: "Nom confidentiel" }, fond: "neutre", neutreApplique: true });
    expect(html).toContain('data-gd-contexte="vide"');
    expect(html).not.toContain("Nom confidentiel");
    expect(html.match(/Non évalué/g)).toHaveLength(4);
    expect(html).toContain("Blocs non définis");
    expect(html).toMatch(/data-gd-contexte-bloc[^>]*disabled/);
  });

  it("suspend la commande privée sans site, sans fond connu ou sans fond neutre disponible", () => {
    for (const props of [{ fond: "neutre" }, { site }, { site, fond: "raster", neutreDisponible: false }] as const) {
      expect(afficher(props)).toMatch(/data-gd-contexte-site[^>]*disabled/);
    }
    expect(afficher({ site, fond: "raster" })).toMatch(/data-gd-contexte-site[^>]*aria-haspopup="dialog"/);
  });

  it("reprend le nom et la version de l’unité sans annoncer de statut non attesté", () => {
    const html = afficher({ unite: { nom: "Nom & test", ...quartier, emprise: null }, fiche: fiche() });
    expect(html).toContain('data-gd-contexte="unite"');
    expect(html).toContain('translate="no">Nom &amp; test');
    expect(html).toContain(quartier.versionId);
    expect(html).not.toContain("Publié");
    expect(html).not.toContain(">Quartier<");
  });
});
