/**
 * Panneaux de travail de GeoData : Mes cartes (ouvrir, nommer, dupliquer, classer, archiver), Études (mesures indicatives,
 * zones et annotations, analyse « superficie et unités intersectées »), Import GeoJSON personnel et Export. Chaque action
 * visible agit réellement sur le serveur ; une action impossible dit pourquoi (aucune réussite simulée).
 */
import { heureSuisse } from "../contexte-osm-ops";
import { MESSAGES_ZONE as MZ } from "../messages";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { aireM2, formatNombre, libelleDistance, libelleSurface, longueurM, METHODE_MESURE_INDICATIVE, pointGeographique, type FormeZone, type RapportImport, accord } from "@parcours/geodata-model";
import { api, ErreurGeoData, lireAxonometrieDiagramme, type AnalyseRecue, type CarteRecue, type CollectionRecue, type CoucheRecue, type ExportRecu, type Fond, type ImportRecu, type ResumeCarte, type ZoneRecue } from "../client";
import { nouvelIdDemande } from "../composition-ops";
import type { OutilCarte } from "../carte/moteur";
import { DiagrammeAuBesoin } from "./DiagrammeAuBesoin";
import { MESSAGES_DIAGRAMME_ADRESSE as MA, cleDiagrammeAdresse, revenirDiagrammeAdresse, revisionAdresseAOuvrir, useSituationDiagrammeAdresse, type DiagrammeOuvert, type SituationDiagrammeAdresse } from "../etat/diagramme-adresse";
import { MESSAGES_EPOQUE } from "./diagramme/messages";
import { ExportContour } from "./ExportContour";
import { PlanZone } from "./PlanZone";
import { DecoupageZone, useDecoupage, type PropsDecoupage } from "./DecoupageZone";
import { SectionEtudes } from "./SectionEtudes";
import type { SectionEtudes as Cle } from "../etat/sections-etudes";
import { ZoneParCoordonnees } from "./ZoneParCoordonnees";
import { LIBELLE_DECOUPAGE, RACCOURCI_DECOUPAGE } from "../etat/decoupage-zone";
import { cercleDeZone, libelleCercle, type FormeCercle } from "../etat/zone-cercle";
import { TamponPonctuel } from "./TamponPonctuel";
import { EchangeVectoriel, SourcesCarte, SourcesExportees } from "./QualificationSorties";
import { IconeTabler } from "./IconeTabler";
import { FabricationLien } from "./FabricationLien";
import { VueEnregistree } from "./VueEnregistree";
import type { Camera, Composition, PointGeographique } from "@parcours/geodata-model";
import type { TamponCarte } from "../etat/selection-mesures";
import { SaisieCoordonnees } from "./SaisieCoordonnees";
import type { TraceSaisi } from "../etat/outils-ops";
import { cleBrouillonGarde, viderSiInchange } from "../../../lib/saisie-gardee";
import { useBrouillonGarde, useUnSeulEnvoi } from "../../../lib/use-saisie-gardee";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Mes cartes : enregistrer la carte affichée (ou « Enregistrer sous » un autre nom : nouvelle carte, même composition),
 * renommer, dupliquer, archiver, ouvrir. Les collections qui référencent la carte sont affichées ; on les compose dans
 * le panneau Collection (D-GD-36), jamais ici.
 */
export function MesCartes(p: { /** Pose de la carte (GEO-128). */ pose?: ReactNode; carte: CarteRecue | null; nouvelle: boolean; proteger: boolean; onReprendre(camera: Camera): void; enregistrerSous?: boolean; onOuvrir(id: string): void; onNouvelle(): void; onEnregistrerSous(nom: string, collectionId: string | null, vue: boolean): Promise<void>; onCarteModifiee(c: CarteRecue): void; onFinEnregistrerSous?(): void }) {
  const [cartes, setCartes] = useState<ResumeCarte[] | null>(null);
  const [archives, setArchives] = useState(false);
  const [collections, setCollections] = useState<CollectionRecue[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const nomPropose = () => (p.carte && p.enregistrerSous ? `${p.carte.nom.slice(0, 110)} (copie)` : "");
  const [vue, saisirVue] = useState(false);
  // Un nom par formulaire (vue, copie de cette carte, nouvelle carte), gardé quand le panneau est fermé. Le nom proposé
  // est là dès l'ouverture : arrivé plus tard, il se mêlerait à une saisie déjà commencée.
  const [nom, setNom] = useBrouillonGarde(cleBrouillonGarde("geodata", "nom-carte", vue ? "vue" : p.enregistrerSous ? "copie" : "nouvelle", vue ? null : p.carte?.id ?? null), vue ? "" : nomPropose());
  const [collection, setCollection] = useState("");
  const [renommer, setRenommer] = useState<string | null>(null);
  const champNom = useRef<HTMLInputElement>(null);
  // Une lecture lente ne doit pas recadrer une autre carte ni survivre à la fermeture.
  const requeteVue = useRef(0);
  useEffect(() => () => { requeteVue.current++; }, [archives, p.carte?.id]);
  function ouvrir(id: string) {
    requeteVue.current++;
    if (vue) fermerSaisie();
    p.onOuvrir(id);
  }
  const charger = () => {
    setErreur(null);
    Promise.all([api.cartes(archives ? "archivee" : "active"), api.collections()]).then(([c, k]) => { setCartes(c.cartes); setCollections(k.collections.filter((x) => x.etat === "active")); }).catch((e) => setErreur(message(e)));
  };
  useEffect(charger, [archives, p.carte?.revision, p.carte?.id]);
  const [enCours, enregistrer] = useState(false);
  const copie = useUnSeulEnvoi("geodata.copie-carte");
  const boutonVue = useRef<HTMLButtonElement>(null);
  const formulaire = vue || !p.carte || !!p.enregistrerSous;
  function fermerSaisie() {
    setNom(vue ? "" : nomPropose());
    saisirVue(false);
    setCollection("");
    p.onFinEnregistrerSous?.();
    requestAnimationFrame(() => boutonVue.current?.focus());
  }
  async function soumettre() {
    if (enCours || !nom.trim()) return;
    requeteVue.current++;
    enregistrer(true);
    await agir(async () => {
      await p.onEnregistrerSous(nom.trim(), vue ? null : collection || null, vue);
      fermerSaisie();
    });
    enregistrer(false);
  }
  useEffect(() => { if (vue) champNom.current?.focus(); }, [vue]);
  useEffect(() => { if (p.nouvelle || p.enregistrerSous) champNom.current?.focus(); }, [p.nouvelle, p.enregistrerSous]);
  const agir = async (f: () => Promise<unknown>) => { try { setErreur(null); await f(); charger(); } catch (e) { setErreur(message(e)); } };
  return (
    <div data-gd-mes-cartes>
      {!archives && !p.enregistrerSous && (
        <div className="gd-ligne-titre">
          <h3 className="gd-case"><IconeTabler nom="bookmarks" />Vues enregistrées</h3>
          <button type="button" className="gd-action-style" ref={boutonVue} data-gd-creer-vue
            disabled={enCours} onClick={() => { saisirVue(true); champNom.current?.focus(); }}>
            <IconeTabler nom="bookmark-plus" />Enregistrer une vue
          </button>
        </div>
      )}
      {!archives && !p.enregistrerSous && p.pose}
      {formulaire && (
        <form className="gd-formulaire" onSubmit={e => { e.preventDefault(); void soumettre(); }}
          onKeyDown={e => {
            if (vue && e.key === "Escape") {
              e.stopPropagation();
              if (!enCours) fermerSaisie();
            }
          }} data-gd-formulaire-enregistrer={vue ? "vue" : p.carte ? "sous" : "nouvelle"}>
          <h3>{vue ? "Enregistrer une vue" : p.carte ? "Enregistrer sous" : "Enregistrer cette carte"}</h3>
          {vue ? <p className="gd-discret">Une copie privée de la carte conservera le cadrage, l’inclinaison, le fond et les couches.</p>
            : p.carte && <p className="gd-discret">La carte affichée est enregistrée comme une nouvelle carte, sous ce nom ; l'originale ne change pas.</p>}
          <p className="gd-discret">Une petite image des couches est gardée avec elle : elle n’est lue que par vous et ne part ni dans un partage, ni dans un lien.</p>
          <label className="gd-champ">{vue ? "Nom de la vue" : "Nom de la carte"}<input ref={champNom} value={nom} disabled={enCours} onChange={e => setNom(e.target.value)} maxLength={120} required data-gd-nom-carte /></label>
          {!vue && <label className="gd-champ">Ajouter à la collection<select value={collection} onChange={(e) => setCollection(e.target.value)}><option value="">Aucune</option>{collections.map((c) => <option key={c.id} value={c.id} translate="no">{c.nom}</option>)}</select></label>}
          <div className="gd-actions">
            {(p.carte || vue) && <button type="button" disabled={enCours} onClick={fermerSaisie}>Annuler</button>}
            <button type="submit" disabled={enCours || !nom.trim()} data-gd-enregistrer-sous>{vue ? "Enregistrer" : "Enregistrer la carte"}</button>
          </div>
        </form>
      )}
      {p.carte && !p.enregistrerSous && !vue && (
        <section className="gd-formulaire">
          <h3 translate="no">{p.carte.nom}</h3>
          <p className="gd-discret">{`Révision ${p.carte.revision} · modifiée le ${heureSuisse(p.carte.modifieLe)}`}</p>
          {renommer === null ? <button type="button" onClick={() => setRenommer(p.carte!.nom)}>Renommer</button> : (
            <form onSubmit={(e) => { e.preventDefault(); void agir(async () => { p.onCarteModifiee(await api.reviserCarte(p.carte!.id, { revisionAttendue: p.carte!.revision, nom: renommer })); setRenommer(null); }); }}>
              <label className="gd-champ">Nouveau nom<input value={renommer} onChange={(e) => setRenommer(e.target.value)} maxLength={120} required /></label>
              <button type="submit">Valider le nom</button><button type="button" onClick={() => setRenommer(null)}>Annuler</button>
            </form>
          )}
          <p className="gd-discret" data-gd-collections-de-carte>{p.carte.collections.length ? <>{"Dans les collections : "}<span translate="no">{p.carte.collections.map((c) => c.nom).join(", ")}</span></> : "Dans aucune collection."}</p>
          <div className="gd-actions">
            <button type="button" disabled={copie.enCours} onClick={() => void agir(async () => { const c = await copie.lancer(p.carte!.id, (cle) => api.dupliquerCarte(p.carte!.id, {}, cle)); if (c) p.onOuvrir(c.id); })}>Dupliquer</button>
            <button type="button" onClick={() => void agir(async () => { await api.archiverCarte(p.carte!.id); p.onNouvelle(); })}>Archiver</button>
            <button type="button" onClick={p.onNouvelle}>Nouvelle carte</button>
          </div>
        </section>
      )}
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      <div className="gd-ligne-titre"><h3>{archives ? "Cartes archivées" : "Mes cartes"}</h3><button type="button" disabled={vue || enCours} onClick={() => setArchives(!archives)}>{archives ? "Voir les cartes actives" : "Voir les archives"}</button></div>
      {!cartes && !erreur && <p role="status">Chargement des cartes…</p>}
      {cartes?.length === 0 && <p className="gd-etat">{archives ? "Aucune carte archivée." : "Aucune vue enregistrée"}</p>}
      <ul className="gd-liste">
        {cartes?.map(c => archives ? (
          <li key={c.id} className="gd-carte-couche" data-gd-carte={c.id}>
            <strong translate="no">{c.nom}</strong>
            <p className="gd-discret">{`${accord(c.couches, "couche")} · révision ${c.revision}`}</p>
            <button type="button" onClick={() => void agir(() => api.archiverCarte(c.id, true))}>Restaurer</button>
          </li>
        ) : (
          <VueEnregistree key={c.id + ":" + c.revision} carte={c} active={p.carte?.id === c.id}
            requete={requeteVue} bloquee={enCours} proteger={p.proteger || (formulaire && !!nom.trim())} onOuvrir={ouvrir} onReprendre={p.onReprendre} />
        ))}
      </ul>
    </div>
  );
}

/** Tracé en cours ; `provenance` : saisi au clavier (« coordonnees », P7) ou dessiné (par défaut). */
export interface TraceEnCours { outil: OutilCarte; sommets: readonly [number, number][]; provenance?: "dessin" | "coordonnees"; /** GWS-473 : tracé terminé (la mesure reste dessinée). */ termine?: boolean }

/** GWS-473 : mesure de distance ou de surface terminée, encore dessinée sur la carte. */
export const mesureTerminee = (t: TraceEnCours | null): boolean => !!t?.termine && (t.outil === "distance" || t.outil === "surface");

/** Mesure indicative d'un tracé (concept § 5.1), méthode affichée. */
export function mesureDuTrace(t: TraceEnCours | null): string | null {
  if (!t || t.sommets.length < 2) return null;
  const pts = t.sommets.map(([lon, lat]) => pointGeographique(lon, lat)!).filter(Boolean);
  if (t.outil === "distance") return `Distance : ${libelleDistance(longueurM(pts))}`;
  if ((t.outil === "surface" || t.outil === "zone") && t.sommets.length >= 3) return `Surface : ${libelleSurface(aireM2([[...t.sommets, t.sommets[0]!]]))} · périmètre ${libelleDistance(longueurM([...pts, pts[0]!]))}`;
  return null;
}

/** Dimensions saisies, au centimètre près ; la valeur entière reste enregistrée avec la zone. */
export function libelleForme(f: FormeZone): string {
  const m = (x: number) => `${formatNombre(x, Number.isInteger(x) ? 0 : 2)} m`;
  return f.type === "cercle" ? MZ.rayonLu(m(f.rayonM)) : MZ.cotesLues(m(f.estOuestM), m(f.nordSudM));
}

export function Etudes(p: {
  composition: Composition;
  outil: OutilCarte; trace: TraceEnCours | null; tracePret: TraceEnCours | null; couchesPolygones: CoucheRecue[];
  onOutil(o: OutilCarte): void; onTerminer(): void; onAnnulerTrace(): void; onZonesChangees(): void; onCentrer(geometrie: { type: string; coordinates: unknown }): void; zones: ZoneRecue[];
  /** Zone qui filtre la carte, la table et la synthèse (D-GD-41) ; `onFiltrerZone(null)` retire le filtre. */
  zoneFiltre?: string | null; onFiltrerZone?(id: string | null): void;
  /** Tracé saisi au clavier (P7) : même chemin que le tracé dessiné terminé. */
  onTraceCoordonnees?(t: TraceSaisi): void;
  centreCarte?: PointGeographique | null;
  tampon?: TamponCarte | null;
  onTampon?(tampon: TamponCarte | null): void;
  /** A04 : contour de la zone en cours de saisie, montré sur la carte avant sa création. */
  onApercuZone?(contour: { type: "Polygon"; coordinates: readonly (readonly (readonly [number, number])[])[] } | null): void;
  /** GDE-L12d : diagramme publié ouvert depuis son adresse directe, et zones déjà lues ou non. */
  diagrammeAdresse?: DiagrammeOuvert | null; zonesLues?: boolean; /** Liste limitée aux zones les plus récentes : leur nombre (G7-023). */ zonesLimite?: number | null;
  /** Carte de référence du découpage analytique ; absente, les zones ne se découpent pas. */
  decoupage?: PropsDecoupage;
  /** R1-060 : lecture des zones en échec, et la relance. */
  zonesEchec?: boolean; onRelireZones?(): void;
  /** R1-064 : adresse de diagramme déjà ouverte puis fermée (retenue par la page), et la notation. */
  diagrammeConsomme?: string | null; onDiagrammeConsomme?(cle: string): void;
  /** Section ouverte par un lien. */
  demande?: Cle | null; onDemandeSuivie?(): void;
}) {
  // GDE-L12d r1 : zone, puis diagramme relu par sa route avant tout dialogue (absent ou hors droits : même avis).
  const echecZones = !p.zonesLues && !!p.zonesEchec;
  const situation = useSituationDiagrammeAdresse(p.diagrammeAdresse ?? null, p.zones, !!p.zonesLues, typeof p.zonesLimite === "number", !!p.zonesEchec);
  // PLA-517 : « Voir avec la zone de l'époque », demandé depuis l'avis de l'adresse.
  const [epoque, voirEpoque] = useState<{ zoneId: string; reference: { id: string; revision: number } } | null>(null);
  const [analyses, setAnalyses] = useState<AnalyseRecue[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  // Les tracés ne sont pas gardés : le nom et le texte de la zone le sont, comme ses coordonnées tapées.
  const [nom, setNom] = useBrouillonGarde(cleBrouillonGarde("geodata", "zone", "nom"), "");
  const [texte, setTexte] = useBrouillonGarde(cleBrouillonGarde("geodata", "zone", "texte"), "");
  const [couche, setCouche] = useState("");
  const [enCours, setEnCours] = useState<string | null>(null);
  /** Réponse d'un calcul, lue sous le bouton de la zone ou de l'analyse qui l'a demandé. */
  const [reponse, setReponse] = useState<({ id: string } & ReponseCalcul) | null>(null);
  const creation = useUnSeulEnvoi("geodata.zone");
  const recalcul = useUnSeulEnvoi("geodata.zone-recalcul");
  const chargerAnalyses = () => { api.analyses().then((a) => setAnalyses(a.analyses)).catch((e) => setErreur(message(e))); };
  useEffect(chargerAnalyses, []);
  useEffect(() => { if (!couche && p.couchesPolygones[0]) setCouche(p.couchesPolygones[0].id); }, [p.couchesPolygones, couche]);
  const mesure = mesureDuTrace(p.trace);
  // Pliées à l'ouverture ; un lien, un outil de tracé ou un diagramme à ouvrir déplie la section qui les porte.
  const [ouvertes, setOuvertes] = useState<ReadonlySet<Cle>>(new Set());
  const basculer = (cle: Cle, ouverte: boolean) => setOuvertes((o) => {
    if (o.has(cle) === ouverte) return o;
    const suite = new Set(o);
    if (ouverte) suite.add(cle); else suite.delete(cle);
    return suite;
  });
  const pliage = { ouverte: (cle: Cle) => ouvertes.has(cle), basculer };
  const racine = useRef<HTMLDivElement>(null);
  const allerA = (cle: Cle) => {
    basculer(cle, true);
    requestAnimationFrame(() => {
      const section = racine.current?.querySelector<HTMLElement>(`[data-gd-section-etudes="${cle}"]`);
      section?.scrollIntoView({ block: "start" });
      section?.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    });
  };
  useEffect(() => { if (p.demande) { allerA(p.demande); p.onDemandeSuivie?.(); } }, [p.demande]);
  const trace = p.outil !== "navigation";
  useEffect(() => { if (trace) basculer("outil", true); }, [trace]);
  const decoupageDemande = !!p.decoupage?.demande;
  useEffect(() => { if (decoupageDemande) basculer("zones", true); }, [decoupageDemande]);
  const diagrammeAOuvrir = situation?.etat === "ouvrir";
  useEffect(() => { if (diagrammeAOuvrir) basculer("zones", true); }, [diagrammeAOuvrir]);
  const creer = async (corps: Parameters<typeof api.creerZone>[0]): Promise<boolean> => {
    try {
      setErreur(null);
      // Un double clic n'envoie qu'une demande ; la même demande renvoyée après un échec ne crée pas une seconde zone.
      if (!(await creation.lancer(corps, (cle) => api.creerZone(corps, cle)))) return false;
      p.onAnnulerTrace();
      p.onZonesChangees();
      basculer("zones", true);
      return true;
    } catch (e) {
      const diag = e instanceof ErreurGeoData && Array.isArray(e.corps["diagnostics"]) ? ` ${(e.corps["diagnostics"] as { message: string }[]).map((d) => d.message).join(" ")}` : "";
      setErreur(`${message(e)}${diag}`);
      return false;
    }
  };
  const enregistrer = async (nature: "zone" | "annotation", geometrie: unknown, provenance: "dessin" | "coordonnees") => {
    if (await creer({ nature, nom: nom.trim() || (nature === "zone" ? "Zone d'étude" : "Annotation"), texte, geometrie, provenance })) {
      setNom(viderSiInchange(nom)); setTexte(viderSiInchange(texte));
    }
  };
  const creerCercle = async (forme: FormeCercle) => {
    const corps = { nom: nom.trim() || "Zone d'étude", forme };
    try {
      setErreur(null);
      if (!(await creation.lancer(corps, () => api.creerZoneCercle(corps.nom, forme)))) return;
      setNom(viderSiInchange(nom));
      p.onZonesChangees();
      basculer("zones", true);
    } catch (e) {
      // Une réponse perdue ne dit pas si la zone existe : la liste est relue et la personne prévenue avant un nouvel essai.
      const incertain = !(e instanceof ErreurGeoData) || e.statut === 0 || e.statut >= 500;
      if (incertain) p.onZonesChangees();
      setErreur(incertain ? "Aucune réponse du serveur : la zone a peut-être été créée. Vérifiez la liste avant de recommencer." : "Ce cercle ne peut pas être enregistré : vérifiez le centre, le rayon et l’écart.");
    }
  };
  const nbZones = p.zones.filter((z) => z.nature === "zone").length;
  const coucheAnalysee = p.couchesPolygones.find((c) => c.id === couche);
  const aRecalculer = analyses.filter((a) => a.aRecalculer).length;
  const OUTILS: [OutilCarte, string][] = [["navigation", "Naviguer et sélectionner"], ["distance", "Mesurer une distance"], ["surface", "Mesurer une surface"], ["zone", "Dessiner une zone d'étude"], ["annotation", "Poser une annotation"]];
  return (
    <div data-gd-etudes ref={racine}>
      {p.tracePret && (p.tracePret.outil === "zone" || p.tracePret.outil === "annotation") && (
        <form className="gd-formulaire" onSubmit={(e) => {
          e.preventDefault();
          const s = p.tracePret!.sommets;
          void enregistrer(p.tracePret!.outil === "zone" ? "zone" : "annotation", p.tracePret!.outil === "zone" ? { type: "Polygon", coordinates: [[...s, s[0]]] } : { type: "Point", coordinates: s[0] }, p.tracePret!.provenance ?? "dessin");
        }}>
          <h3>{p.tracePret.outil === "zone" ? "Enregistrer la zone dessinée" : "Enregistrer l'annotation"}</h3>
          <label className="gd-champ">Nom<input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} data-gd-nom-zone /></label>
          <label className="gd-champ">Texte<textarea value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={2000} /></label>
          <button type="submit" disabled={creation.enCours} data-gd-enregistrer-zone>Enregistrer</button><button type="button" onClick={() => { setNom(""); setTexte(""); p.onAnnulerTrace(); }}>Abandonner</button>
        </form>
      )}
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {p.diagrammeAdresse && situation && <DiagrammeAdresseAvis d={p.diagrammeAdresse} s={situation}
        voirEpoque={() => { basculer("zones", true); voirEpoque({ zoneId: p.diagrammeAdresse!.zoneId, reference: { id: p.diagrammeAdresse!.id, revision: p.diagrammeAdresse!.revision } }); }} />}
      <SectionEtudes cle="outil" icone="ruler-measure" titre="Outil de la carte" pliage={pliage}
        resume={<><span>{OUTILS.find(([o]) => o === p.outil)?.[1] ?? "Naviguer et sélectionner"}</span>{mesure && <> · {mesure}</>}</>}>
        <fieldset className="gd-outils"><legend className="sr-only">Outil de la carte</legend>
          {OUTILS.map(([o, l]) => <label key={o} className="gd-case"><input type="radio" name="gd-outil" checked={p.outil === o} onChange={() => p.onOutil(o)} data-gd-outil={o} />{l}</label>)}
        </fieldset>
        {p.outil !== "navigation" && <p className="gd-discret">{p.outil === "annotation" ? "Cliquez sur la carte pour poser l'annotation." : "Cliquez pour ajouter des sommets (au clavier, carte active : Espace au centre, Retour arrière retire le dernier) ; double-clic, Entrée ou « Terminer le tracé » pour finir ; Échap annule."}</p>}
        {p.outil !== "navigation" && p.outil !== "annotation" && <div className="gd-actions"><button type="button" onClick={p.onTerminer} disabled={mesureTerminee(p.trace)} data-gd-terminer-trace>Terminer le tracé</button><button type="button" onClick={p.onAnnulerTrace} data-gd-annuler-trace>{mesureTerminee(p.trace) ? "Effacer la mesure" : "Annuler le tracé"}</button></div>}
        {p.onTraceCoordonnees && p.outil !== "navigation" && <SaisieCoordonnees key={p.outil} outil={p.outil} onTrace={p.onTraceCoordonnees} />}
        {mesure && <p role="status" className="gd-mesure" data-gd-mesure>{mesure}<br /><span className="gd-discret">{METHODE_MESURE_INDICATIVE}</span></p>}
      </SectionEtudes>
      {p.onTampon && <TamponPonctuel centreCarte={p.centreCarte} tampon={p.tampon ?? null} onTampon={p.onTampon} pliage={pliage} />}
      <ZoneParCoordonnees nom={nom} onNom={setNom} enCours={creation.enCours} centreCarte={p.centreCarte ?? null} onErreur={setErreur} pliage={pliage}
        onPolygone={(g) => void enregistrer("zone", g, "coordonnees")} onCercle={(forme) => void creerCercle(forme)}
        onForme={async (forme) => { if (await creer({ nature: "zone", nom: nom.trim() || "Zone d'étude", forme, provenance: "coordonnees" })) { setNom(viderSiInchange(nom)); return true; } return false; }}
        onApercu={p.onApercuZone} onCentrer={p.onCentrer} />
      {/* R1-060 : liste non lue, l'échec est dit ici avec « Réessayer », même section pliée ; « Aucune zone » seulement pour une liste lue. */}
      {echecZones && <div className="gd-actions" data-gd-zones-echec>
        <p role="alert" className="gd-alerte"><IconeTabler nom="alert-triangle" /> La liste des zones n'a pas pu être lue.</p>
        {p.onRelireZones && <button type="button" onClick={p.onRelireZones} data-gd-relire-zones><IconeTabler nom="rotate-clockwise" /> {MA.reessayer}</button>}
      </div>}
      <SectionEtudes cle="zones" icone="map-2" titre="Zones et annotations" pliage={pliage}
        resume={p.zones.length === 0 ? (echecZones ? "Liste non lue." : "Aucune zone ni annotation.") : <>{nbZones > 0 && <span>{accord(nbZones, "zone d'étude", "zones d'étude")}</span>}{nbZones > 0 && nbZones < p.zones.length && " · "}
          {nbZones < p.zones.length && <span>{accord(p.zones.length - nbZones, "annotation", "annotations")}</span>}</>}>
        {!echecZones && p.zones.length === 0 && <p className="gd-discret">Tracez une zone sur la carte, ou saisissez ses coordonnées.</p>}
        {typeof p.zonesLimite === "number" && <p className="gd-etat" role="status" data-gd-zones-limite="">{`Seules les ${p.zonesLimite} zones et annotations les plus récentes sont affichées.`}</p>}
        <ul className="gd-liste">
          {p.zones.map((z) => (
            <li key={z.id} className="gd-carte-couche" data-gd-zone={z.id}>
              <strong translate="no">{z.nom}</strong>
              <p className="gd-discret">{`${z.nature === "zone" ? "Zone d'étude" : "Annotation"} · ${z.forme ? libelleForme(z.forme) : z.provenance === "dessin" ? "dessinée" : z.provenance === "coordonnees" ? "par coordonnées" : "importée"}${cercleDeZone(z) ? ` · ${libelleCercle(cercleDeZone(z)!)}` : ""} · révision ${z.revision}${z.aireM2 ? ` · ${libelleSurface(z.aireM2)}` : ""}`}</p>
              {z.texte && <p translate="no">{z.texte}</p>}
              {z.nature === "zone" && <>
                <PlanZone zone={z} />
                <DiagrammeAuBesoin zone={z} composition={p.composition} chargerAxonometrie={lireAxonometrieDiagramme}
                  revisionInitiale={revisionAdresseAOuvrir(p.diagrammeAdresse ?? null, situation ?? null, z.id, p.diagrammeConsomme ?? null)}
                  onConsommer={p.diagrammeAdresse ? () => p.onDiagrammeConsomme?.(cleDiagrammeAdresse(p.diagrammeAdresse!)) : undefined}
                  epoqueInitiale={epoque?.zoneId === z.id ? epoque.reference : undefined} surFermeture={() => voirEpoque(null)}
                  retour={p.diagrammeAdresse?.retour && situation?.etat === "ouvrir" && p.diagrammeAdresse.zoneId === z.id
                    ? retourDe(p.diagrammeAdresse) : undefined} />
              </>}
              <ActionsZone zone={z} decoupage={z.nature === "zone" ? p.decoupage : undefined} avis={<AvisCalcul enCours={enCours === z.id} reponse={reponse?.id === z.id ? reponse : null} onVoir={() => allerA("analyses")} />}>
                <button type="button" onClick={() => p.onCentrer(z.geometrie)}>Centrer</button>
                {z.nature === "zone" && p.onFiltrerZone && <button type="button" aria-pressed={p.zoneFiltre === z.id} title="Carte, table et synthèse limitées aux objets qui recoupent cette zone (Alt+Z)" aria-keyshortcuts="Alt+Z"
                  onClick={() => p.onFiltrerZone?.(p.zoneFiltre === z.id ? null : z.id)} data-gd-filtrer-zone={z.id}>{p.zoneFiltre === z.id ? "Retirer le filtre de zone" : "Filtrer par cette zone"}</button>}
                {z.nature === "zone" && p.couchesPolygones.length > 0 && <button type="button" disabled={enCours === z.id} onClick={async () => {
                  setEnCours(z.id); setErreur(null); setReponse(null);
                  try { await api.analyser(z.id, couche); chargerAnalyses(); setReponse({ id: z.id, refus: null }); } catch (e) { setReponse({ id: z.id, refus: message(e) }); } finally { setEnCours(null); }
                }} data-gd-analyser={z.id}>Analyser</button>}
                <button type="button" onClick={async () => { try { await api.archiverZone(z.id); p.onZonesChangees(); } catch (e) { setErreur(message(e)); } }}>Archiver</button>
              </ActionsZone>
            </li>
          ))}
        </ul>
      </SectionEtudes>
      <SectionEtudes cle="couche" icone="stack-2" titre="Couche analysée" pliage={pliage}
        resume={coucheAnalysee ? <span translate="no">{coucheAnalysee.titre}</span> : "Aucune couche de polygones sur la carte"}>
        {p.couchesPolygones.length > 0 && <label className="gd-champ">Couche analysée<select value={couche} onChange={(e) => setCouche(e.target.value)}>{p.couchesPolygones.map((c) => <option key={c.id} value={c.id} translate="no">{c.titre}</option>)}</select></label>}
        {p.couchesPolygones.length === 0 && <p className="gd-discret">Ajoutez une couche de polygones à la carte pour analyser une zone.</p>}
      </SectionEtudes>
      <SectionEtudes cle="analyses" icone="chart-bar" titre="Analyses" pliage={pliage}
        resume={analyses.length === 0 ? "Aucune analyse." : <>{accord(analyses.length, "analyse", "analyses")}{aRecalculer > 0 && <> · <span>{`${aRecalculer} à recalculer`}</span></>}</>}>
        {analyses.length === 0 && <p className="gd-discret">Une zone d'étude s'analyse depuis « Zones et annotations ».</p>}
        {analyses.map((a) => <Analyse key={a.id} a={a} zones={p.zones} zonesLimitees={typeof p.zonesLimite === "number"} enCours={enCours === a.id} reponse={reponse?.id === a.id ? reponse : null} onRecalculer={async () => {
          setEnCours(a.id); setReponse(null);
          try { await recalcul.lancer(a.id, () => api.analyser(a.zoneId, a.coucheId)); chargerAnalyses(); setReponse({ id: a.id, refus: null }); } catch (e) { setReponse({ id: a.id, refus: message(e) }); } finally { setEnCours(null); }
        }} />)}
      </SectionEtudes>
    </div>
  );
}

/** Gestes d'une zone ou d'une annotation, puis la réponse du dernier geste. Une zone se découpe aussi (STU-012). */
function ActionsZone(p: { zone: ZoneRecue; decoupage: PropsDecoupage | undefined; avis: ReactNode; children: ReactNode }) {
  return p.decoupage ? <ActionsDecoupage {...p} decoupage={p.decoupage} /> : <><div className="gd-actions">{p.children}</div>{p.avis}</>;
}
function ActionsDecoupage({ zone, decoupage, avis, children }: { zone: ZoneRecue; decoupage: PropsDecoupage; avis: ReactNode; children: ReactNode }) {
  const d = useDecoupage(zone, decoupage);
  return <>
    <div className="gd-actions">
      <button type="button" className="gd-decouper" disabled={d.enCours !== null} title={`${LIBELLE_DECOUPAGE} (${RACCOURCI_DECOUPAGE})`} aria-keyshortcuts={RACCOURCI_DECOUPAGE}
        onClick={() => void d.decouper()} data-gd-decouper={zone.id}><IconeTabler nom="scissors" /> Découper</button>
      {children}
    </div>
    {avis}
    <DecoupageZone d={d} zone={zone} {...decoupage} />
  </>;
}

/** GDE-L12d r1 : retour à la page d'origine, pour l'avis du volet et l'en-tête du dialogue. */
const retourDe = (d: DiagrammeOuvert) => ({ libelle: d.retour === "portfolio" ? MA.retourPortfolio : MA.retourEtude, cle: d.retour ?? "etude",
  revenir: () => revenirDiagrammeAdresse(d.retour) });

/** GDE-L12d : état du diagramme de l'adresse, et retour à la page d'origine (étude ou Portfolio). */
function DiagrammeAdresseAvis({ d, s, voirEpoque }: { d: DiagrammeOuvert; s: SituationDiagrammeAdresse; voirEpoque(): void }) {
  const r = retourDe(d);
  return <div className="gd-diagramme-adresse" data-gd-diagramme-adresse={s.etat === "indisponible" ? s.motif : s.etat}>
    {(s.etat === "lecture" || s.etat === "verifier") && <p role="status">{MA.lecture}</p>}
    {s.etat === "indisponible" && <p role="alert" className="gd-alerte"><IconeTabler nom="alert-triangle" /> {MA[s.motif]}</p>}
    {s.etat === "indisponible" && s.motif === "zone" && <button type="button" onClick={voirEpoque} data-gd-voir-epoque>
      <IconeTabler nom="history" /> {MESSAGES_EPOQUE.voir}
    </button>}
    {d.retour && <button type="button" onClick={r.revenir} data-gd-retour={d.retour}>
      <IconeTabler nom="arrow-left" /> {r.libelle}
    </button>}
  </div>;
}

interface ReponseCalcul { readonly refus: string | null }

/** Attente puis réponse d'un calcul, sous le bouton qui l'a demandé : au téléphone, le haut du panneau est hors de l'écran. */
function AvisCalcul({ enCours, reponse, onVoir }: { enCours: boolean; reponse: ReponseCalcul | null; onVoir?(): void }) {
  if (enCours) return <p role="status" data-gd-calcul="en-cours">Calcul en cours…</p>;
  if (!reponse) return null;
  return reponse.refus ? <p role="alert" className="gd-alerte" data-gd-calcul="refus">{reponse.refus}</p>
    : <p role="status" data-gd-calcul="fait"><span>Nouveau résultat ajouté en tête des analyses.</span>{onVoir && <> <button type="button" onClick={onVoir}>Voir les analyses</button></>}</p>;
}

function Analyse({ a, zones, zonesLimitees, enCours, reponse, onRecalculer }: { a: AnalyseRecue; zones: ZoneRecue[]; zonesLimitees: boolean; enCours: boolean; reponse: ReponseCalcul | null; onRecalculer(): void }) {
  const r = a.resultat;
  const pct = (x: number | null) => (x === null ? "—" : `${formatNombre(x * 100, 1)} %`);
  return (
    <article className="gd-analyse" data-gd-analyse={a.id} data-a-recalculer={a.aRecalculer ? "" : undefined}>
      <h4 translate="no">{`${zones.find((z) => z.id === a.zoneId)?.nom ?? (zonesLimitees ? "Zone hors de la liste" : "Zone archivée")} × ${r.couche.titre}`}</h4>
      <p className="gd-discret">{`Calculée le ${heureSuisse(a.creeLe)} (heure suisse) · méthode ${a.versionMethode} · zone révision ${a.zoneRevision}`}</p>
      <p translate="no" className="gd-discret">{`Version : ${r.version.libelle}`}</p>
      {a.aRecalculer && <div role="status" className="gd-alerte"><p>À recalculer :</p><ul>{a.motifsRecalcul.map((m) => <li key={m}>{m}</li>)}</ul><button type="button" disabled={enCours} onClick={onRecalculer} data-gd-recalculer>Recalculer (nouveau résultat)</button>
        <AvisCalcul enCours={enCours} reponse={reponse} /></div>}
      <p>{`Superficie de la zone : ${libelleSurface(r.aireZoneM2)} · ${accord(r.unitesIntersectees, "unité intersectée", "unités intersectées")}`}</p>
      {r.aireHorsCouvertureM2 === null && <p className="gd-alerte" data-gd-couverture="non-evaluee">Hors de la couverture de la couche : non évalué. Le calcul dépasse le délai accordé ; réduisez la zone ou choisissez une couche moins détaillée.</p>}
      {r.aireHorsCouvertureM2 !== null && r.aireHorsCouvertureM2 > 1 && <p className="gd-alerte">{`Hors de la couverture de la couche : ${libelleSurface(r.aireHorsCouvertureM2)}`}</p>}
      {(r.aireSuperposeeM2 ?? 0) > 1 && <p className="gd-discret">{`Unités superposées sur ${libelleSurface(r.aireSuperposeeM2!)} : cette surface ne compte qu'une fois dans la couverture.`}</p>}
      {r.unites.length > 0 && <div className="gd-defilement"><table><thead><tr><th scope="col">Unité</th><th scope="col">Intersection</th><th scope="col">Part de la zone</th><th scope="col">Part de l'unité</th></tr></thead>
        <tbody>{r.unites.slice(0, 100).map((u) => <tr key={u.code}><td translate="no">{u.nom ?? u.code}</td><td>{libelleSurface(u.aireIntersectionM2)}</td><td>{pct(u.partDeLaZone)}</td><td>{pct(u.partDeLUnite)}</td></tr>)}</tbody></table></div>}
      <p className="gd-discret">{r.limites}</p>
    </article>
  );
}

export function Import(p: { onCoucheImportee(coucheId: string): void }) {
  const [imports, setImports] = useState<ImportRecu[]>([]);
  const [courant, setCourant] = useState<ImportRecu | null>(null);
  const [titre, setTitre] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const charger = () => { api.imports().then((r) => setImports(r.imports)).catch((e) => setErreur(message(e))); };
  useEffect(charger, []);
  const fichier = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!envoi && (courant?.etat === "annule" || courant?.etat === "confirme")) fichier.current?.focus();
  }, [courant, envoi]);
  async function terminerImport(confirmer: boolean) {
    if (!courant || envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const r = confirmer ? await api.confirmerImport(courant.id, titre.trim()) : await api.annulerImport(courant.id);
      setCourant(r);
      charger();
      if (confirmer && r.coucheId) p.onCoucheImportee(r.coucheId);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setEnvoi(false);
    }
  }
  const deposer = async (fichier: File) => {
    setErreur(null); setCourant(null);
    if (fichier.size > 5 * 1024 * 1024) return setErreur(`Fichier de ${formatNombre(fichier.size / 1048576, 1)} Mo : 5 Mo au plus.`);
    setEnvoi(true);
    try {
      const r = await api.deposer(nouvelIdDemande(), fichier.name, await fichier.text());
      setCourant(r);
      setTitre(fichier.name.replace(/\.(geo)?json$/i, ""));
      charger();
    } catch (e) { setErreur(message(e)); } finally { setEnvoi(false); }
  };
  return (
    <div data-gd-import>
      <p>Import personnel : fichier GeoJSON en WGS 84 (longitude puis latitude), 5 Mo, 5 000 objets et 200 000 sommets au plus. Un fichier projeté ou dans un autre système est refusé, jamais converti à l'aveugle.</p>
      <p className="gd-discret"><span>Pour dire la précision de chaque objet, donnez-lui la propriété</span>{" "}<code translate="no">precision_position</code>{" ("}<span translate="no">exacte, adresse, programme, commune</span>{")."}</p>
      <label className="gd-champ"><span className="gd-case"><IconeTabler nom="file-upload" />Fichier GeoJSON</span><input ref={fichier} type="file" accept=".geojson,.json,application/geo+json,application/json" disabled={envoi} onChange={(e) => { const f = e.target.files?.[0]; if (f) void deposer(f); e.target.value = ""; }} data-gd-fichier /></label>
      {envoi && <p role="status">{courant ? "Traitement de la demande…" : "Réception et validation du fichier…"}</p>}
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {courant && <RapportVue imp={courant} />}
      {courant?.etat === "valide" && (
        <form className="gd-formulaire" onSubmit={e => { e.preventDefault(); void terminerImport(true); }}>
          <label className="gd-champ">Titre de la couche<input value={titre} disabled={envoi} onChange={e => setTitre(e.target.value)} maxLength={120} required data-gd-titre-import /></label>
          <button type="submit" disabled={envoi || !titre.trim()} data-gd-confirmer-import>Confirmer l'import (couche privée)</button>
          <button type="button" disabled={envoi} onClick={() => void terminerImport(false)}>Annuler l'import</button>
        </form>
      )}
      {courant?.etat === "confirme" && <p role="status" className="gd-succes">Couche privée créée et ajoutée à la carte.</p>}
      <h3>Imports récents</h3>
      {imports.length === 0 && <p className="gd-etat">Aucun import.</p>}
      <ul className="gd-liste">{imports.map((i) => <li key={i.id} className="gd-carte-couche"><span translate="no">{i.nomFichier}</span>{` — ${({ valide: "validé, à confirmer", rejete: "rejeté", confirme: "confirmé", annule: "annulé", expire: "expiré" })[i.etat]}`}</li>)}</ul>
    </div>
  );
}

function RapportVue({ imp }: { imp: ImportRecu }) {
  const r: RapportImport = imp.rapport;
  return (
    <section className="gd-formulaire" data-gd-rapport={imp.etat}>
      <h3>{imp.etat === "rejete" ? "Fichier refusé : rien n'a été publié" : "Aperçu du fichier"}</h3>
      <p className="gd-qualification"><span translate="no">{imp.nomFichier}</span>{" "}{imp.taille} <span>octets</span></p>
      <p className="gd-case"><IconeTabler nom="map-pin" />Repère attendu</p>
      <p>WGS 84, longitude puis latitude</p>
      {imp.etat === "valide" && <p role="status">Fichier validé par le serveur. Confirmation requise.</p>}
      {imp.etat === "annule" && <p role="status">Import annulé.</p>}
      <p>{`${accord(r.objets, "objet")} · ${accord(r.sommets, "sommet")}`}</p>
      <p><span>Types de géométrie</span>{" "}{Object.keys(r.types).length
        ? <span translate="no">{Object.entries(r.types).map(([type, nombre]) => `${type} (${nombre})`).join(", ")}</span>
        : <span>non évaluée</span>}</p>
      {!r.emprise && <p><span>Emprise</span>{" "}<span>non évaluée</span></p>}
      {r.emprise && <p className="gd-discret">{`Emprise : lon ${r.emprise[0]} à ${r.emprise[2]} · lat ${r.emprise[1]} à ${r.emprise[3]}`}</p>}
      {r.proprietes.length > 0 && <p className="gd-discret" translate="no">{r.proprietes.join(", ")}</p>}
      {r.diagnostics.length > 0 && <ul>{r.diagnostics.map((d, i) => <li key={i} className={d.niveau === "erreur" ? "gd-alerte" : "gd-discret"}>{`${d.niveau === "erreur" ? "Erreur" : "Avertissement"}${d.objet !== undefined ? ` (objet ${d.objet + 1})` : ""} : ${d.message}`}</li>)}</ul>}
    </section>
  );
}

export function Export(p: { composition: Composition; zone: ZoneRecue | null; couches: ReadonlyMap<string, CoucheRecue>; fond: Fond | undefined; carte: CarteRecue | null; enregistree: boolean; analyses: string[]; onExporter(analyseIds: string[]): Promise<ExportRecu> }) {
  const [resultat, setResultat] = useState<ExportRecu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [inclure, setInclure] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  if (!p.carte) return <><p className="gd-etat">Enregistrez d'abord la carte : l'export porte sur une composition enregistrée et figée.</p><FabricationLien /><EchangeVectoriel composition={p.composition} couches={p.couches} /></>;
  if (!p.enregistree) return <><p className="gd-etat">Des modifications ne sont pas enregistrées : enregistrez-les pour exporter exactement ce que vous voyez.</p><FabricationLien /><EchangeVectoriel composition={p.composition} couches={p.couches} disponibilite={p.carte.disponibilite} /></>;
  return (
    <div data-gd-export>
      <p>Image PNG de la carte (légende, échelle, attributions) et fiche de sources HTML. Les droits de chaque couche et du fond sont vérifiés par le serveur avant tout export.</p>
      <SourcesCarte carte={p.carte} fond={p.fond} couches={p.couches} />
      {p.analyses.length > 0 && <label className="gd-case"><input type="checkbox" disabled={envoi} checked={inclure} onChange={e => { setInclure(e.target.checked); setResultat(null); }} />Inclure la provenance des analyses dans la fiche</label>}
      <button ref={bouton} type="button" className="gd-action-style" disabled={envoi} onClick={async () => {
        setEnvoi(true); setErreur(null); setResultat(null);
        try { setResultat(await p.onExporter(inclure ? p.analyses : [])); } catch (e) { setErreur(message(e)); } finally { setEnvoi(false); requestAnimationFrame(() => bouton.current?.focus()); }
      }} data-gd-exporter><IconeTabler nom="file-download" />{envoi ? "Export en cours…" : "Exporter la carte"}</button>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {resultat?.etat === "refuse" && (
        <div role="alert" className="gd-alerte" data-gd-export-refuse>
          <p className="gd-case"><IconeTabler nom="alert-triangle" />Export refusé :</p>
          <ul>{resultat.refus.map((r, i) => <li key={i}><span translate={r.titreInterface ? undefined : "no"}>{r.titre}</span>{" — "}<span>{r.motif}</span></li>)}</ul>
          <p>Retirez ou masquez la couche concernée (nouvelle révision de la carte), puis relancez l'export.</p>
        </div>
      )}
      {resultat?.etat === "autorise" && (
        <div role="status" className="gd-succes" data-gd-export-ok>
          <p>{`Export autorisé (révision ${resultat.carteRevision}) : image téléchargée.`}</p>
          {resultat.fiche && <a className="gd-action-style" href={resultat.fiche} download><IconeTabler nom="file-description" />Télécharger la fiche de sources</a>}
          <p className="gd-discret" translate="no">{resultat.attributions.join(", ")}</p>
          <SourcesExportees sources={resultat.sources} />
        </div>
      )}
      <ExportContour composition={p.composition} carte={p.carte} zone={p.zone} couches={p.couches} fond={p.fond} />
      <FabricationLien />
      <EchangeVectoriel composition={p.composition} couches={p.couches} disponibilite={p.carte.disponibilite} />
    </div>
  );
}
