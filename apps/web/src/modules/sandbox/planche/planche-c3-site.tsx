import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { axesDuContexte, batiDuContexte, contexteSiteDe, coteContexteValide, empriseAutour, fusionnerLeve, poserContexteSite, systemeVerticalPlanche, terrainSiteDe, type ContexteLu, type LeveSite, type Modele } from "@parcours/sandbox-planche-model";
import { lireCouchesContexte, lireObjetsEmprise, resumeBati, zonesNonLues, type CoucheContexte, type ZoneNonLue } from "./contexte-geodata";
import { ErreurTerrainGeoData } from "./terrain-geodata";
import { ContexteJeu } from "./planche-c3-jeu";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_TERRAIN, type IdCommandeTerrain } from "./commandes-objets";
import { SOMMETS_MAX, LIMITE_LOIN, csvSommets, limiteLoinDuSite, lireSommetsColles, type Collage, examinerLimite, projectionMetrique, lireNombreSaisi, placementSite, tracerLimite, type DessinSitue, type Emplacement, type PlacementReference } from "@parcours/sandbox-planche-model";
import { emplacementDepuisSite, type useSitesProjet } from "../../../lib/sites/menu-sites";
import { lirePlancheServeur, lireVersionsServeur, type PlancheServeur } from "./planches-client";
import { SectionPliable } from "./section-pliable";
import "./planche-c3-site.css";

const commandes = ["fusionner-leve", "parcelle-fadi", "limite-coordonnees", "inserer-position", "contexte-emplacement"] as const;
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
  /**
   * Export d'une position : `false` = pas de droit d'export, `null` = le serveur ne l'a pas dit ; aucun fichier dans les deux
   * cas. Absent pour un invité de session.
   */
  exporter?: (csv: string, nom: string) => Promise<boolean | null>;
}

const nombre = (v: number | null) => v === null ? "Non évalué" : v.toLocaleString(NOMBRES, { maximumFractionDigits: 6 });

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
    {p.commande === "contexte-emplacement" && <Contexte key={p.cible ? `${p.cible.origine.latitude}/${p.cible.origine.longitude}/${p.cible.origine.nord}` : "-"} {...p} />}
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

function Limite({site, modele, lecture, appliquer, exporter}: Props) {
  const parcelle = site?.parcelle;
  const base = modele.annotations?.reglages?.pointDeBase;
  const [lignes, modifier] = useState(() => parcelle?.vertices.map(([x,y]) => [String(x), String(y)]) ?? [["",""]]);
  // Matricules du tableau collé, dans l'ordre des sommets ; un sommet ajouté à la main n'en a pas.
  const [matricules, nommer] = useState<readonly (string | null)[]>([]);
  const [colle, saisirColle] = useState("");
  const [collage, setCollage] = useState<Collage | null>(null);
  const [avantCollage, garder] = useState<{lignes:string[][];matricules:readonly (string|null)[];repere:string|null}|null>(null);
  const [etatExport, poserExport] = useState<"attente"|"refus"|"inconnu"|null>(null);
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
  function coller() {
    const r = lireSommetsColles(colle);
    setCollage(r);
    if (!r.ok || lecture) return;
    setRefus(false);
    garder({lignes,matricules,repere:repereSaisi});
    if (!parcelle && repereSaisi === null) fixerRepere(courant);
    modifier(r.sommets.map(v=>[v.e,v.n]));
    nommer(r.sommets.map(v=>v.matricule));
    saisirColle("");
  }
  function annulerCollage() {
    if (!avantCollage) return;
    modifier(avantCollage.lignes);
    nommer(avantCollage.matricules);
    fixerRepere(avantCollage.repere);
    garder(null);
    setCollage(null);
  }
  // Repère du site déclaré : la parcelle reçue, sinon le point de base dans le même système.
  const [reference] = parcelle?.vertices ?? [];
  const site0 = reference ? [reference[0]!,reference[1]!] as const : compatible && base ? [base.e,base.n] as const : null;
  const loin = bilan ? limiteLoinDuSite(saisie.vertices,site0) : null;
  // La réponse du serveur vaut pour le tableau montré : un sommet ou un repère changé l'efface.
  useEffect(()=>poserExport(null),[lignes,crs]);
  async function exporterSommets() {
    if (!exporter) return;
    poserExport("attente");
    const fait = await exporter(csvSommets(lignes.map(([x,y],i)=>({matricule:matricules[i] ?? null,e:x!,n:y!})),crs,t("planche.c3.sommets.systeme-inconnu")),t("planche.c3.sommets.fichier")).catch(()=>null);
    poserExport(fait?null:fait===false?"refus":"inconnu");
  }
  const complet = lignes.length>2 && saisie.vertices.every(v=>v.every(Number.isFinite));
  return <section>
    <h4>{titre}</h4>
    <div>Repère cadastral<span>{crs || "Non évalué"}</span></div>
    <p>Une paire de coordonnées par sommet, dans l’ordre du contour.</p>
    <p data-c3-systeme>{t("planche.c3.sommets.systeme",{systeme:crs.trim() || t("planche.c3.sommets.systeme-inconnu")})}</p>
    <table><thead><tr><th>Sommet</th><th>Est</th><th>Nord</th></tr></thead>
      <tbody>{lignes.map((ligne,i)=><tr key={i}><td translate="no">{matricules[i] ?? i+1}</td>{ligne.map((val,j)=>
        <td key={j}><input aria-label={(j ? "N" : "E")+" "+(i+1)} value={val} inputMode="decimal" disabled={lecture}
          onChange={e=>{
            const valeur = e.target.value;
            setRefus(false);
            if (!parcelle && repereSaisi === null) fixerRepere(courant);
            modifier(lignes.map((l,k)=>i===k ? l.map((v,n)=>n===j ? valeur : v) : l));
          }}/></td>)}</tr>)}</tbody></table>
    <button type="button" disabled={lecture} onClick={()=>modifier([...lignes,["",""]])}>Ajouter un sommet</button>
    <button type="button" disabled={lecture || lignes.length===1} onClick={()=>{ modifier(lignes.slice(0,-1)); nommer(matricules.slice(0,lignes.length-1)); }}>Retirer le dernier sommet</button>
    <SectionPliable nom="limite-coller" titre={t("planche.c3.sommets.titre")} resume={<span>{t("planche.c3.sommets.resume")}</span>}>
      <p>{t("planche.c3.sommets.aide")}</p>
      <label>{t("planche.c3.sommets.champ")}
        <textarea data-c3-coller rows={5} value={colle} disabled={lecture} spellCheck={false} placeholder={"S1 ; 1000,40 ; 2000,20"}
          onChange={e=>{ saisirColle(e.target.value); setCollage(null); }}/></label>
      <button type="button" data-c3-coller-valider disabled={lecture || !colle.trim()} onClick={coller}><IconeSandbox nom="sommetsRemplacer"/>{t("planche.c3.sommets.remplacer")}</button>
      {collage && !collage.ok && <p role="alert">{t(`planche.c3.sommets.refus.${collage.motif}`,{ligne:String(collage.ligne ?? ""),max:String(SOMMETS_MAX)})}</p>}
      {collage?.ok && <p role="status">{t("planche.c3.sommets.fait",{nombre:String(collage.sommets.length)})}</p>}
      {avantCollage && <button type="button" data-c3-coller-annuler disabled={lecture} onClick={annulerCollage}><IconeSandbox nom="annuler"/>{t("planche.c3.sommets.annuler")}</button>}
    </SectionPliable>
    <div>Contenance reçue (m²)<span>{nombre(saisie.officialArea)}</span></div>
    <div>Aire tracée / écart (m²)<span data-c3-ecart={bilan?.ecart}>{bilan ? <>{nombre(bilan.aire)} / {nombre(bilan.ecart)}</> : "Non évalué"}</span></div>
    {loin && <p data-c3-loin>{t(loin.inversees?"planche.c3.sommets.inversees":"planche.c3.sommets.loin",{distance:nombre(Math.round(loin.distance/100)/10),seuil:nombre(LIMITE_LOIN/1000)})}</p>}
    {!verifiable && <p role="alert">{t("planche.c3.repere-non-verifiable")}</p>}
    {changement && <>
      {verifiable && <p role="alert">{t("planche.c3.base-changee", {repere:crs})}</p>}
      {projectionMetrique(courant) && <button type="button" disabled={lecture} onClick={()=>{
        modifier([["",""]]);
        nommer([]);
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
    {exporter && <button type="button" data-c3-sommets-csv disabled={!complet || etatExport==="attente"} onClick={()=>void exporterSommets()}><IconeSandbox nom="sommetsExporter"/>{t("planche.c3.sommets.exporter")}</button>}
    {(etatExport==="refus" || etatExport==="inconnu") && <p role="alert">{t(`planche.c3.sommets.${etatExport}-export`)}</p>}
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
      // ±0,00 non lu : refusé, jamais pris pour « aucun ».
      if (!p || !v || !r?.emplacement) return setEtat("refus");
      setSource({fiche:p,modele:p.modele,dessin:{ origine:r.emplacement,zero:v.infos?.altitudeRef ?? null,systemeVertical:systemeVerticalPlanche(v.infos?.altitudeQualite,r.pointDeBase) }});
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

/** Couche OpenStreetMap dont des zones de l'emprise n'ont pas été lues dans GeoData. */
interface CoucheNonLue { readonly couche: "voirie" | "bati"; readonly zones: readonly ZoneNonLue[] }

/** Titre accordé au nombre de zones ; sans liste, le nombre n'est pas dit. */
function titreNonLu({ couche, zones: { length: n } }: CoucheNonLue): string {
  if (couche === "voirie") return n > 1 ? `Voirie non évaluée : ${n} zones à lire dans GeoData.` : n === 1 ? "Voirie non évaluée : 1 zone à lire dans GeoData." : "Voirie non évaluée : zones à lire dans GeoData.";
  return n > 1 ? `Bâti non évalué : ${n} zones à lire dans GeoData.` : n === 1 ? "Bâti non évalué : 1 zone à lire dans GeoData." : "Bâti non évalué : zones à lire dans GeoData.";
}

/**
 * F09.9 · Charger le contexte depuis l'emplacement. Rectangle autour de l'Emplacement (nord déclaré), couche linéaire
 * choisie parmi celles que GeoData autorise à la consultation et à l'export, provenance affichée avant et après la
 * lecture ; pose en un seul pas d'annulation. Bâti : lu depuis une couche surfacique qualifiée si l'emprise en a une
 * (hauteur depuis `height` seulement, sinon non évaluée) ; sans couche bâtie, non évalué (non lu par cette commande).
 */
function Contexte(p: Props) {
  const jeuPose = contexteSiteDe(p.modele)?.info.origine;
  const [mode, setMode] = useState<"cote" | "jeu">(jeuPose ? "jeu" : "cote");
  const titre = t("planche.terrain.commande.contexte-emplacement");
  const e = p.cible?.origine ?? null;
  return <section data-c3-mode={mode}>
    <h4>{titre}</h4>
    <div className="planche-c3-bascule" role="group" aria-label="Origine du contexte">
      <button type="button" aria-pressed={mode === "cote"} onClick={() => setMode("cote")}><IconeSandbox nom="contexteCoteLibre" />Côté libre</button>
      <button type="button" aria-pressed={mode === "jeu"} onClick={() => setMode("jeu")}><IconeSandbox nom="contexteJeu" />Jeu de contexte</button>
    </div>
    {mode === "cote" ? <ContexteCote {...p} /> : <>
      {!e && <p>Déclarez l’emplacement et le nord du dessin avant de charger le contexte.</p>}
      <div>Emplacement<span>{e ? nombre(e.latitude) + " / " + nombre(e.longitude) : "Non évalué"}</span></div>
      <ContexteJeu e={e} modele={p.modele} lecture={p.lecture} titre={titre} appliquer={p.appliquer} />
    </>}
  </section>;
}

/** Côté libre (F09.9), inchangé : rectangle autour de l'Emplacement et couches choisies dans le catalogue. */
function ContexteCote({ cible, modele, lecture, appliquer }: Props) {
  const e = cible?.origine ?? null;
  const [cote, setCote] = useState("300");
  const valeur = lireNombreSaisi(cote);
  const emprise = e && valeur !== null ? empriseAutour(e, valeur) : null;
  const [couches, setCouches] = useState<{ emprise: string; liste: readonly CoucheContexte[]; bati: readonly CoucheContexte[]; ecartees: number; complete: boolean } | "lecture" | "erreur" | null>(null);
  const [choix, setChoix] = useState("");
  const [choixBati, setChoixBati] = useState<string | null>(null);
  // Lecture rendue avec la demande qui l'a produite : une réponse arrivée après un changement de côté, d'emplacement ou de
  // couche n'est ni affichée ni posable (revue E-27, P1), et une réponse d'une demande remplacée est jetée.
  const [releve, setReleve] = useState<{ cle: string; cote: number; couche: string; bati: string; voirie: ContexteLu; batiLu: ContexteLu | null } | null>(null);
  const demande = useRef(0);
  const [etat, setEtat] = useState<null | "lecture" | "refus" | "trop-grand" | "latitude" | "erreur" | "vide" | "pose">(null);
  // Zones OpenStreetMap non lues nommées par GeoData, par couche demandée et pour cette seule emprise.
  const [nonLues, setNonLues] = useState<{ cle: string; couches: readonly CoucheNonLue[] } | null>(null);
  const titre = t("planche.terrain.commande.contexte-emplacement");
  const cle = emprise?.join(",") ?? "";
  const liste = typeof couches === "object" && couches !== null && couches.emprise === cle ? couches : null;
  const couche = liste?.liste.find((c) => c.coucheId === choix) ?? (liste?.liste.length === 1 ? liste.liste[0] : undefined);
  const coucheB = liste ? (choixBati === null ? (liste.bati.length === 1 ? liste.bati[0] : undefined) : liste.bati.find((c) => c.coucheId === choixBati)) : undefined;
  const actuel = releve && releve.cle === cle && releve.cote === valeur && releve.couche === couche?.coucheId && releve.bati === (coucheB?.coucheId ?? "") ? releve : null;
  const lu = actuel?.voirie ?? null;
  const luBati = actuel?.batiLu ?? null;
  const deja = contexteSiteDe(modele)?.info;
  const axes = useMemo(() => (e && lu ? axesDuContexte(e, lu.objets) : null), [e, lu]);
  const bati = useMemo(() => (e && luBati ? batiDuContexte(e, luBati.objets) : null), [e, luBati]);
  const effacer = () => { demande.current++; setReleve(null); setEtat(null); setNonLues(null); };
  async function chercher() {
    if (!emprise) return;
    setCouches("lecture"); effacer(); setChoix(""); setChoixBati(null);
    try { const r = await lireCouchesContexte(emprise); setCouches({ emprise: cle, liste: r.couches, bati: r.bati, ecartees: r.ecartees, complete: r.complete }); }
    catch { setCouches("erreur"); }
  }
  async function lire() {
    if (!emprise || !couche || valeur === null) return;
    const n = ++demande.current;
    const pour = { cle, cote: valeur, couche: couche.coucheId, bati: coucheB?.coucheId ?? "" };
    setEtat("lecture"); setReleve(null); setNonLues(null);
    // Un refus « zones non lues » n'arrête pas la lecture : voirie et bâti manquants sont annoncés ensemble.
    const manquantes: CoucheNonLue[] = [];
    const lireCouche = async (nom: CoucheNonLue["couche"], c: CoucheContexte): Promise<ContexteLu | null> => {
      try { return await lireObjetsEmprise(c, emprise); } catch (x) {
        const zones = zonesNonLues(x, emprise);
        if (!zones) throw x;
        manquantes.push({ couche: nom, zones });
        return null;
      }
    };
    try {
      const voirie = await lireCouche("voirie", couche);
      const b = coucheB ? await lireCouche("bati", coucheB) : null;
      if (n !== demande.current) return;
      if (!voirie || manquantes.length > 0) { setNonLues({ cle, couches: manquantes }); setEtat(null); return; }
      setReleve({ ...pour, voirie, batiLu: b }); setEtat(null);
    }
    catch (x) {
      if (n !== demande.current) return;
      setEtat(x instanceof ErreurTerrainGeoData ? (x.code === "ferme" ? "refus" : x.code === "trop-grand" ? "trop-grand" : x.code === "demande" ? "latitude" : "erreur") : "erreur");
    }
  }
  function poser() {
    if (!e || !actuel || !lu || lecture) return;
    const r = poserContexteSite(modele, e, lu, actuel.cote, luBati ? "Contexte GeoData" : "Voirie GeoData", luBati);
    if (!r.ok) return setEtat("vide");
    setEtat(appliquer(modele, r.modele, titre) ? "pose" : "erreur");
  }
  const provenance = lu ?? couche;
  const pts = [...(axes?.segments ?? []), ...(bati?.segments.filter(([a, b]) => a.z === 0 && b.z === 0) ?? [])];
  const xs = pts.flatMap(([a, b]) => [a.x, b.x]), ys = pts.flatMap(([a, b]) => [a.y, b.y]);
  const demi = valeur !== null ? valeur / 2 : 1;
  return <div className="planche-c3-cote" data-c3-contexte={etat ?? ""}>
    {!e && <p>Déclarez l’emplacement et le nord du dessin avant de charger le contexte.</p>}
    <div>Emplacement<span>{e ? nombre(e.latitude) + " / " + nombre(e.longitude) : "Non évalué"}</span></div>
    <label>Côté de l’emprise (m)
      <input data-c3-cote value={cote} inputMode="decimal" disabled={lecture || !e} onChange={(x) => { setCote(x.target.value); effacer(); }} /></label>
    {e && !emprise && (valeur === null || !coteContexteValide(valeur)) && <p role="alert">Côté attendu entre 0 et 1 000 m.</p>}
    {e && !emprise && valeur !== null && coteContexteValide(valeur) && <p role="alert">Emprise trop grande à cette latitude : réduisez le côté</p>}
    <button type="button" data-c3-chercher disabled={lecture || !emprise || couches === "lecture"} onClick={() => void chercher()}>Chercher la voirie publiée</button>
    {couches === "erreur" && <p role="alert">GeoData indisponible.</p>}
    {liste && liste.liste.length === 0 && <p role="alert" data-c3-sans-voirie>Aucune couche de voirie qualifiée dans cette emprise : la voirie n’est pas évaluée.</p>}
    {liste && liste.ecartees > 0 && <p data-c3-ecartees={liste.ecartees}>{liste.ecartees > 1 ? `${liste.ecartees} couches linéaires écartées : non qualifiées comme voirie (balise highway)` : "1 couche linéaire écartée : non qualifiée comme voirie (balise highway)"}</p>}
    {liste && !liste.complete && <p>Catalogue lu en partie.</p>}
    {liste && liste.liste.length === 1 && <div>Couche<span translate="no">{liste.liste[0]!.titre}</span></div>}
    {liste && liste.liste.length > 1 && <label>Couche
      <select value={choix} disabled={lecture} onChange={(x) => { setChoix(x.target.value); effacer(); }}>
        <option value="">Choisir</option>
        {liste.liste.map((c) => <option translate="no" key={c.coucheId} value={c.coucheId}>{c.titre}</option>)}
      </select></label>}
    <div>Source<span translate={provenance?.source ? "no" : undefined}>{provenance?.source ?? "Non évaluée"}</span></div>
    <div>Version<span translate={provenance?.libelle ? "no" : undefined}>{provenance?.libelle ?? "Non évaluée"}</span></div>
    <div>Licence<span data-c3-licence translate={provenance?.licence ? "no" : undefined}>{provenance?.licence ?? "Non évaluée"}</span></div>
    <div>Attribution<span data-c3-attribution translate={provenance?.attribution ? "no" : undefined}>{provenance?.attribution ?? "Non évaluée"}</span></div>
    {lu?.ficheConnecteur && <>
      <div>Contenu de la source<span data-c3-fiche-mention>{lu.ficheConnecteur.mention}</span></div>
      <div>Fiche de source<span data-c3-fiche={lu.ficheConnecteur.empreintes.join(" ")} translate="no">{`${lu.ficheConnecteur.cle} · ${lu.ficheConnecteur.empreintes.map((x) => x.slice(0, 12)).join(", ")}`}</span></div>
    </>}
    {liste && liste.bati.length > 0 && <label>Couche bâtie
      <select data-c3-couche-bati value={coucheB?.coucheId ?? ""} disabled={lecture} onChange={(x) => { setChoixBati(x.target.value); effacer(); }}>
        <option value="">Sans bâti</option>
        {liste.bati.map((c) => <option translate="no" key={c.coucheId} value={c.coucheId}>{c.titre}</option>)}
      </select></label>}
    {coucheB && <>
      <div>Licence du bâti<span data-c3-bati-licence translate={coucheB.licence ? "no" : undefined}>{coucheB.licence ?? "Non évaluée"}</span></div>
      <div>Attribution du bâti<span data-c3-bati-attribution translate={coucheB.attribution ? "no" : undefined}>{coucheB.attribution ?? "Non évaluée"}</span></div>
      {luBati?.ficheConnecteur && <div>Fiche de source du bâti<span data-c3-bati-fiche={luBati.ficheConnecteur.empreintes.join(" ")} translate="no">{`${luBati.ficheConnecteur.cle} · ${luBati.ficheConnecteur.empreintes.map((x) => x.slice(0, 12)).join(", ")}`}</span></div>}
    </>}
    <div>Bâti<span data-c3-bati={bati ? "evalue" : "non-evalue"}>{bati ? resumeBati(bati.batiments.length, bati.batiments.filter((b) => b.hauteur.etat === "evaluee").length)
      : liste && liste.bati.length === 0 ? "Non évalué (aucune couche bâtie qualifiée dans l’emprise)" : "Non évalué (non lu par cette commande)"}</span></div>
    <button type="button" data-c3-lire disabled={lecture || !couche || !emprise || etat === "lecture"} onClick={() => void lire()}>{coucheB ? "Lire la voirie et le bâti" : "Lire la voirie dans l’emprise"}</button>
    {etat === "refus" && <p role="alert">Non évalué (lecture refusée)</p>}
    {etat === "trop-grand" && <p role="alert">Trop d’objets dans l’emprise : réduisez-la.</p>}
    {etat === "latitude" && <p role="alert">Emprise trop grande à cette latitude : réduisez le côté</p>}
    {etat === "erreur" && <p role="alert">GeoData indisponible.</p>}
    {nonLues && nonLues.cle === cle && <div className="planche-c3-zones" role="alert" data-c3-zones-non-lues={nonLues.couches.length}>
      {nonLues.couches.map((c) => <Fragment key={c.couche}>
        <p>{titreNonLu(c)}</p>
        {c.zones.length > 0 && <ul>{c.zones.map((z, i) => <li key={i}><strong>{z.zone}</strong><span>{z.motif}</span></li>)}</ul>}
      </Fragment>)}
    </div>}
    {lu && axes && <>
      <div>Axes de voirie lus<span data-c3-axes={axes.axes}>{axes.axes}</span></div>
      {axes.ignores > 0 && <div>Objets non linéaires écartés<span>{axes.ignores}</span></div>}
      <div>Emprise<span>{nombre(valeur) + " par " + nombre(valeur) + " m, repère local"}</span></div>
      <div>Largeur des voies<span>Non évaluée</span></div>
      {bati && bati.ignores > 0 && <div>Objets non surfaciques écartés<span>{bati.ignores}</span></div>}
      {bati && <div>Hauteurs non évaluées<span data-c3-bati-non-evaluees>{bati.batiments.filter((b) => b.hauteur.etat !== "evaluee").length}</span></div>}
      {bati && <p>Hauteur lue de l’attribut height en mètres seulement ; les niveaux ne sont jamais convertis en hauteur.</p>}
      {pts.length > 0 && <svg data-c3-apercu viewBox={`${Math.min(-demi, ...xs)} ${-Math.max(demi, ...ys)} ${Math.max(demi, ...xs) - Math.min(-demi, ...xs)} ${Math.max(demi, ...ys) - Math.min(-demi, ...ys)}`} style={{ width: "100%", height: "auto", background: "var(--plan-fond)" }} role="img" aria-label="Aperçu de la voirie">
        <g stroke="currentColor" strokeWidth={demi / 100} fill="none">{pts.map(([a, b], i) => <line key={i} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} />)}</g>
        <rect x={-demi} y={-demi} width={2 * demi} height={2 * demi} fill="none" stroke="currentColor" strokeWidth={demi / 150} strokeDasharray={`${demi / 30} ${demi / 50}`} />
      </svg>}
      <p>{luBati ? "Voirie et bâti seront posés en un groupe, annulable en une étape." : "La voirie sera posée au sol en un groupe, annulable en une étape."}</p>
    </>}
    {deja && <p>Un contexte chargé depuis l’emplacement sera remplacé.</p>}
    {etat === "vide" && <p role="alert">Aucun axe de voirie dans l’emprise.</p>}
    {etat === "pose" && <p role="status">{luBati ? "Voirie et bâti posés." : "Voirie posée."}</p>}
    <button type="button" className="est-principal" disabled={lecture || !lu || etat === "pose"} onClick={poser}>Poser dans la Planche</button>
  </div>;
}
