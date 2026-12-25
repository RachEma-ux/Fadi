// Hôte de recette SRC-2abc. Données synthétiques réservées à ce test.
// Entrée esbuild relative à apps/web, hors application. Données synthétiques uniquement.
import { createRoot } from "react-dom/client";
import { calculerMatriceDisponibilite, lireDroits, selectionnerReferencesSource } from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";
import { SourcePanel } from "../src/modules/geodata/panneaux/SourcePanel";
import { PyramideSvg } from "../src/modules/geodata/panneaux/GraphiqueFiche";
import { GraphiqueSource } from "../src/modules/geodata/panneaux/source/GraphiqueSource";
import { GraphiqueSvg } from "../src/modules/geodata/panneaux/TableauDeBord";
const source = (id, titre, territoire) => ({
    id, producteur: "Producteur témoin", jeu_ou_service: titre, territoire_declare: territoire,
    url_documentaire: id === "ref-a" ? "https://example.invalid/documentation" : "http://example.invalid/",
    niveau_preuve: "D", preuve: "Document témoin", acces: "Accès témoin", formats: "CSV",
    licence_indicative: "Licence témoin", limites: "Limite témoin", statut: "Statut témoin",
    verification_connecteur: "non_testee", couverture_effective: "verifiee", stockage_effectif: "inconnu",
    droits: { consultation: "autorise", stockage: "refuse", calcul: "invalide" }, politique_candidate: ["Hybride"],
    autorisation_exploitation: false, taxonomie: ["A01.01", ...(id === "ref-a" ? ["B01.01"] : [])],
});
const sources = [source("ref-b", "Deuxième produit témoin", "Territoire témoin"), source("ref-a", "Premier produit témoin", "Indéterminé")];
const registre = {
    schema: "test", date: null, statut: null, taxonomieReference: null, empreinte: "v1", chargeLe: "",
    niveauxPreuve: [{ code: "D", libelle: "Preuve témoin" }],
    domaines: [{ code: "A", nom: "Domaine témoin" }, { code: "B", nom: "Autre domaine" }],
    familles: [{ code: "A01", nom: "Famille témoin", domaine: "A" }, { code: "B01", domaine: "B", nom: "Autre famille" }],
    sousFamilles: [
        { code: "A01.01", famille: "A01", nom: "Sous-famille témoin", exemples: "Attribut témoin", limite_specifique: "Limite documentée",
            action: "Vérification requise", qualification: "a_etablir_par_attribut_territoire_periode_usage",
            pistes: [{ source_id: "ref-b", ordre: 2 }, { source_id: "ref-a", ordre: 1 }] },
        { code: "B01.01", famille: "B01", nom: "Autre usage", pistes: [{ source_id: "ref-a", ordre: 1 }] },
        { code: "B01.02", famille: "B01", nom: "Aucune piste", pistes: [] }
    ], total: sources.length, sources
};
const version = {
    fiche: "témoin", versionId: "v-test", coucheId: "c-test", titre: "Publication témoin", producteur: "Témoin", libelleVersion: "Édition témoin",
    millesime: null, licence: "", attribution: "", qualification: "", droits: lireDroits({ consultation: "autorise" }),
    raster: false, objetsDansTerritoire: true, empriseIntersecte: true,
    precision: "Écart moyen de 4 m (déclaration témoin).",
};
const matrice = calculerMatriceDisponibilite({
    territoire: { pays: "MA", code: null, rang: null, nom: "Territoire témoin" },
    domaines: registre.domaines, familles: registre.familles, sousFamilles: registre.sousFamilles,
    territoiresDeclares: [{ valeur: "Territoire témoin", portee: "pays", pays: ["MA"], justification: "Test" }],
    liens: registre.sousFamilles.flatMap(sf => sf.pistes.map(p => ({ sousFamille: sf.code, source: p.source_id, ordre: p.ordre }))),
    sources: sources.map(s => ({ id: s.id, producteur: s.producteur, jeuOuService: s.jeu_ou_service, territoireDeclare: s.territoire_declare,
        licenceIndicative: s.licence_indicative, niveauPreuve: s.niveau_preuve, couvertureEffective: s.couverture_effective,
        urlDocumentaire: s.url_documentaire, droits: lireDroits(s.droits) })),
    publications: [version, { ...version, versionId: "v-cache", titre: "Publication interdite", droits: lireDroits({ consultation: "refuse" }) }],
    liensFiches: [{ fiche: "témoin", sousFamille: "A01.01", justification: "Test" }],
});
const cellules = matrice.domaines.flatMap(d => d.familles.flatMap(f => f.cellules));
const projections = {
    regroupements: { registreRevision: "v1" },
    natures: [{ code: "N04", libelle: "Nature témoin" }, { code: "N07", libelle: "Autre nature" }],
    references: [{ id: "ref-a", natures: [{ code: "N04", rang: 1, provenance: "Origine principale" }, { code: "N07", rang: 2, provenance: "Origine supplémentaire" }] }],
};
const regroupements = { registreRevision: "v1", revision: "r1", chargeLe: "" };
const metier = { statut: null, motif: "matrice_metier_non_disponible" };
const references = sources.map(s => ({
    id: s.id, producteur: s.producteur, territoireDeclare: s.territoire_declare, sousFamilles: s.taxonomie,
    domainesMetier: [], natures: projections.references.find(r => r.id === s.id)?.natures ?? [{ code: null, rang: 1, provenance: "Non renseignée" }],
    produitId: null, jeuOuService: s.jeu_ou_service, niveauPreuve: s.niveau_preuve, liensMetier: [],
}));
window.fixtures = {
    "registre-sources": { registre },
    "source/retenues": { revision: 0, retenues: [] },
    "catalogue?version=v-test": { couches: [{
                id: version.coucheId, titre: version.titre, familles: ["A01"], emprise: null,
                version: { id: version.versionId, libelle: version.libelleVersion, droits: version.droits, attribution: version.attribution, licence: version.licence,
                    source: { titre: version.titre, id: "s-test", producteur: version.producteur, couverture: "Territoire témoin" } }
            }] },
    "registre/projections": { ...projections, regroupements, references, metier: { ...metier, domaines: [] }, referentiels: [] },
    "registre/natures": { regroupements, natures: projections.natures.map((n, i) => ({ ...n, references: 1, principales: i === 0 ? 1 : 0, rang: i + 1, qualification: null })) },
    "registre/referentiels": { regroupements, referentiels: [] },
    "registre/metier": { regroupements, ...metier, domaines: [] },
    "disponibilite?pays=MA": { matrice, correspondances: { empreinte: "v1", date: null, nonRattachees: [], chargeLe: "" }, emprises: {} }
};
for (const famille of ["", "A01.01", "B01.01", "B01.02"]) {
    window.fixtures["registre/selection" + (famille ? "?familles=" + famille : "")] = {
        regroupements, metier, pairesRecouvrement: 0, territoireFiltre: null,
        ...selectionnerReferencesSource(references, { familles: famille ? [famille] : [], natures: [], fournisseurs: [], territoire: null })
    };
}
// Graphiques du tableau de bord et de la fiche, plusieurs séries, valeurs absentes (X-193).
const LIGNES = [{ libelle: "Zone A", valeurs: [12, null, 8] }, { libelle: "Zone B", valeurs: [null, 9, 14] }, { libelle: "Zone C", valeurs: [10, 11, null] }, { libelle: "Zone D", valeurs: [7, 13, 6] }];
window.monterGraphiques = () => {
    if (document.documentElement.lang === "en")
        demarrerTraductionDom(new Traducteur(en));
    createRoot(document.getElementById("app")).render(<main className="geodata-page" style={{ overflow: "auto" }}>
    {["barres", "barres-horizontales", "courbe"].map((type) => <GraphiqueSource key={type}>{(largeur) => <GraphiqueSvg type={type} titre="Témoin" largeurSvg={largeur} colonnes={["Série 1", "Série 2", "Série 3"]} decimales={0} lignes={LIGNES} />}</GraphiqueSource>)}
    <GraphiqueSource>{(largeur) => <PyramideSvg titre="Témoin" largeurSvg={largeur} max={10} tranches={[{ libelle: "0-4 ans", masculin: 10, feminin: null }, { libelle: "5-9 ans", masculin: null, feminin: 8 }]} />}</GraphiqueSource>
   </main>);
};
const journal = window.journal = [];
window.monter = (options = {}) => {
    if (document.documentElement.lang === "en")
        demarrerTraductionDom(new Traducteur(en));
    createRoot(document.getElementById("app")).render(<main className="geodata-page" data-gd-onglet-actif="source">
    <div className="gd-corps">
      <div className="gd-carte" aria-hidden="true"></div>
      <SourcePanel {...options} couches={[]} erreurCatalogue={null} territoire={matrice.territoire.nom} zone={{ pays: "MA", code: null, rang: null }} onEmprises={val => journal.push(["emprises", val])} onRechargerCatalogue={() => journal.push(["catalogue"])} onCentrer={() => journal.push(["centrer"])}/>
    </div>
   </main>);
};
