/**
 * P.118 bis (revue B) : la liste administrateur des liens de présentation de provenance non évaluée (titres, adresses
 * des comptes) n'est jamais conservée hors ligne par le navigateur ; elle est toujours relue du serveur.
 */
import { describe, expect, it } from "vitest";
import { NON_PERSISTED_QUERIES } from "../../lib/query-persister";
import { CLE_PRESENTATIONS_ADMIN } from "./AdministrationPresentations";

describe("Administration — liens de provenance non évaluée", () => {
  it("la clé de la liste fait partie des requêtes jamais conservées", () => {
    expect(NON_PERSISTED_QUERIES).toContain(CLE_PRESENTATIONS_ADMIN[0]);
  });
});
