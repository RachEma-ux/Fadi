import { useMemo, useRef, useState } from "react";
import { fusionnerLeve, terrainSiteDe, type LeveSite, type Modele } from "@parcours/sandbox-planche-model";
import { LOCALE } from "../../../lib/i18n";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_TERRAIN, type IdCommandeTerrain } from "./commandes-objets";
import "./planche-c3-site.css";

const commandes = ["fusionner-leve"] as const;
export type CommandeC3 = typeof commandes[number];
export const estCommandeC3 = (id: string): id is CommandeC3 => commandes.some(c => c === id);

interface Props {
  commande: CommandeC3;
  modele: Modele;
  lecture: boolean;
  choisir: (id: IdCommandeTerrain) => void;
  appliquer: (avant: Modele, apres: Modele, titre: string) => boolean;
}

const nombre = (v: number | null) => v === null ? "Non évalué" : v.toLocaleString(LOCALE, { maximumFractionDigits: 6 });

export function PanneauC3(p: Props) {
  return <div className="planche-c3" data-planche-c3={p.commande}>
    <nav>{commandes.map(id => {
      const c = COMMANDES_TERRAIN.find(c => c.id === id)!;
      return <button type="button" key={id} aria-pressed={p.commande === id} onClick={() => p.choisir(id)}>
        <Pictogramme picto={c.picto} />{t(c.libelle)}<kbd>{c.raccourci.split(", ").at(-1)}</kbd>
      </button>;
    })}</nav>
    {p.commande === "fusionner-leve" && <Fusion {...p} />}
  </div>;
}

const erreurs = {
  terrain: "GeoData · à charger", source: "Source et repère local requis.",
  point: "Point manquant, non numérique ou en double.", contour: "Contour invalide ou croisé.",
  "hors-contour": "Point intérieur sur le bord ou hors contour.",
  "vertical-absent": "Référence verticale absente ou incompatible.",
  "vertical-different": "Référence verticale absente ou incompatible.",
  "deja-fusionne": "Rechargez le terrain public avant une nouvelle fusion.",
  zero: "Zéro du terrain non évalué.",
};

function Fusion({ modele, appliquer, choisir, lecture }: Props) {
  const fichier = useRef<HTMLInputElement>(null);
  const [leve, setLeve] = useState<LeveSite | null>(null);
  const [invalide, setInvalide] = useState(false);
  const [chargement, setChargement] = useState(false);
  const info = terrainSiteDe(modele)?.info;
  const titre = t("planche.terrain.commande.fusionner-leve");
  const apercu = useMemo(() => leve && !lecture && !info?.leve ? fusionnerLeve(modele, leve, titre) : null,
    [leve, modele, titre, lecture, info?.leve]);
  const [bilan, setBilan] = useState<typeof apercu>(null);
  const resultat = bilan?.ok && bilan.modele === modele ? bilan : apercu;
  const points = leve && resultat?.ok ? [...leve.contour, ...leve.interieurs] : [];
  async function lire(f: File) {
    setInvalide(false);
    setLeve(null);
    setBilan(null);
    setChargement(true);
    try {
      const v = JSON.parse(await f.text());
      if (!v || !Array.isArray(v.contour) || !Array.isArray(v.interieurs) || typeof v.source !== "string"
        || typeof v.systemeVertical !== "string" || v.repere !== "local") setInvalide(true);
      else setLeve(v);
    } catch { setInvalide(true); }
    finally { setChargement(false); }
  }
  return <section>
    <h4>{titre}</h4>
    <div>Terrain public<span>{info?.sources.map(s => s.titre ?? s.versionId).join(", ") || "GeoData · à charger"}</span></div>
    <div>Référence verticale<span>{info?.referenceVerticale || "Non évaluée"}</span></div>
    {(!info || info.leve) && <button type="button" disabled={lecture} onClick={() => choisir("terrain-site")}>Charger le terrain public</button>}
    {info?.leve && !resultat && <p>{erreurs["deja-fusionne"]}</p>}
    <input type="file" hidden ref={fichier} accept=".json,application/json" onChange={e => {
      const f = e.currentTarget.files?.[0];
      e.currentTarget.value = "";
      if (f) void lire(f);
    }} />
    <button type="button" disabled={!info || !!info.leve || lecture || chargement} onClick={() => fichier.current?.click()}>Choisir les points cotés et le contour</button>
    <details><summary>Format du levé</summary>
      <p>Fichier JSON en repère local, coordonnées en mètres et altitudes absolues. Contour ordonné sans répéter le premier sommet.</p>
      <code translate="no">{'{"repere":"local","source":"…","systemeVertical":"…","contour":[{"x":…,"y":…,"altitude":…},…],"interieurs":[]}'}</code>
    </details>
    {(info?.leve || leve) && <div>Source du levé<span translate="no">{(info?.leve ?? leve)?.source}</span></div>}
    <p><strong>Raccord au contour</strong><br/>Le levé prime à l’intérieur. Le terrain public reste à l’extérieur. Les lacunes restent ouvertes.</p>
    <p>Un décalage vertical peut subsister au bord.</p>
    {invalide && <p role="alert">Fichier de levé invalide.</p>}
    {apercu && !apercu.ok && <p role="alert">{erreurs[apercu.erreur]}</p>}
    <table><thead><tr><th>Point</th><th>Levé</th><th>Public</th><th>Écart (m)</th></tr></thead>
      <tbody>{resultat?.ok ? resultat.ecarts.map((e,i) =>
        <tr key={i}><td>{i+1}</td><td>{nombre(points[i]!.altitude)}</td><td>{nombre(e.altitudePublique)}</td><td>{nombre(e.ecart)}</td></tr>
      ) : <tr><td colSpan={4}>Non évalué · en attente des deux sources</td></tr>}</tbody></table>
    <button type="button" className="est-principal" disabled={lecture || !apercu?.ok}
      onClick={() => { if (apercu?.ok && appliquer(modele, apercu.modele, titre)) setBilan(apercu); }}>Fusionner dans la Planche</button>
  </section>;
}
