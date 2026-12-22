/**
 * QA-29 : prépare, par l'API et sans réponse simulée, une étude de site fictive publiée avec une mesure, et une étude
 * économique du même projet. Données au large dans l'Atlantique ; aucune donnée réelle.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const rectangle = (o, s, e, n) => [[[o, s], [e, s], [e, n], [o, n], [o, s]]];
const PARCELLE = { type: "Polygon", coordinates: rectangle(-28, 30, -27.998, 30.002) };
export const NOMS_PRIVES = ["Parcelle SECRETE", "Couche SECRETE", "Site SECRET", "Territoire SECRET"];

/** `page.request` d'un compte connecté → appel qui vérifie le statut et rend le corps. */
export const appelant = (page, base) => async (methode, chemin, data, statut = 200) => {
  const r = await page.request.fetch(base + chemin, { method: methode, headers: { origin: base }, data });
  const texte = await r.text();
  assert.equal(r.status(), statut, `${methode} ${chemin} : ${texte.slice(0, 300)}`);
  return texte ? JSON.parse(texte) : null;
};

export async function etudeDeSitePubliee(api, code) {
  const site = await api("POST", "/sites/api/sites", { fiche: { nom: "Site SECRET" } }, 201);
  const zone = await api("POST", "/geodata/api/zones", { nature: "zone", nom: "Parcelle SECRETE", geometrie: PARCELLE }, 201);
  const couche = async (est) => {
    const depot = await api("POST", "/geodata/api/imports", {
      requestId: randomUUID(), nomFichier: "couche.geojson",
      contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { nom: "x" }, geometry: { type: "Polygon", coordinates: rectangle(-28, 30, est, 30.002) } }] }),
    }, 201);
    const pose = await api("POST", `/geodata/api/imports/${depot.id}/confirmer`, { titre: "Couche SECRETE" }, 201);
    const lue = await api("GET", `/geodata/api/couches/${pose.coucheId}`);
    const c = { id: pose.coucheId, versionId: lue.version.id, empreinte: lue.version.empreinte };
    return c;
  };
  const couches = [await couche(-27.9987), await couche(-27.9985)];
  const projet = await api("POST", "/projects", { code, name: "Projet fictif " + code }, 201);
  const references = couches.map((c) => ({ id: c.versionId, titre: "Couche SECRETE", empreinte: c.empreinte }));
  const sources = references.map((r) => ({ id: r.id, revision: r.empreinte }));
  const cadre = { nom: "Étude de site fictive", territoire: "Territoire SECRET", question: "Question fictive ?", scenario: "A", phase: "Opportunité" };
  const configuration = (recit) => ({
    schema: "studio05-brouillon/1", cadre, revision: 0, references, poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit,
  });
  const selectionContexte = { site: { id: site.id, revision: "1" }, zones: [{ role: "zone-etude", zone: { id: zone.id, revision: "1" } }] };
  const { id } = await api("POST", "/studio05/api/studies", { creationId: randomUUID(), configuration: configuration([]), sources, selectionContexte }, 201);
  const chemin = `/studio05/api/studies/${id}`;
  await api("PUT", `${chemin}/rattachement`, { projectId: projet.id });
  let revision = 1;
  /** Mesure la couche choisie, la cite dans la même carte du récit, enregistre et publie. */
  const publier = async (n) => {
    const c = couches[n];
    const { resultat, representation } = await api("POST", `${chemin}/versions/${revision}/resultats`, {
      requeteId: randomUUID(), zone: { id: zone.id, revision: 1 }, couche: { id: c.id, version: c.versionId, empreinte: c.empreinte }, vue: "Perspective",
    }, 201);
    const recit = [{ id: "carte-mesure", format: "studio05-recit/2", titre: "", legende: "", vue: "Perspective", mode: "Environnemental",
      reference: { genre: "resultat", resultat: resultat.resultat, representation: representation.representation } }];
    ({ revision } = await api("PUT", chemin, { requestId: randomUUID(), expectedRevision: revision, configuration: configuration(recit), sources, selectionContexte }));
    const p = await api("POST", `${chemin}/publications`, { requestId: randomUUID(), revision, conclusion: "Conclusion SECRETE", limites: [] }, 201);
    return { id: p.id, revision, emprise: resultat.valeurs.find((v) => v.grandeur === "numerateur").valeur };
  };
  return { id, chemin, projet, publier };
}

const hypothese = (valeur, unite) => ({ etat: "hypothese", valeur, unite, justification: "Valeur fictive", auteur: "compte" });
const poste = (id, libelle, valorisation) => ({ id, libelle, categorie: "investissement", couverture: { relation: "autonome" }, valorisation });

/** Étude économique fictive : un poste au m², un au m³, un forfait. Devise de test ISO « XTS ». */
export const documentEconomique = (projectId, question = "Étude économique fictive") => ({
  format: "studio06.etude-economique/1", question, responsable: "compte", perimetre: "Périmètre fictif", usage: null,
  rattachement: projectId ? { type: "projet", projectId } : { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2026-12-22", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [], scenarios: [{ id: "A", nom: "Scénario A", revision: 1, programme: null, hypotheses: [], postes: [
    poste("p1", "Aménagement", { mode: "unitaire", quantite: { etat: "manquante", motif: "À mesurer" }, prixUnitaire: hypothese(3, "XTS/m2") }),
    poste("p2", "Terrassement", { mode: "unitaire", quantite: hypothese(2, "m3"), prixUnitaire: hypothese(5, "XTS/m3") }),
    poste("p3", "Études", { mode: "forfait", montant: hypothese(100, "XTS") }),
  ] }],
});
export const creerEconomique = async (api, document) => (await api("POST", "/studio06/api/etudes", { creationId: randomUUID(), etude: document }, 201)).id;
