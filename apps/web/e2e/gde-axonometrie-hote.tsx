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
const avecRecit = location.pathname === "/gde-timeline";
// Repères : trois calques de 1 km à la même échelle que la zone, avec le centre de projection transmis par le serveur.
const avecReperes = location.pathname === "/gde-reperes";
const avecEclate = avecRecit || avecReperes || location.pathname === "/gde-eclate";
const parametres = new URLSearchParams(location.search);
const ordre = parametres.get("ordre") === "BA" ? ["B", "A"] as const : ["A", "B"] as const;
const intercalaires = parametres.get("masques") === "oui"
  ? [1, 2, 3].map(n => "triangle-synthetique-masque-" + n) : [];
const ids = avecEclate ? ["triangle-synthetique", "milieu-synthetique", "haut-synthetique"]
  : ["triangle-synthetique-" + ordre[0], ...intercalaires, "triangle-synthetique-" + ordre[1]];
const couches = await Promise.all(ids.map(id => api.couche(id)));
const couleur = "#1a6b70";
const composition = {
  ...COMPOSITION_INITIALE, camera: { lon: 0, lat: 0, zoom: 13, cap: 0 },
  couches: couches.map(couche => ({
    coucheId: couche.id, versionId: couche.version.id, filtre: null, visible: !intercalaires.includes(couche.id), opacite: 1,
    style: avecEclate ? couche.styleDefaut : { mode: "simple", couleur: couche.id.endsWith("B") ? "#703b1a" : couleur } as const,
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
const sources: SourceDiagramme[] = couches.map(couche => ({
  coucheId: couche.id, versionId: couche.version.id, empreinte: couche.version.empreinte, analytique: true,
  spatial: { crsSource: "OGC:CRS84", unite: "deg", repereLocal: repere, vertical },
}));
const definition: DefinitionDiagramme = {
  format: FORMAT_DIAGRAMME, id: "diagramme-synthetique", revision: 1, gabarit: { id: "gabarit-temoin", version: "v1" },
  demande: {
    format: "geospatial-diagram-reference/1",
    zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
    composition: { carteId: "composition-synthetique", revision: 1 }, methode: { id: "temoin", version: "v1" },
  },
  sources, disponibilite: { etat: "disponible" }, decoupage: { mode: "aucun" }, resultats: [],
  presentation: {
    carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [],
    ...(avecRecit && parametres.has("long") ? {timeline:Array.from({length:22}, (_,i) => ({
      id:"c"+i, instantMs:i*1000, couches:[ids[i%ids.length]!],
    }))} : avecRecit && !parametres.has("absent") ? {timeline:[
      {id:"relief", instantMs:0, couches:[ids[0]!]},
      {id:"parcelles", instantMs:1000, couches:ids.slice(0,2), espacementM:1,
        camera:{azimutDeg:15,elevationDeg:40,zoom:1.1}},
      {id:"volumes", instantMs:61000, couches:ids, espacementM:2,
        camera:{azimutDeg:65,elevationDeg:30,zoom:1.2}},
    ]} : {}),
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
  couches: couches.map((couche, i) => ({ coucheId: couche.id, versionId: couche.version.id, source: sources[i]!,
    droits: couche.version.droits, licence: couche.version.licence, attribution: couche.version.attribution })),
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
/** Vue à points de fuite : trois prismes de hauteurs déclarées et une voie, tous synthétiques. */
const avecVolumes = parametres.get("forme") === "volumes";
const VOLUMES = [[-60, 10, -20, 40, 12], [10, 15, 45, 45, 30], [-10, -45, 30, -25, 6]] as const;
function prisme([x0, y0, x1, y1, h]: (typeof VOLUMES)[number]) {
  const positions = [0, h].flatMap(z => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [x!, y!, z]));
  const cotes = [0, 1, 2, 3].flatMap(i => { const j = (i + 1) % 4; return [i, j, j + 4, i, j + 4, i + 4]; });
  return { positions, triangles: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, ...cotes] };
}
const objetsDe = (coucheId: string) => !avecVolumes ? [{
  id: avecEclate ? coucheId : "objet-" + coucheId.slice(-1), couleur, positions: positions(coucheId), triangles: [0, 1, 2],
}] : coucheId.endsWith("A") ? VOLUMES.map((v, i) => ({ id: "volume-" + (i + 1), couleur, ...prisme(v) }))
  : [{ id: "voie", couleur, positions: [-80, -10, 0, 0, -10, 0, 80, -10, 0], triangles: [], segments: [0, 1, 1, 2] }];
const lecture: LectureAxonometrie = {
  definition, contexte,
  geometries: { referenceVerdict, ...(avecReperes && !parametres.has("sanscentre") ? { centre: [0, 0] as const } : {}), couches: sources.map(source => ({
    coucheId: source.coucheId, versionId: source.versionId, empreinteSource: source.empreinte, repere,
    elevation: { mode: "vertical", reference: vertical },
    objets: objetsDe(source.coucheId),
  })) },
};

function Temoin() {
  const [autorise, autoriser] = useState(true);
  return <div className="geodata-page">
    <p translate="no" data-gd-synthetique>{avecRecit ? "Témoin synthétique T06" : avecReperes ? "Témoin synthétique des repères" : avecEclate ? "Témoin synthétique GDE-L07" : "Témoin synthétique GDE-L06"}</p>
    <button data-gd-revoquer onClick={() => autoriser(false)} type="button">Retirer le verdict du témoin</button>
    <DiagrammeEtude zone={zone!} composition={composition}
      lectureAxonometrie={autorise ? lecture : { ...lecture, contexte: { ...contexte, verdict: null } }} />
  </div>;
}

createRoot(document.body.appendChild(document.createElement("main"))).render(<StrictMode><Temoin /></StrictMode>);
