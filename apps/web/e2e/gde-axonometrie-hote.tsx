/** Témoin synthétique pour Playwright. Aucun jeu de données de site n'est chargé. */
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  COMPOSITION_INITIALE, FORMAT_DIAGRAMME, entreesCanoniquesDiagramme,
  type ContexteDiagramme, type DefinitionDiagramme, type SourceDiagramme,
} from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import en from "../src/lib/i18n/en.json";
import { Traducteur } from "../src/lib/i18n/traduire";
import { api } from "../src/modules/geodata/client";
import type { LectureAxonometrie } from "../src/modules/geodata/etat/adaptateur-axonometrie";
import { DiagrammeEtude } from "../src/modules/geodata/panneaux/DiagrammeEtude";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));

const { zones: [zone] } = await api.zones();
if (!zone) throw new Error("Zone synthétique absente.");
const parametres = new URLSearchParams(location.search);
const ordre = parametres.get("ordre") === "BA" ? ["B", "A"] as const : ["A", "B"] as const;
const intercalaires = parametres.get("masques") === "oui"
  ? [1, 2, 3].map(n => "triangle-synthetique-masque-" + n) : [];
const ids = ["triangle-synthetique-" + ordre[0], ...intercalaires, "triangle-synthetique-" + ordre[1]];
const coucheId = ids[0]!;
const couche = await api.couche(coucheId);
const versionId = couche.version.id;
const couleur = "#1a6b70";
const composition = {
  ...COMPOSITION_INITIALE, camera: { lon: 0, lat: 0, zoom: 13, cap: 0 },
  couches: ids.map(coucheId => ({
    coucheId, versionId, filtre: null, visible: !intercalaires.includes(coucheId), opacite: 1,
    style: { mode: "simple", couleur: coucheId.endsWith("B") ? "#703b1a" : couleur } as const,
  })),
};
const sha256 = async (texte: string) => {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte)));
  return Array.from(octets, n => n.toString(16).padStart(2, "0")).join("");
};
const repere = {
  id: "repere-synthetique", origine: [0, 0, 0], axes: ["est", "nord", "haut"], unite: "m",
  transformation: { id: "transformation-synthetique", version: "v1" },
} satisfies Extract<SourceDiagramme["spatial"]["repereLocal"], { unite: "m" }>;
const vertical = { id: "vertical-synthetique", version: "v1" };
const source: SourceDiagramme = {
  coucheId, versionId, empreinte: couche.version.empreinte, analytique: true,
  spatial: { crsSource: "OGC:CRS84", unite: "deg", repereLocal: repere, vertical },
};
const definition: DefinitionDiagramme = {
  format: FORMAT_DIAGRAMME, id: "diagramme-synthetique", revision: 1, gabarit: { id: "gabarit-temoin", version: "v1" },
  demande: {
    format: "geospatial-diagram-reference/1",
    zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
    composition: { carteId: "composition-synthetique", revision: 1 }, methode: { id: "temoin", version: "v1" },
  },
  sources: ids.map(coucheId => ({ ...source, coucheId })), disponibilite: { etat: "disponible" }, decoupage: { mode: "aucun" }, resultats: [],
  presentation: {
    carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [],
  },
};
const portee = { espaceId: "espace-synthetique", cloisonId: "temoin" };
const canonique = entreesCanoniquesDiagramme(definition);
const empreinte = await sha256(canonique);
const referenceVerdict = "autorisation-synthetique";
const contexte: ContexteDiagramme = {
  portee, usage: "consultation",
  verdict: { reference: referenceVerdict, portee, usage: "consultation", diagrammeId: definition.id, revision: definition.revision },
  demande: definition.demande, gabarit: definition.gabarit, composition, resultats: [],
  couches: definition.sources.map(source => ({ coucheId: source.coucheId, versionId, source, droits: couche.version.droits,
    licence: couche.version.licence, attribution: couche.version.attribution })),
  empreinteEntrees: entree => entree === canonique ? empreinte : "",
};
function positions(coucheId: string) {
  const b = coucheId.endsWith("B");
  const rayonDuTemoin = parametres.get("rayon");
  const grandRayon = rayonDuTemoin === "1000" ? 1000 : rayonDuTemoin === "2000" ? 2000 : 4;
  const rayon = b && parametres.get("forme") === "petit" ? 3.1 : grandRayon;
  const z = b && parametres.get("forme") === "derriere" ? 1.995 : 2;
  return [-rayon, -rayon, z, rayon, -rayon, z, 0, rayon, z, 1e9, 1e9, 1e9];
}
const lecture: LectureAxonometrie = {
  definition, contexte,
  geometries: { referenceVerdict, couches: ids.map(coucheId => ({
    coucheId, versionId, empreinteSource: source.empreinte, repere, elevation: { mode: "vertical" as const, reference: vertical },
    objets: [{ id: "objet-" + coucheId.slice(-1), couleur, positions: positions(coucheId), triangles: [0, 1, 2] }],
  })) },
};

function Temoin() {
  const [autorise, autoriser] = useState(true);
  return <div className="geodata-page">
    <p translate="no" data-gd-synthetique>Témoin synthétique GDE-L06</p>
    <button data-gd-revoquer onClick={() => autoriser(false)} type="button">Retirer le verdict du témoin</button>
    <DiagrammeEtude zone={zone!} composition={composition}
      lectureAxonometrie={autorise ? lecture : { ...lecture, contexte: { ...contexte, verdict: null } }} />
  </div>;
}

createRoot(document.body.appendChild(document.createElement("main"))).render(<StrictMode><Temoin /></StrictMode>);
