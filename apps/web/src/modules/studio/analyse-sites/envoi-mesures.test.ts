import { describe, expect, it } from "vitest";
import en from "../../../lib/i18n/en.json";
import { Traducteur } from "../../../lib/i18n/traduire";
import { destinationProposee, lireEnvois, ouvrirEnvoi, resumeEnvoi, revisionsDifferentes, situationEnvoi, valeurMesure } from "./envoi-mesures";
import { MESSAGES_ENVOI as E, MESSAGES_LIVRER } from "./messages";
import { messageRefus } from "./livrer-client";

const envoi = (etude: string, revision = 3) => ({ id: "9", publication: "5", revision, etude, envoyeLe: "2026-12-22T19:05:00.000Z", mesures: 1, empreinte: "a" });
const mesure = (rang: number, emprise: number | null) => ({ rang, valeurs: emprise === null ? null : [
  { grandeur: "pourcentage", valeur: 17.31, unite: "%" }, { grandeur: "numerateur", valeur: emprise, unite: "m2" }] });
const reponse = (x: Record<string, unknown> = {}) => ({
  envois: [], anterieur: null, destinations: [{ id: "7", question: "Coût ?" }, { id: "8", question: "Autre ?" }], revisions: [], export: true, motif: null,
  contenu: { mesures: [mesure(1, 27809.12), mesure(2, null)] }, couchePersonnelle: true, ...x,
});
const lue = (x?: Record<string, unknown>) => lireEnvois(reponse(x))!;

describe("QA-29 · envoi des mesures à Studio 06 (écran de Studio 05)", () => {
  it("dit l'état, et n'ouvre la section que sur un refus ou une révision non envoyée après une première remise", () => {
    const cas = [
      [{}, "non-envoyee", "Studio 06 : révision 4 non envoyée", false],
      [{ envois: [envoi("7", 4)] }, "recue", "Studio 06 : révision 4 reçue", false],
      [{ anterieur: envoi("8") }, "nouvelle-revision", "Studio 06 : révision 4 non envoyée", true],
      [{ destinations: [] }, "sans-etude", E.resumeSansEtude, false],
      [{ motif: "no_measure", contenu: { mesures: [] } }, "sans-mesure", E.resumeSansMesure, false],
      [{ motif: "source_reference_unavailable", contenu: null }, "refuse", E.resumeRefuse, true],
      [{ motif: "recit_reference_unavailable", contenu: null }, "refuse", E.resumeRefuse, true],
      [{ export: false }, "refuse", E.resumeRefuse, true],
    ] as const;
    for (const [x, etat, resume, ouverte] of cas) {
      const e = lue(x);
      expect([situationEnvoi(e).etat, resumeEnvoi(e, 4), ouvrirEnvoi(e)]).toEqual([etat, resume, ouverte]);
    }
    expect([resumeEnvoi(null, 4), ouvrirEnvoi(null)]).toEqual([E.resumeIllisible, false]);
  });

  it("dit pourquoi rien ne part et quoi faire", () => {
    expect(situationEnvoi(lue({ motif: "source_reference_unavailable", contenu: null })).refus).toEqual({ pourquoi: E.refusSource, quoiFaire: E.resoudreSource });
    expect(situationEnvoi(lue({ export: false })).refus).toEqual({ pourquoi: E.refusExport, quoiFaire: E.resoudreExport });
    expect(situationEnvoi(lue()).refus).toBeNull();
    for (const code of ["destination_not_accessible", "export_not_allowed", "no_measure"]) expect(messageRefus(code)).not.toBe(MESSAGES_LIVRER.refusGenerique);
  });

  it("propose l'étude qui a reçu la révision précédente, et retire celles qui ont déjà celle-ci", () => {
    const e = lue({ anterieur: envoi("8") });
    expect(destinationProposee(e, situationEnvoi(e).restantes)).toBe("8");
    expect(situationEnvoi(lue({ envois: [envoi("7", 4)] })).restantes.map((d) => d.id)).toEqual(["8"]);
    expect(destinationProposee(lue(), [])).toBe("");
  });

  it("nomme les révisions quand les études n'ont pas la même, et propose celle en retard", () => {
    const deux = [{ etude: "8", revision: 2 }, { etude: "7", revision: 4 }];
    const e = lue({ envois: [envoi("7", 4)], revisions: deux });
    expect(revisionsDifferentes(e)).toEqual([{ etude: "7", question: "Coût ?", revision: 4 }, { etude: "8", question: "Autre ?", revision: 2 }]);
    expect([ouvrirEnvoi(e), resumeEnvoi(e, 4), destinationProposee(e, situationEnvoi(e).restantes)]).toEqual([true, E.resumeDifferentes, "8"]);
    // Une révision plus récente que les deux : le dernier envoi ne masque pas l'étude la plus en retard.
    const suite = lue({ anterieur: envoi("7", 4), revisions: deux });
    expect([resumeEnvoi(suite, 5), destinationProposee(suite, situationEnvoi(suite).restantes)]).toEqual(["Studio 06 : révision 5 non envoyée", "8"]);
    for (const revisions of [[], [deux[0]], [{ etude: "7", revision: 4 }, { etude: "8", revision: 4 }]]) {
      const x = lue({ envois: [envoi("7", 4)], revisions });
      expect([revisionsDifferentes(x), ouvrirEnvoi(x), resumeEnvoi(x, 4)]).toEqual([[], false, "Studio 06 : révision 4 reçue"]);
    }
  });

  it("écrit la mesure sans séparer le nombre de son unité, dans les deux langues, sans jamais arrondir à zéro", () => {
    const [une, sans] = lue().mesures;
    expect(valeurMesure(une!)).toBe("27\u202f809\u00a0m², soit 17,31\u00a0% du périmètre");
    expect(valeurMesure(sans!)).toBe(E.nonEvaluee);
    expect(valeurMesure({ rang: 1, valeurs: { emprise: 0.2, part: 0.01 } })).toBe("moins de 1\u00a0m², soit 0,01\u00a0% du périmètre");
    expect(new Traducteur(en).traduire(valeurMesure(une!))).toBe("27,809\u00a0m², i.e. 17.31% of the perimeter");
  });

  it("refuse une réponse mal formée plutôt que d'en taire une partie", () => {
    for (const x of [{ envois: null }, { envois: [{ id: "1" }] }, { destinations: [{ id: 7 }] }, { export: "oui" }, { motif: 3 }, { contenu: { mesures: [{ rang: 0 }] } }, { anterieur: {} }, { revisions: null }, { revisions: [{ etude: "7", revision: 0 }] }]) {
      expect(lireEnvois(reponse(x)), JSON.stringify(x)).toBeNull();
    }
    expect(lireEnvois(null)).toBeNull();
  });
});
