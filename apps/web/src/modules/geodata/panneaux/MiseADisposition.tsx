/**
 * T12-3 · onglet « Mettre à disposition » du panneau Données (maquette v2 visée le 22.12.2026) : jeu de contexte pour
 * Studio 05. Gabarit, bornage, couches avec leur résumé d'une ligne (détail plié), explication d'un dépassement et ses
 * trois gestes, enregistrement à révision attendue (409). Les comptes viennent du serveur et sont relus à chaque
 * changement de bornage ou de filtre ; un compte inconnu est « Non évalué », jamais zéro. Aucune donnée ici : gabarits,
 * jeux et comptes sont lus par l'API.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  coteMaxAuCentre, coucheCandidate, coucheOsmDeId, etatCoucheJeu, gabaritsProposes, JEU_CONTEXTE_PAR_DEFAUT, LIMITES_LECTURE_EMPRISE, preremplirJeu, resumeJeu,
  validerJeu, type CentreContexte, type CompteObjets, type CoucheJeu, type EmpriseContexte, type EtatCoucheJeu, type GabaritContexte, type GesteDepassement,
  type GeometrieSite, type OrigineCentre,
} from "@parcours/geodata-model";
import { calculs, type Calcul } from "../calculs";
import { apiContexte, apiOsm, ErreurGeoData, type AttributionFicheRecue, type JeuContexteRecu, type ResumeJeuContexteRecu, type ZoneCompte, type ZoneJeuRecue, type ZoneRecue } from "../client";
import { AttributionOsm } from "./ContexteOsm";
import type { HabillageBornage } from "../carte/moteur";
import {
  anneauBornage, blocsDesZones, brouillonModifie, centreChoisi, cleCompte, compteDeReponse, etiquetteBornage, filtreSaisi, ICONES_GESTES, libelleBornage, LIBELLES_GESTES,
  nombreFr, planComptes, plafondDuGabarit, plafondReleve, plafondSaisi, refusRelever, resumeBornage, resumeCouche, resumeZone, texteDepassement, texteLimiteCote,
  texteMesureZone, texteResumeJeu, texteZones, tracerZone,
} from "../jeu-contexte-ops";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

const ICONES_GEOMETRIE = { ligne: "road", polygone: "building", point: "world" } as const;

/** Légende de la carte pendant la préparation d'un jeu (maquette v2) : bornage, zones non lues, couche OSM retenue. */
export interface LegendeBornage { readonly zonesNonLues: boolean; readonly osm: boolean }

type Candidate = NonNullable<ReturnType<typeof coucheCandidate>>;

/**
 * Brouillon gardé pendant le dessin d'une zone (GEO-479) : au téléphone, le panneau se ferme pour laisser la carte ;
 * rien de la saisie n'est perdu, et la zone dessinée est choisie au retour.
 */
export interface BrouillonJeu {
  readonly ouvert: { id: string; revision: number } | null; readonly nom: string; readonly gabaritId: string | null; readonly origine: OrigineCentre;
  readonly centre: CentreContexte | null; readonly cote: string; readonly zoneId: string | null; readonly zoneGardee: ZoneGardee | null; readonly reprendre: boolean;
  readonly couches: CoucheJeu[]; readonly reference: unknown; readonly zonesConnues: readonly string[];
}
/** Contour gardé par le jeu enregistré, avec la zone dont il vient. */
type ZoneGardee = ZoneJeuRecue & { readonly zoneId: string | null; readonly jeuId: string; readonly revision: number };
/** Valeur du choix « contour enregistré » quand sa zone n'existe plus. */
const CONTOUR_GARDE = "contour-garde";

/**
 * Carte d'une couche du jeu (résumé d'une ligne, détail plié) : candidate du catalogue, ou couche retenue qui n'est plus
 * candidate (gardée visible avec son motif, décochable). Rendu pur, testé sans navigateur.
 */
export function CarteCoucheJeu(p: {
  readonly candidate: Candidate | null; readonly coucheId: string; readonly couche: CoucheJeu | null; readonly etat: EtatCoucheJeu | null;
  readonly gabarit: GabaritContexte | null; readonly plafondTexte: string | null; readonly filtreOuvert: boolean; readonly lectureZones: boolean;
  /** Jeu borné par une zone : « Réduire le côté » devient « Choisir une autre zone ». */
  readonly parZone?: boolean;
  /** T12-7 : nom gardé à l'enregistrement du jeu, rendu par le serveur pour une couche vraiment retirée seulement. */
  readonly titreRetire?: string | null;
  readonly onBasculer: () => void; readonly onPlafond: (t: string) => void; readonly onFiltre: (f: CoucheJeu["filtre"]) => void;
  readonly onGeste: (g: GesteDepassement) => void; readonly onLireZones: () => void;
}) {
  const { candidate: k, couche: c, etat: e } = p;
  // Une couche qui n'est plus au catalogue garde le nom enregistré avec le jeu si elle est vraiment retirée (T12-7) ;
  // sinon un libellé neutre, jamais d'identifiant brut à l'écran (visa du 22.12.2026).
  const titre = k?.titre ?? (p.titreRetire ? `${p.titreRetire} · retirée du catalogue` : "Couche retirée du catalogue");
  const r = resumeCouche(e);
  const classe = e?.etat === "depassement" ? " gd-jeu-depasse" : c && (!e || e.etat === "non-evaluee") ? " gd-jeu-ne" : "";
  const plafondG = k ? plafondDuGabarit(p.gabarit, k) : null;
  const zones = texteZones(e);
  const osm = coucheOsmDeId(p.coucheId) !== null;
  const plafondInvalide = p.plafondTexte !== null && plafondSaisi(p.plafondTexte) === null;
  return (
    <li className={`gd-carte-couche${classe}`} data-gd-jeu-couche={p.coucheId} data-gd-jeu-etat={!k ? "hors-catalogue" : c ? e?.etat ?? "non-demande" : "non-retenue"}>
      <details>
        <SommairePliable icone={k ? ICONES_GEOMETRIE[k.geometrie] : "alert-triangle"} titre={titre}
          resume={!k ? "Plus proposée : non importée" : c ? `${r.chiffres} · ${r.etat}` : "Non retenue"}
          avant={<input type="checkbox" checked={!!c} onChange={p.onBasculer} onClick={(ev) => ev.stopPropagation()} aria-label={`Retenir la couche « ${titre} »`} />} />
        {!k && c && (
          <p className="gd-alerte" role="note" data-gd-jeu-hors-catalogue>
            <IconeTabler nom="alert-triangle" /> {"Cette couche n'est plus proposée : elle n'est plus consultable et exportable avec vos droits, ou sa version a changé. Elle ne sera pas importée ; décochez-la pour la retirer du jeu."}
          </p>
        )}
        {k && c && (
          <>
            <dl className="gd-jeu-chiffres">
              <dt>Disponibles</dt><dd>{e && e.etat !== "non-evaluee" ? (e.disponibles === null ? `plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}` : nombreFr(e.disponibles)) : "Non évalué"}</dd>
              <dt>Retenus</dt><dd>{e?.etat === "prete" ? nombreFr(e.retenus) : e?.etat === "depassement" ? "aucun" : "Non évalué"}</dd>
              <dt>Plafond du gabarit</dt><dd>{plafondG !== null ? nombreFr(plafondG) : p.gabarit ? "hors gabarit" : "aucun gabarit"}</dd>
              <dt>Limite du serveur</dt><dd>{nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}</dd>
            </dl>
            {e?.etat === "depassement" && (
              <div data-gd-jeu-depassement>
                <div className="gd-alerte" role="alert"><IconeTabler nom="alert-triangle" /> <strong>{texteDepassement(e)}</strong> {"Cette couche ne sera pas importée : aucun objet n'est retiré en silence. Choisissez l'un des trois gestes."}</div>
                <div className="gd-actions">
                  {(["reduire-cote", "filtrer-classe", "relever-plafond"] as const).map((g) => (
                    <button key={g} type="button" disabled={!e.gestes.includes(g)} title={g === "relever-plafond" ? refusRelever(e) ?? undefined : undefined}
                      onClick={() => p.onGeste(g)} data-gd-jeu-geste={g}><IconeTabler nom={ICONES_GESTES[g]} /> {g === "reduire-cote" && p.parZone ? "Choisir une autre zone" : LIBELLES_GESTES[g]}</button>
                  ))}
                </div>
                {refusRelever(e) && <p className="gd-discret">{refusRelever(e)}</p>}
              </div>
            )}
            {zones && osm && (
              <div data-gd-jeu-zones>
                <p className="gd-discret">{"Le nombre d'objets n'est pas connu tant que ces zones ne sont pas lues. Jamais compté comme zéro."}</p>
                <div className="gd-actions"><button type="button" disabled={p.lectureZones} onClick={p.onLireZones} data-gd-jeu-lire-zones><IconeTabler nom="cloud-download" /> Lire les zones</button></div>
              </div>
            )}
            <label className="gd-champ">Plafond retenu
              <input inputMode="numeric" value={p.plafondTexte ?? String(c.plafond)} aria-invalid={plafondInvalide || undefined} onChange={(ev) => p.onPlafond(ev.target.value)} data-gd-jeu-plafond />
            </label>
            {plafondInvalide && <p className="gd-alerte" role="alert">{`Plafond retenu invalide : un nombre entier de 1 à ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}. Le plafond enregistré reste ${nombreFr(c.plafond)}.`}</p>}
            {(p.filtreOuvert || c.filtre) && <FiltreCouche couche={c} proprietes={k.proprietes} onFiltre={p.onFiltre} />}
            <dl className="gd-jeu-chiffres">
              <dt>Version</dt>{k.versionLibelle ? <dd translate="no">{k.versionLibelle}</dd> : <dd>non renseignée</dd>}
              <dt>Droits</dt><dd>consultation et export autorisés</dd>
              {k.attribution && <><dt>Attribution</dt><dd>{k.attribution}</dd></>}
            </dl>
          </>
        )}
      </details>
    </li>
  );
}

export function MiseADisposition(p: {
  /** Site confirmé (SU-3) : l'emplacement du site sert de centre ; sans site, seul le centre de la vue est proposé. */
  site: GeometrieSite | null;
  vue: { lon: number; lat: number };
  sitePriveActif: boolean;
  /** Partage d'un jeu enregistré, fourni par l'application ; absent : rien n'est proposé. */
  partage?: ((contenu: { readonly genre: "jeu"; readonly id: string; readonly nom: string }) => ReactNode) | undefined;
  /** Bornage tracé sur la carte (masqué à l'export) avec son habillage et sa légende ; `null` le retire. */
  /** Zones d'étude du compte (« Mes zones »), et outil Zone de la carte : le dessin libre passe par lui. */
  zones: readonly ZoneRecue[];
  onDessinerZone(): void;
  /** Brouillon gardé par la page pendant le dessin d'une zone. */
  brouillon: { current: BrouillonJeu | null };
  onBornage(anneau: readonly (readonly [number, number])[] | null, habillage?: HabillageBornage, legende?: LegendeBornage | null): void;
}) {
  // Retour du dessin d'une zone : la saisie gardée est reprise telle quelle, une seule fois.
  const [repris] = useState(() => p.brouillon.current);
  const [partageOuvert, setPartageOuvert] = useState(false);
  const [entrees, setEntrees] = useState<unknown[] | null>(null);
  const [gabarits, setGabarits] = useState<GabaritContexte[]>([]);
  const [jeux, setJeux] = useState<ResumeJeuContexteRecu[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refus, setRefus] = useState<readonly string[]>([]);
  const [annonce, setAnnonce] = useState("");
  const [conflit, setConflit] = useState<JeuContexteRecu | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Jeu en cours d'édition (brouillon local) ; `id` / `revision` nuls tant qu'il n'est pas enregistré.
  const [ouvert, setOuvert] = useState<{ id: string; revision: number } | null>(repris?.ouvert ?? null);
  const [nom, setNom] = useState<string>(repris?.nom ?? JEU_CONTEXTE_PAR_DEFAUT.nom);
  const [gabaritId, setGabaritId] = useState<string | null>(repris?.gabaritId ?? null);
  const [origine, setOrigine] = useState<OrigineCentre>(repris?.origine ?? (p.site ? "site" : "vue"));
  const [cote, setCote] = useState(repris?.cote ?? String(JEU_CONTEXTE_PAR_DEFAUT.coteM));
  // Centre figé au choix de l'origine (ou lu du jeu ouvert) : déplacer la carte ne relance aucun compte.
  const [centre, setCentre] = useState<CentreContexte | null>(() => (repris ? repris.centre : centreChoisi(p.site ? "site" : "vue", p.site, p.vue)));
  // GEO-479 · bornage par une zone : zone choisie, contour gardé par le jeu enregistré, et geste de le reprendre.
  const [zoneId, setZoneId] = useState<string | null>(repris?.zoneId ?? null);
  const [zoneGardee, setZoneGardee] = useState<ZoneGardee | null>(repris?.zoneGardee ?? null);
  const [reprendre, setReprendre] = useState(repris?.reprendre ?? false);
  const [couches, setCouches] = useState<CoucheJeu[]>(repris?.couches ?? []);
  const [retirees, setRetirees] = useState<ReadonlyMap<string, string>>(new Map());
  const [plafondsSaisis, setPlafondsSaisis] = useState<Readonly<Record<string, string>>>({});
  const [comptes, setComptes] = useState<ReadonlyMap<string, CompteObjets>>(new Map());
  // Attribution de la fiche OSM rendue avec un compte OSM (coordinateur 22.12.2026 : un nombre tiré d'OSM montre l'attribution).
  const [attributionOsm, setAttributionOsm] = useState<AttributionFicheRecue | null>(null);
  const [filtreOuvert, setFiltreOuvert] = useState<string | null>(null);
  const [bornageOuvert, setBornageOuvert] = useState(repris !== null);
  const [lectureZones, setLectureZones] = useState<string | null>(null);
  const champCote = useRef<HTMLInputElement>(null);
  const champZone = useRef<HTMLSelectElement>(null);

  const instantane = () => ({ nom: nom.trim(), gabaritId, origine, ...(origine === "zone" ? { zoneId, reprendre } : { centre, cote }), couches });
  // Ce qui a été ouvert, créé ou enregistré en dernier : un écart est un brouillon à ne pas perdre sans le dire.
  const reference = useRef<unknown>(repris?.reference ?? null);
  if (reference.current === null) reference.current = instantane();
  const modifie = () => brouillonModifie(reference.current, instantane());
  const abandonAccepte = (texte: string) => !modifie() || window.confirm(texte);

  const relireListes = () => {
    apiContexte.gabarits().then((r) => setGabarits(r.gabarits)).catch(() => setGabarits([]));
    apiContexte.jeux().then((r) => setJeux(r.jeux)).catch(() => setJeux([]));
  };
  useEffect(() => {
    apiContexte.entrees().then(setEntrees).catch((e: unknown) => { setEntrees([]); setErreur(e instanceof Error ? e.message : String(e)); });
    relireListes();
  }, []);

  const candidates = useMemo(() => (entrees ?? []).map(coucheCandidate).filter((c): c is Candidate => c !== null), [entrees]);
  const gabarit = gabarits.find((g) => g.id === gabaritId) ?? null;
  const coteM = Number(cote);
  const parZone = origine === "zone";
  const zonesSurfaciques = useMemo(() => p.zones.filter((z) => z.nature === "zone" && (z.geometrie.type === "Polygon" || z.geometrie.type === "MultiPolygon")), [p.zones]);
  // Le contour enregistré reste tant que la même zone est choisie et qu'on ne le reprend pas.
  const garde = zoneGardee && !reprendre && zoneId === zoneGardee.zoneId ? zoneGardee : null;
  const zoneChoisie = garde ? null : zonesSurfaciques.find((z) => z.id === zoneId) ?? null;
  const contourZone = garde?.contour ?? zoneChoisie?.geometrie ?? null;
  const trace = parZone ? tracerZone(contourZone, gabarit?.coteMaxM ?? null) : null;
  const bornage = trace ?? anneauBornage(centre, coteM, gabarit?.coteMaxM ?? null);
  const mesureZone = trace?.mesure ?? null;
  const zoneCompte: ZoneCompte = !parZone ? null : garde ? { jeu: garde.jeuId } : zoneChoisie ? { zone: zoneChoisie.id } : null;
  const cleContour = !parZone ? null : garde ? `jeu:${garde.jeuId}:${garde.revision}` : zoneChoisie ? `zone:${zoneChoisie.id}:${zoneChoisie.revision}` : null;
  const emprise = "emprise" in bornage ? bornage.emprise : null;
  const cleEmprise = emprise ? emprise.join(",") : "";

  // Comptes (r1, P1) : une requête par couche voulue sans compte ni requête en vol ; une réponse ne relance ni n'annule
  // rien ; seules les requêtes devenues inutiles (bornage, filtre ou couche changés) sont annulées.
  const comptesLus = useRef(comptes);
  comptesLus.current = comptes;
  const enVol = useRef(new Map<string, Calcul<Awaited<ReturnType<typeof apiContexte.compte>>>>());
  const [relance, setRelance] = useState(0);
  const cleCouches = JSON.stringify(couches.map((c) => [c.coucheId, c.versionId, c.filtre]));
  useEffect(() => {
    const voulues = new Map<string, CoucheJeu>(emprise ? couches.map((c) => [cleCompte(c, emprise, cleContour), c]) : []);
    const plan = planComptes(voulues, (k) => comptesLus.current.has(k), new Set(enVol.current.keys()));
    for (const k of plan.annuler) { enVol.current.get(k)?.annuler(); enVol.current.delete(k); }
    if (!emprise || !plan.lancer.length) return;
    const minuterie = window.setTimeout(() => {
      for (const [k, c] of plan.lancer) {
        if (enVol.current.has(k) || comptesLus.current.has(k)) continue;
        const calcul = calculs.lancer(`compte.${k}`, (signal) => apiContexte.compte(c.coucheId, c.versionId, emprise, c.filtre, signal, zoneCompte), { classe: "fond" });
        enVol.current.set(k, calcul);
        void calcul.issue.then((i) => {
          if (enVol.current.get(k) === calcul) enVol.current.delete(k);
          if (i.etat === "ecartee") return;
          if (i.etat === "ok" && i.valeur.attributionOsm) setAttributionOsm(i.valeur.attributionOsm);
          const compte = compteDeReponse(i.etat === "ok" ? { ok: true, compte: i.valeur } : { ok: false, statut: i.erreur instanceof ErreurGeoData ? i.erreur.statut : 0 });
          setComptes((m) => new Map(m).set(k, compte));
        });
      }
    }, 400);
    return () => window.clearTimeout(minuterie);
  }, [cleEmprise, cleContour, cleCouches, relance]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const c of enVol.current.values()) c.annuler(); enVol.current.clear(); }, []);

  const etatDe = (c: CoucheJeu): EtatCoucheJeu | null => {
    const compte = emprise ? comptes.get(cleCompte(c, emprise, cleContour)) : undefined;
    return compte ? etatCoucheJeu(c, compte) : null;
  };
  const etats = couches.map(etatDe);
  const resume = resumeJeu(etats.filter((e): e is EtatCoucheJeu => e !== null));
  const nonDemandes = etats.filter((e) => e === null).length;
  const resumeCouches = texteResumeJeu({ ...resume, nonEvaluees: resume.nonEvaluees + nonDemandes });
  const zonesNonLues: EmpriseContexte[] = etats.flatMap((e) => (e?.etat === "non-evaluee" && e.zones ? [...e.zones] : []));
  const cleZones = JSON.stringify(zonesNonLues);
  const osmRetenue = couches.some((c) => coucheOsmDeId(c.coucheId) !== null);

  // Tracé du bornage sur la carte (étiquette, zones non lues, légende), retiré à la fermeture de l'onglet.
  useEffect(() => {
    if (!("anneau" in bornage)) return p.onBornage(null, undefined, null);
    p.onBornage(bornage.anneau, trace && "anneau" in trace
      ? { etiquette: garde?.nom ?? zoneChoisie?.nom ?? "Contour enregistré", zonesNonLues, anneaux: trace.anneaux, coin: trace.coin }
      : { etiquette: etiquetteBornage(coteM), zonesNonLues }, { zonesNonLues: zonesNonLues.length > 0, osm: osmRetenue });
  }, [cleEmprise, cleContour, cleZones, osmRetenue]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => p.onBornage(null, undefined, null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const majCouche = (id: string, f: (c: CoucheJeu) => CoucheJeu) => setCouches((cs) => cs.map((c) => (c.coucheId === id ? f(c) : c)));
  const basculer = (k: Candidate | null, coucheId: string) => setCouches((cs) => cs.some((c) => c.coucheId === coucheId)
    ? cs.filter((c) => c.coucheId !== coucheId)
    : k ? [...cs, { coucheId: k.coucheId, versionId: k.versionId, plafond: LIMITES_LECTURE_EMPRISE.objetsMax, filtre: null }] : cs);

  function choisirGabarit(id: string) {
    const g = gabarits.find((x) => x.id === id) ?? null;
    setGabaritId(g?.id ?? null);
    if (!g) return;
    const r = preremplirJeu(g, entrees ?? [], centre ?? { repere: "geographic", longitude: p.vue.lon, latitude: p.vue.lat }, origine);
    // Un jeu borné par une zone garde sa zone : seul le côté maximal du gabarit s'applique.
    setCouches(r.jeu.couches); setPlafondsSaisis({});
    setCote(String(r.jeu.coteM));
    if (!ouvert) setNom(g.nom);
    setAnnonce(r.critereSansCouche.length
      ? `Gabarit appliqué ; aucune couche du catalogue pour : ${r.critereSansCouche.map((x) => x.replace("|", ", ")).join(" ; ")}.`
      : "Gabarit appliqué.");
  }

  function charger(j: JeuContexteRecu) {
    setOuvert({ id: j.id, revision: j.revision });
    setZoneId(j.zoneId); setReprendre(false); setZoneGardee(zoneDuJeu(j));
    setNom(j.nom); setGabaritId(j.gabaritId); setOrigine(j.origineCentre); setCentre(j.centre); setCote(String(j.coteM)); setCouches(j.couches);
    setRetirees(new Map((j.couchesRetirees ?? []).map((r) => [r.coucheId, r.titreEnregistre])));
    setPlafondsSaisis({}); setConflit(null); setRefus([]); setErreur(j.motifCentre ? libelleBornage(j.motifCentre) : null);
    reference.current = { nom: j.nom.trim(), gabaritId: j.gabaritId, origine: j.origineCentre,
      ...(j.origineCentre === "zone" ? { zoneId: j.zoneId, reprendre: false } : { centre: j.centre, cote: String(j.coteM) }), couches: j.couches };
  }
  function nouveau() {
    setOuvert(null); setZoneGardee(null); setReprendre(false);
    // Une zone supprimée ne sert qu'au jeu qui en garde le contour.
    const zone = zonesSurfaciques.some((z) => z.id === zoneId) ? zoneId : null;
    setZoneId(zone);
    setNom(JEU_CONTEXTE_PAR_DEFAUT.nom); setGabaritId(null); setCouches([]); setRetirees(new Map()); setPlafondsSaisis({}); setConflit(null); setErreur(null); setRefus([]);
    reference.current = { nom: JEU_CONTEXTE_PAR_DEFAUT.nom, gabaritId: null, origine, ...(origine === "zone" ? { zoneId: zone, reprendre: false } : { centre, cote }), couches: [] };
  }
  async function ouvrir(id: string) {
    if (!abandonAccepte("Le jeu en cours a des changements non enregistrés. Les abandonner pour ouvrir un autre jeu ?")) return;
    if (!id) return nouveau();
    try { charger(await apiContexte.jeu(id)); } catch (e) { setErreur(e instanceof Error ? e.message : String(e)); }
  }
  function rechargerConflit(j: JeuContexteRecu) {
    if (!abandonAccepte("Recharger le jeu enregistré abandonne vos changements non enregistrés. Continuer ?")) return;
    charger(j);
    setAnnonce("Jeu rechargé : vos changements non enregistrés ont été abandonnés.");
  }

  async function enregistrer() {
    // Pour une zone, centre et côté sont ceux du rectangle qui l'entoure ; le serveur les mesure lui-même.
    const centreEnvoye = parZone ? mesureZone?.centre ?? null : centre;
    if (!centreEnvoye) return setErreur(libelleBornage(parZone ? "zone-absente" : "centre-invalide"));
    const corps = { nom: nom.trim(), gabaritId, centre: centreEnvoye, origineCentre: origine, coteM: parZone ? Math.ceil(mesureZone!.coteM) : coteM, zoneId: parZone ? zoneId : null, couches };
    const v = validerJeu(corps, gabarit, ouvert === null, parZone ? emprise : null);
    if (!v.ok) { setErreur(null); return setRefus(v.motifs); }
    setEnCours(true); setErreur(null); setRefus([]); setConflit(null);
    try {
      const j = ouvert ? await apiContexte.enregistrerJeu(ouvert.id, { ...corps, revisionAttendue: ouvert.revision, ...(parZone && reprendre ? { reprendreContour: true } : {}) }) : await apiContexte.creerJeu(corps);
      setOuvert({ id: j.id, revision: j.revision });
      setZoneId(j.zoneId); setReprendre(false); setZoneGardee(zoneDuJeu(j)); p.brouillon.current = null;
      reference.current = { ...instantane(), ...(parZone ? { zoneId: j.zoneId, reprendre: false } : {}) };
      setAnnonce(`Jeu « ${j.nom} » enregistré : Studio 05 peut l'importer.`);
      relireListes();
    } catch (e) {
      if (e instanceof ErreurGeoData && e.statut === 409 && e.corps["jeu"]) setConflit(e.corps["jeu"] as JeuContexteRecu);
      else if (e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"])) setRefus(e.corps["motifs"] as string[]);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally { setEnCours(false); }
  }
  async function supprimer() {
    if (!ouvert) return;
    if (!window.confirm(`Supprimer le jeu « ${nom} » ? Son bornage et ses couches sont effacés ; Studio 05 ne pourra plus l'importer.`)) return;
    try { await apiContexte.supprimerJeu(ouvert.id); setAnnonce(`Jeu « ${nom} » supprimé.`); nouveau(); relireListes(); }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)); }
  }

  const recentrer = (o: OrigineCentre) => { setOrigine(o); if (o !== "zone") setCentre(centreChoisi(o, p.site, p.vue)); };
  // « Dessiner une zone » : l'outil Zone de la carte ; la zone enregistrée ensuite est choisie ici.
  const [attente, setAttente] = useState<readonly string[] | null>(repris?.zonesConnues ?? null);
  function dessinerZone() {
    const zonesConnues = p.zones.map((z) => z.id);
    p.brouillon.current = { ouvert, nom, gabaritId, origine, centre, cote, zoneId, zoneGardee, reprendre, couches, reference: reference.current, zonesConnues };
    setAttente(zonesConnues);
    p.onDessinerZone();
  }
  useEffect(() => { p.brouillon.current = null; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const nouvelle = attente ? zonesSurfaciques.find((z) => !attente.includes(z.id)) : null;
    if (!nouvelle) return;
    setAttente(null); p.brouillon.current = null;
    setOrigine("zone"); setZoneId(nouvelle.id); setReprendre(false);
    setAnnonce("Zone dessinée choisie : enregistrez le jeu pour garder son contour.");
  }, [zonesSurfaciques, attente]); // eslint-disable-line react-hooks/exhaustive-deps
  const geste = (c: CoucheJeu, e: Extract<EtatCoucheJeu, { etat: "depassement" }>, g: GesteDepassement) => {
    if (g === "reduire-cote") { setBornageOuvert(true); window.setTimeout(() => (parZone ? champZone : champCote).current?.focus(), 0); }
    else if (g === "filtrer-classe") setFiltreOuvert(c.coucheId);
    else { const n = plafondReleve(e); if (n !== null) { majCouche(c.coucheId, (x) => ({ ...x, plafond: n })); setPlafondsSaisis((m) => { const r = { ...m }; delete r[c.coucheId]; return r; }); } }
  };
  const saisirPlafond = (c: CoucheJeu, t: string) => {
    setPlafondsSaisis((m) => ({ ...m, [c.coucheId]: t }));
    const n = plafondSaisi(t);
    if (n !== null) majCouche(c.coucheId, (x) => ({ ...x, plafond: n }));
  };
  // « Lire les zones » (geste de l'utilisateur seulement, jamais relancé seul) : blocs entiers de la grille publique qui
  // contiennent les zones non lues — ni le bornage ni le centre ne partent ; puis recompte de la couche. Quota épuisé ou
  // refus du fournisseur : la couche reste « Non évalué » avec son motif.
  async function lireZones(c: CoucheJeu, e: EtatCoucheJeu | null) {
    const osm = coucheOsmDeId(c.coucheId);
    if (!osm || !emprise || e?.etat !== "non-evaluee" || !e.zones?.length) return;
    setLectureZones(c.coucheId);
    try {
      const motifs = new Set<string>();
      for (const bloc of blocsDesZones(e.zones)) {
        const l = await apiOsm.mailles(osm, bloc, "bloc");
        for (const m of l.mailles) if (m.etat !== "lue" && m.motif) motifs.add(m.motif);
      }
      setAnnonce(motifs.size ? `Zones encore non évaluées : ${[...motifs].join(" ")}` : "Zones lues : la couche est recomptée.");
    } catch (err) { setErreur(err instanceof Error ? err.message : String(err)); }
    finally {
      setLectureZones(null);
      setComptes((m) => { const r = new Map(m); r.delete(cleCompte(c, emprise, cleContour)); return r; });
      setRelance((n) => n + 1);
    }
  }

  const coteMax = centre ? coteMaxAuCentre(centre.latitude) : null;
  const gabaritsAffiches = gabarits.filter((g) => g.etat === "actif" || g.id === gabaritId);
  const pretes = resume.pretes;
  const horsCatalogue = entrees === null ? [] : couches.filter((c) => !candidates.some((k) => k.coucheId === c.coucheId));
  const carte = (k: Candidate | null, coucheId: string) => {
    const c = couches.find((x) => x.coucheId === coucheId) ?? null;
    const e = c ? etatDe(c) : null;
    return (
      <CarteCoucheJeu key={coucheId} candidate={k} coucheId={coucheId} couche={c} etat={e} gabarit={gabarit} plafondTexte={plafondsSaisis[coucheId] ?? null}
        titreRetire={k ? null : retirees.get(coucheId) ?? null}
        parZone={parZone} filtreOuvert={filtreOuvert === coucheId} lectureZones={lectureZones === coucheId} onBasculer={() => basculer(k, coucheId)}
        onPlafond={(t) => c && saisirPlafond(c, t)} onFiltre={(f) => majCouche(coucheId, (x) => ({ ...x, filtre: f }))}
        onGeste={(g) => c && e?.etat === "depassement" && geste(c, e, g)} onLireZones={() => c && void lireZones(c, e)} />
    );
  };

  return (
    <div className="gd-jeu-contexte" data-gd-jeu-contexte>
      <h3><IconeTabler nom="file-import" /> Jeu de contexte pour Studio 05</h3>
      <p role="status" aria-live="polite" className="gd-discret">{annonce}</p>
      {erreur && <p className="gd-alerte" role="alert">{erreur}</p>}
      {refus.length > 0 && (
        <div className="gd-alerte" role="alert" data-gd-jeu-refus>
          <p><strong>Jeu non enregistré :</strong></p>
          <ul>{refus.map((m) => <li key={m}>{libelleBornage(m)}</li>)}</ul>
        </div>
      )}
      {conflit && (
        <div className="gd-alerte" role="alert" data-gd-jeu-conflit>
          <p><IconeTabler nom="alert-triangle" /> <strong>Le jeu a été modifié ailleurs depuis son ouverture.</strong></p>
          <div className="gd-actions"><button type="button" onClick={() => rechargerConflit(conflit)}><IconeTabler nom="rotate-clockwise" /> Recharger le jeu enregistré</button></div>
        </div>
      )}

      <div className="gd-jeu-rangee">
        <label className="gd-champ">Jeu
          <select value={ouvert?.id ?? ""} onChange={(e) => void ouvrir(e.target.value)} data-gd-jeu-choix>
            <option value="">Nouveau jeu</option>
            {jeux.map((j) => <option key={j.id} value={j.id}>{j.nom}</option>)}
          </select>
        </label>
        <label className="gd-champ">Nom<input value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} data-gd-jeu-nom /></label>
      </div>

      <details className="gd-rubrique" data-gd-jeu-gabarit>
        <SommairePliable icone="template" titre="Gabarit" resume={gabarit ? `${gabarit.nom} · côté ${nombreFr(gabarit.coteDefautM)} m` : "Aucun gabarit (jeu libre)"} />
        <label className="gd-champ">Gabarit de l'administrateur
          <select value={gabaritId ?? ""} onChange={(e) => (e.target.value ? choisirGabarit(e.target.value) : setGabaritId(null))}>
            <option value="">Aucun gabarit (jeu libre)</option>
            {gabaritsAffiches.map((g) => <option key={g.id} value={g.id}>{`${g.nom} · côté ${nombreFr(g.coteDefautM)} m${g.etat === "archive" ? " · archivé" : ""}`}</option>)}
          </select>
        </label>
        <p className="gd-discret">{gabaritsProposes(gabarits).length
          ? "Le gabarit préremplit les couches, le côté et les plafonds. Vous pouvez ensuite les modifier sous les limites du serveur."
          : "Aucun gabarit actif : l'administrateur GeoData les crée dans le menu GeoData, rubrique Administration GeoData."}</p>
      </details>

      <details className="gd-rubrique" open={bornageOuvert} onToggle={(e) => setBornageOuvert(e.currentTarget.open)} data-gd-jeu-bornage>
        <SommairePliable icone="border-outer" titre="Bornage" resume={!("emprise" in bornage) ? libelleBornage(bornage.motif)
          : mesureZone ? <>{(garde?.nom ?? zoneChoisie?.nom) ? <span translate="no">{garde?.nom ?? zoneChoisie?.nom}</span> : "Contour enregistré"}{" · "}<span>{resumeZone(mesureZone)}</span></>
          : resumeBornage(origine === "site" ? "site" : "vue", coteM)} />
        <div className="gd-jeu-rangee">
          <label className="gd-champ">Borner par
            <select value={origine} data-gd-jeu-origine onChange={(e) => recentrer(e.target.value as OrigineCentre)}>
              <option value="site" disabled={!p.site}>{p.site ? "Emplacement du site" : "Emplacement du site · aucun site confirmé"}</option>
              <option value="vue">Centre de la vue</option>
              <option value="zone">Une de mes zones</option>
            </select>
          </label>
          {parZone ? <label className="gd-champ">Zone
            <select ref={champZone} value={garde && garde.etat === "absente" ? CONTOUR_GARDE : zoneId ?? ""} data-gd-jeu-zone
              onChange={(e) => { const v = e.target.value; setReprendre(false); setZoneId(v === CONTOUR_GARDE ? zoneGardee!.zoneId : v || null); }}>
              {!(garde && garde.etat === "absente") && <option value="">Aucune zone choisie</option>}
              {zoneGardee?.etat === "absente" && <option value={CONTOUR_GARDE}>Contour enregistré (zone supprimée)</option>}
              {zonesSurfaciques.map((z) => <option key={z.id} value={z.id} translate="no">{z.nom}</option>)}
            </select>
          </label> : <label className="gd-champ">Côté (m)<input ref={champCote} type="number" min={1} step={10} inputMode="numeric" value={cote} onChange={(e) => setCote(e.target.value)} data-gd-jeu-cote /></label>}
        </div>
        {parZone ? <>
          <div className="gd-actions"><button type="button" onClick={dessinerZone} data-gd-jeu-dessiner-zone><IconeTabler nom="pencil" /> Dessiner une zone</button></div>
          {attente && <p className="gd-discret" role="status">{"Dessinez la zone sur la carte et enregistrez-la : elle sera choisie ici."}</p>}
          {!zonesSurfaciques.length && !garde && <p className="gd-discret">{"Aucune zone enregistrée : dessinez-en une."}</p>}
          {mesureZone && ("motif" in bornage
            ? <div className="gd-alerte" role="alert" data-gd-jeu-zone-refus><p>{libelleBornage(bornage.motif)}</p><p>{texteMesureZone(mesureZone)}</p></div>
            : <p className="gd-discret" data-gd-jeu-zone-mesure>{texteMesureZone(mesureZone)}</p>)}
          {garde?.etat === "changee" && <div className="gd-alerte" role="note" data-gd-jeu-zone-changee>
            <p><IconeTabler nom="alert-triangle" /> {"La zone a changé depuis l'enregistrement. Le jeu garde le contour enregistré."}</p>
            <div className="gd-actions"><button type="button" onClick={() => setReprendre(true)} data-gd-jeu-zone-reprendre><IconeTabler nom="rotate-clockwise" /> Reprendre le contour de la zone</button></div>
          </div>}
          {garde?.etat === "absente" && <p className="gd-alerte" role="note" data-gd-jeu-zone-absente><IconeTabler nom="alert-triangle" /> {"La zone n'existe plus. Le jeu garde le contour enregistré."}</p>}
          <p className="gd-discret">{"Un objet qui touche la zone est retenu entier, jamais coupé. Un trou de la zone est exclu."}</p>
          <p className="gd-discret">{"Le contour est copié dans le jeu à l'enregistrement."}</p>
        </> : <>
        <div className="gd-actions"><button type="button" onClick={() => recentrer(origine)} data-gd-jeu-recentrer><IconeTabler nom="focus-centered" /> {origine === "site" ? "Recentrer sur le site" : "Recentrer sur la vue"}</button></div>
        <p className="gd-discret">{coteMax !== null ? texteLimiteCote(coteMax) : "Centre inconnu : la limite du serveur dépend de la latitude."}</p>
        </>}
        {gabarit && <p className="gd-discret">{`Gabarit : côté de ${nombreFr(gabarit.coteMaxM)} m au plus.`}</p>}
        <p className="gd-discret">{"Le bornage est tracé sur la carte et masqué à l'export."}</p>
        {p.sitePriveActif && <p className="gd-discret"><IconeTabler nom="shield-lock" /> {"Site privé actif : le bornage ne quitte pas le serveur ; OpenStreetMap ne reçoit qu'un bloc élargi, jamais la position du site."}</p>}
      </details>

      <details className="gd-rubrique" data-gd-jeu-couches>
        <SommairePliable icone="stack-2" titre="Couches" resume={resumeCouches} />
        {entrees === null && <p className="gd-discret">Lecture du catalogue…</p>}
        {entrees !== null && !candidates.length && <p className="gd-discret">{"Aucune couche ne peut sortir de GeoData : il faut une couche d'objets qualifiée, consultable et exportable."}</p>}
        <ul className="gd-liste">
          {candidates.map((k) => carte(k, k.coucheId))}
          {horsCatalogue.map((c) => carte(null, c.coucheId))}
        </ul>
      </details>
      {attributionOsm && emprise && couches.some((c) => coucheOsmDeId(c.coucheId) !== null && comptes.has(cleCompte(c, emprise, cleContour))) && (
        <div data-gd-jeu-attribution-osm><AttributionOsm attribution={attributionOsm.attribution} liens={attributionOsm.liens} /></div>
      )}

      <div className="gd-actions">
        <button type="button" disabled={enCours || !nom.trim() || !emprise} onClick={() => void enregistrer()} data-gd-jeu-enregistrer>
          <IconeTabler nom="device-floppy" /> Enregistrer le jeu de contexte
        </button>
        {ouvert && <button type="button" onClick={() => void supprimer()} data-gd-jeu-supprimer><IconeTabler nom="trash" /> Supprimer le jeu</button>}
      </div>
      {ouvert && p.partage && (
        <details className="gd-rubrique" open={partageOuvert} onToggle={(e) => setPartageOuvert(e.currentTarget.open)} data-gd-jeu-partager>
          <SommairePliable icone="share" titre="Partager" resume="Le jeu enregistré, en lecture seule" />
          {partageOuvert && p.partage({ genre: "jeu", id: ouvert.id, nom: jeux.find((j) => j.id === ouvert.id)?.nom ?? nom })}
        </details>
      )}
      <p className="gd-discret">{`Studio 05 importera ${pretes > 1 ? `les ${nombreFr(pretes)} couches prêtes` : pretes === 1 ? "la couche prête" : "les couches prêtes"}. Les couches en dépassement ou non évaluées restent visibles avec leur motif et ne sont pas importées.`}</p>
    </div>
  );
}

/** Contour gardé par un jeu lu ou enregistré ; `null` pour un carré. */
const zoneDuJeu = (j: JeuContexteRecu): ZoneGardee | null => (j.zone ? { ...j.zone, zoneId: j.zoneId, jeuId: j.id, revision: j.revision } : null);

function FiltreCouche(p: { couche: CoucheJeu; proprietes: readonly string[]; onFiltre(f: CoucheJeu["filtre"]): void }) {
  const [propriete, setPropriete] = useState(p.couche.filtre?.propriete ?? p.proprietes[0] ?? "");
  const [valeurs, setValeurs] = useState(p.couche.filtre?.valeurs.join("\n") ?? "");
  const f = filtreSaisi(propriete, valeurs);
  return (
    <fieldset className="gd-jeu-filtre" data-gd-jeu-filtre>
      <legend><IconeTabler nom="filter" /> Filtrer par classe</legend>
      {!p.proprietes.length && <p className="gd-discret">Cette couche n'expose aucune propriété : elle ne peut pas être filtrée.</p>}
      {!!p.proprietes.length && (
        <div className="gd-jeu-rangee">
          <label className="gd-champ">Propriété
            <select value={propriete} onChange={(e) => setPropriete(e.target.value)}>{p.proprietes.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </label>
          <label className="gd-champ">Valeurs retenues (une par ligne)<textarea rows={3} value={valeurs} onChange={(e) => setValeurs(e.target.value)} placeholder={"primary\nsecondary"} /></label>
        </div>
      )}
      <div className="gd-actions">
        <button type="button" disabled={f === undefined} onClick={() => p.onFiltre(f ?? null)}><IconeTabler nom="check" /> Appliquer le filtre</button>
        {p.couche.filtre && <button type="button" onClick={() => { setValeurs(""); p.onFiltre(null); }}><IconeTabler nom="trash" /> Retirer le filtre</button>}
      </div>
    </fieldset>
  );
}
