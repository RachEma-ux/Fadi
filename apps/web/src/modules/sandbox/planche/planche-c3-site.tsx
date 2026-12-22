import { useMemo, useRef, useState } from "react";
import { fusionnerLeve, systemeVerticalPlanche, terrainSiteDe, type LeveSite, type Modele } from "@parcours/sandbox-planche-model";
import { LOCALE } from "../../../lib/i18n";
import { t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_TERRAIN, type IdCommandeTerrain } from "./commandes-objets";
import { examinerLimite, projectionMetrique, lireNombreSaisi, placementSite, tracerLimite, type DessinSitue, type Emplacement, type PlacementReference } from "@parcours/sandbox-planche-model";
import { emplacementDepuisSite, type useSitesProjet } from "../../../lib/sites/menu-sites";
import { lirePlancheServeur, lireVersionsServeur, type PlancheServeur } from "./planches-client";
import "./planche-c3-site.css";

const commandes = ["fusionner-leve", "parcelle-fadi", "limite-coordonnees", "inserer-position"] as const;
export type CommandeC3 = typeof commandes[number];
export const estCommandeC3 = (id: string): id is CommandeC3 => commandes.some(c => c === id);

export interface InsertionC3 {
  source: PlancheServeur;
  objet: string;
  placement: PlacementReference;
}
interface Props {
  site: ReturnType<typeof useSitesProjet>["site"];
  cible: DessinSitue | null;
  emplacement: (e: Emplacement) => void;
  choix: null | "lecture" | "erreur" | readonly { fiche: PlancheServeur; refusee: boolean }[];
  ouvrir: () => void;
  inserer: (s: InsertionC3) => Promise<boolean>;
  erreur: string | null;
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
    {p.commande === "parcelle-fadi" && <Parcelle {...p} />}
    {p.commande === "limite-coordonnees" && <Limite key={p.site?.id + "/" + p.site?.revision} {...p} />}
    {p.commande === "inserer-position" && <Insertion {...p} />}
    {p.commande === "fusionner-leve" && <Fusion {...p} />}
  </div>;
}

const erreurs = {
  triangulation:t("planche.c3.triangulation"),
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

function Parcelle({site, lecture, emplacement}: Props) {
  const parcelle = site?.parcelle;
  const e = site && parcelle ? emplacementDepuisSite(site,site.position) : null;
  return <section>
    <h4>{t("planche.terrain.commande.parcelle-fadi")}</h4>
    {!parcelle && <p>Ouvrez un site avec une parcelle depuis le menu Sites.</p>}
    <div>Référence cadastrale<span>{parcelle?.parcelNumber || "Non évaluée"}</span></div>
    <div>Contour reçu<span>{parcelle ? parcelle.vertices.length+" · "+parcelle.crs : "Non évalué"}</span></div>
    <div>Contenance (m²)<span>{nombre(parcelle?.officialArea ?? null)}</span></div>
    <p><strong>Emplacement prérempli</strong></p>
    {site?.position?.hypothese ? <p>Position indicative · hypothèse</p> :
      <p>Du repère cadastral au repère géographique avec la transformation fournie par Fadi.</p>}
    {site?.position && <p translate="no">{site.position.source}</p>}
    <div>Latitude / longitude<span>{e ? nombre(e.latitude)+" / "+nombre(e.longitude) : "Non évalué"}</span></div>
    <div>Nord du dessin<span>{e?.nordEvalue ? nombre(e.nord)+"°" : "Non évalué"}</span></div>
    <button type="button" className="est-principal" disabled={!e?.nordEvalue || lecture}
      onClick={() => {
        if (!e?.nordEvalue) return;
        const {nordEvalue: _evalue, ...lieu} = e;
        emplacement(lieu);
      }}>Appliquer l’emplacement</button>
  </section>;
}

function Limite({site, modele, lecture, appliquer}: Props) {
  const parcelle = site?.parcelle;
  const base = modele.annotations?.reglages?.pointDeBase;
  const [lignes, modifier] = useState(() => parcelle?.vertices.map(([x,y]) => [String(x), String(y)]) ?? [["",""]]);
  // Une annulation peut restaurer une autre base sans démonter le panneau.
  const [repereSaisi, fixerRepere] = useState<string | null>(null);
  const courant = base?.systeme.trim() ?? "";
  const crs = parcelle?.crs ?? repereSaisi ?? courant;
  const changement = !parcelle && repereSaisi !== null && repereSaisi !== courant;
  const saisie = {
    crs, units:parcelle?.units ?? "m", parcelNumber:parcelle?.parcelNumber ?? "",
    officialArea:parcelle?.officialArea ?? null,
    vertices:lignes.map(([x,y])=>[lireNombreSaisi(x!) ?? NaN,lireNombreSaisi(y!) ?? NaN] as const),
  };
  const bilan = examinerLimite(saisie);
  const verifiable = saisie.units === "m" && projectionMetrique(crs);
  const compatible = verifiable && !!base && base.systeme.trim() === crs.trim();
  const titre = t("planche.terrain.commande.limite-coordonnees");
  const [refus, setRefus] = useState(false);
  function tracer() {
    if (!compatible || !base || !bilan || lecture) return;
    const r = tracerLimite(modele, saisie, base, titre);
    setRefus(!r || !appliquer(modele, r.modele, titre));
  }
  return <section>
    <h4>{titre}</h4>
    <div>Repère cadastral<span>{crs || "Non évalué"}</span></div>
    <p>Une paire de coordonnées par sommet, dans l’ordre du contour.</p>
    <table><thead><tr><th>Sommet</th><th>Est</th><th>Nord</th></tr></thead>
      <tbody>{lignes.map((ligne,i)=><tr key={i}><td>{i+1}</td>{ligne.map((val,j)=>
        <td key={j}><input aria-label={(j ? "N" : "E")+" "+(i+1)} value={val} inputMode="decimal" disabled={lecture}
          onChange={e=>{
            const valeur = e.target.value;
            setRefus(false);
            if (!parcelle && repereSaisi === null) fixerRepere(courant);
            modifier(lignes.map((l,k)=>i===k ? l.map((v,n)=>n===j ? valeur : v) : l));
          }}/></td>)}</tr>)}</tbody></table>
    <button type="button" disabled={lecture} onClick={()=>modifier([...lignes,["",""]])}>Ajouter un sommet</button>
    <button type="button" disabled={lecture || lignes.length===1} onClick={()=>modifier(lignes.slice(0,-1))}>Retirer le dernier sommet</button>
    <div>Contenance reçue (m²)<span>{nombre(saisie.officialArea)}</span></div>
    <div>Aire tracée / écart (m²)<span data-c3-ecart={bilan?.ecart}>{bilan ? nombre(bilan.aire)+" / "+nombre(bilan.ecart) : "Non évalué"}</span></div>
    {!verifiable && <p role="alert">{t("planche.c3.repere-non-verifiable")}</p>}
    {changement && <>
      {verifiable && <p role="alert">{t("planche.c3.base-changee", {repere:crs})}</p>}
      {projectionMetrique(courant) && <button type="button" disabled={lecture} onClick={()=>{
        modifier([["",""]]);
        fixerRepere(null);
        setRefus(false);
      }}>
        <IconeSandbox nom="effacerSaisie" />
        {t("planche.c3.ressaisir", {repere:courant})}
      </button>}
    </>}
    {verifiable && !compatible && !changement && <p>Déclarez un point de base dans le même système projeté en mètres.</p>}
    {verifiable && (!bilan || refus) && <p>Saisissez un contour simple en mètres.</p>}
    <button type="button" className="est-principal" disabled={!compatible || !bilan || lecture} onClick={tracer}>Tracer la limite</button>
  </section>;
}

function Insertion({choix, ouvrir, inserer, erreur, lecture, cible}: Props) {
  const [source,setSource] = useState<{fiche:PlancheServeur; dessin:DessinSitue; modele:Modele} | null>(null);
  const [objet,setObjet] = useState("");
  const [occupe,setOccupe] = useState(false);
  const [etat,setEtat] = useState<"refus"|"ok"|null>(null);
  const placement = source && cible ? placementSite(source.dessin,cible) : null;
  async function charger(id:string) {
    setOccupe(true);
    setSource(null);
    setObjet("");
    setEtat(null);
    try {
      const [p,v] = await Promise.all([lirePlancheServeur(id),lireVersionsServeur(id)]);
      const r = p?.modele.annotations?.reglages;
      if (!p || !r?.emplacement) return setEtat("refus");
      setSource({fiche:p,modele:p.modele,dessin:{ origine:r.emplacement,zero:v?.infos?.altitudeRef ?? null,systemeVertical:systemeVerticalPlanche(v?.infos?.altitudeQualite,r.pointDeBase) }});
    } finally { setOccupe(false); }
  }
  async function valider() {
    if (!source || !placement || lecture || occupe) return;
    setOccupe(true);
    try { setEtat(await inserer({source:source.fiche,objet,placement}) ? "ok":"refus"); }
    finally { setOccupe(false); }
  }
  const e = source?.dessin.origine;
  return <section>
    <h4>{t("planche.terrain.commande.inserer-position")}</h4>
    <button data-c3-choix type="button" disabled={lecture || occupe || choix==="lecture"} onClick={ouvrir}>Choisir un objet ou une Planche</button>
    {choix && typeof choix !== "string" && choix.map(({fiche,refusee})=>
      <button data-c3-source translate="no" key={fiche.id} type="button" disabled={lecture || occupe || refusee} onClick={()=>void charger(fiche.id)}>{fiche.nom}</button>)}
    {(choix==="erreur" || choix?.length===0) && <p>Aucune autre Planche disponible.</p>}
    {source && <label>Objet à insérer
      <select value={objet} disabled={occupe || lecture} onChange={e=>{setObjet(e.target.value);setEtat(null);}}>
        <option value="">Planche entière</option>
        {Object.values(source.modele.racine.occurrences).map(o=><option translate="no" key={o.id} value={o.id}>{source.modele.definitions[o.definition]?.nom} · {o.id}</option>)}
      </select></label>}
    <div>Origine géographique<span>{e ? nombre(e.latitude)+" / "+nombre(e.longitude) : "Non évaluée"}</span></div>
    <div>Nord du dessin<span>{e ? nombre(e.nord)+"°" : "Non évalué"}</span></div>
    <div>Position locale X, Y, Z<span>{placement ? [placement.x,placement.y,placement.z].map(nombre).join(" / ") : "Non évaluée"}</span></div>
    <p>Vérifiez la conversion vers le repère local. Sans origine ou référence compatible, l’insertion reste bloquée.</p>
    <p>Le maillage de référence reprend les faces. Les traits et annotations sont exclus.</p>
    {etat==="refus" && <p role="alert">{erreur || "Source modifiée ou indisponible. Sélectionnez-la à nouveau."}</p>}
    {etat==="ok" && <p role="status">Référence insérée.</p>}
    <button type="button" className="est-principal" disabled={!placement || occupe || lecture || etat==="ok"} onClick={()=>void valider()}>Insérer dans la Planche</button>
  </section>;
}
