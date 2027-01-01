import { useEffect, useRef, useState } from "react";
import { formatNombre, type Composition } from "@parcours/geodata-model";
import { api, type CarteRecue, type CoucheRecue, type ZoneRecue } from "../client";
import {
  couchesALire, couchesDuDecoupage, demandeDecoupageZone, echecDecoupage, longueurLue, partLue, resumerDecoupage, surfaceLue,
  type EchecDecoupage, type MotifBlocage, type MotifEcart, type ResultatDecoupage,
} from "../etat/decoupage-zone";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

const ECARTS: Record<MotifEcart, string> = {
  masque: "masquée sur la carte", raster: "relief ou image", filtre: "filtrée sur la carte", droits: "droits insuffisants", vide: "aucun objet",
};
const BLOCAGES: Record<MotifBlocage, string> = {
  inconnue: "couche indisponible", version: "version remplacée", repere: "système de coordonnées non pris en charge",
};
const RIEN = "Rien n’a été enregistré.";
const ECHECS: Record<EchecDecoupage, string> = {
  delai: `Délai de calcul dépassé. ${RIEN}`,
  budget: `Trop d’objets dans cette zone pour un seul calcul. ${RIEN}`,
  geometrie: `Cette zone, ou un objet qu’elle rencontre, ne peut pas être découpée. ${RIEN}`,
  indisponible: `La zone, la carte ou une couche n’est plus disponible. ${RIEN}`,
  conflit: `La carte a changé ailleurs. Rouvrez-la avant de découper. ${RIEN}`,
  reseau: "Aucune réponse du serveur. Réessayez : le même calcul n’est jamais enregistré deux fois.",
  refus: `Découpage non évalué. ${RIEN}`,
  panne: `Le calcul a échoué. ${RIEN}`,
};

/** Demande venue du raccourci : consommée une seule fois. */
export interface DemandeDecoupage { readonly zoneId: string }

export interface PropsDecoupage {
  readonly carte: CarteRecue | null;
  readonly enregistree: boolean;
  readonly couches: ReadonlyMap<string, CoucheRecue>;
  readonly demande: DemandeDecoupage | null;
  onDemandeLue(): void;
  onEnregistrer(): void;
  onCouchesLues(couches: CoucheRecue[]): void;
}

interface Fait { readonly resultat: ResultatDecoupage; readonly cle: string; readonly composition: Composition; readonly carte: string; readonly revisionCarte: number; readonly revisionZone: number }

/** « Découper » et son résultat, dans la fiche de la zone (GDE-L02, STU-012). */
export function useDecoupage(zone: ZoneRecue, p: PropsDecoupage) {
  const [ouvert, ouvrir] = useState(false);
  const [enCours, setEnCours] = useState<"lecture" | "calcul" | null>(null);
  const [refus, setRefus] = useState<EchecDecoupage | null>(null);
  const [fait, setFait] = useState<Fait | null>(null);
  const verrou = useRef(false);
  const { carte } = p;
  const cle = carte && p.enregistree ? `${carte.id}:${carte.revision}:${zone.revision}` : null;
  const decouper = async () => {
    ouvrir(true); setRefus(null);
    if (!carte || !cle || zone.geometrieReparee || verrou.current) return;
    verrou.current = true; setEnCours("calcul");
    try {
      // La composition enregistrée fait foi : celle de l'écran peut porter une coloration que le serveur ne connaît pas.
      const lue = await api.carte(carte.id);
      if (lue.revision !== carte.revision) return setRefus("conflit");
      const aLire = couchesALire(lue, p.couches), couches = new Map(p.couches);
      if (aLire.length) {
        setEnCours("lecture");
        const lues = await Promise.all(aLire.map((id) => api.couche(id)));
        for (const c of lues) couches.set(c.id, c);
        p.onCouchesLues(lues); setEnCours("calcul");
      }
      // Une couche qui bloque, ou rien à découper : la liste affichée suffit, un nouvel essai n'y changerait rien.
      const demande = demandeDecoupageZone(zone, lue.composition, couches, { id: lue.id, revision: lue.revision });
      if (!demande) return;
      const { resultat } = await api.decouper(demande);
      setFait({ resultat, cle, composition: lue.composition, carte: lue.nom, revisionCarte: lue.revision, revisionZone: zone.revision });
    } catch (e) { setRefus(echecDecoupage(e)); } finally { verrou.current = false; setEnCours(null); }
  };
  const demandee = p.demande?.zoneId === zone.id;
  useEffect(() => { if (demandee) { p.onDemandeLue(); void decouper(); } }, [demandee]);
  return { ouvert, enCours, refus, fait, decouper, ancien: !!fait && (!!refus || fait.cle !== cle) };
}

export function DecoupageZone({ d, zone, ...p }: PropsDecoupage & { d: ReturnType<typeof useDecoupage>; zone: ZoneRecue }) {
  const section = useRef<HTMLElement>(null);
  // Au téléphone, la fiche de la zone est longue : le résultat demandé vient sous les yeux.
  useEffect(() => { if (d.ouvert) section.current?.scrollIntoView({ block: "nearest" }); }, [d.ouvert, d.enCours]);
  if (!d.ouvert) return null;
  const titre = (id: string) => <span translate="no">{p.couches.get(id)?.titre ?? id}</span>;
  const etats = p.carte ? couchesDuDecoupage(p.carte.composition, p.couches) : [];
  const aLire = p.carte ? couchesALire(p.carte, p.couches).length > 0 : false;
  const bloquees = etats.filter((c) => c.blocage), rien = etats.every((c) => c.ecart || c.blocage);
  return (
    <section ref={section} className="gd-decoupage" aria-label="Découpage des couches" aria-busy={d.enCours !== null} data-gd-decoupage={zone.id}>
      <h4><IconeTabler nom="scissors" /> Découpage des couches</h4>
      <p>Surfaces et longueurs calculées dans la zone. Le cadre du diagramme, lui, cache seulement le dessin.</p>
      {zone.geometrieReparee ? <div className="gd-decoupage-avis" role="alert" data-gd-decoupage-avis="reparee">
        <p>Le contour de cette zone a été réparé à l’enregistrement : créez une nouvelle zone pour découper.</p>
      </div> : !p.enregistree || !p.carte ? <div className="gd-decoupage-avis" role="status" data-gd-decoupage-avis="carte">
        <p>{p.carte ? "Des modifications de la carte ne sont pas enregistrées. Le découpage se rattache à une carte enregistrée." : "Le découpage se rattache à une carte enregistrée."}</p>
        <button type="button" onClick={p.onEnregistrer}><IconeTabler nom="device-floppy" /> Enregistrer la carte</button>
      </div> : aLire ? null : bloquees.length > 0 ? <div className="gd-decoupage-avis" role="alert" data-gd-decoupage-avis="blocage">
        <p>Retirez ces couches de la carte pour découper les autres :</p>
        <ul>{bloquees.map((c) => <li key={c.coucheId}>{titre(c.coucheId)}{" : "}<span>{BLOCAGES[c.blocage!]}</span></li>)}</ul>
      </div> : rien ? <div className="gd-decoupage-avis" role="status" data-gd-decoupage-avis="rien">
        <p>Aucune couche de cette carte ne se découpe.</p>
        <ul>{etats.map((c) => <li key={c.coucheId}>{titre(c.coucheId)}{" : "}<span>{ECARTS[c.ecart!]}</span></li>)}</ul>
      </div> : null}
      {d.enCours && <p role="status" data-gd-decoupage-avis={d.enCours}>{d.enCours === "lecture" ? "Lecture des couches…" : "Calcul en cours…"}</p>}
      {d.refus && <div className="gd-decoupage-avis" role="alert" data-gd-decoupage-avis={d.refus}>
        <p>{ECHECS[d.refus]}</p>
        <button type="button" disabled={d.enCours !== null || !p.enregistree} onClick={() => void d.decouper()}><IconeTabler nom="rotate-clockwise" /> Réessayer</button>
      </div>}
      {d.fait && <Resultat fait={d.fait} ancien={d.ancien} titre={titre} couches={p.couches} />}
    </section>
  );
}

function Resultat({ fait, ancien, titre, couches }: { fait: Fait; ancien: boolean; titre(id: string): React.ReactNode; couches: ReadonlyMap<string, CoucheRecue> }) {
  const r = fait.resultat, etats = couchesDuDecoupage(fait.composition, couches);
  const { lignes, contacts, part } = resumerDecoupage(r, etats.map((c) => c.coucheId));
  const ecartees = etats.filter((c) => !lignes.some((l) => l.coucheId === c.coucheId));
  const mesure = (v: number | null, lire: (v: number) => string) => v === null ? "sans objet" : <span className="gd-decoupage-nombre">{lire(v)}</span>;
  const motifDe = (c: (typeof etats)[number]) => c.ecart ? ECARTS[c.ecart] : c.blocage ? BLOCAGES[c.blocage] : "laissée de côté lors du calcul";
  const qualifiee = (id: string) => couches.get(id)?.version.qualification?.etat === "qualifiee";
  return <div data-gd-decoupage-resultat={ancien ? "ancien" : "actuel"}>
    {ancien && <p className="gd-decoupage-ancien"><IconeTabler nom="alert-triangle" /> <strong>Ancien résultat</strong></p>}
    <p className="gd-discret"><span>Carte</span> <q translate="no">{fait.carte}</q>{", "}<span>{`révision ${fait.revisionCarte}`}</span>{" · "}<span>{`zone révision ${fait.revisionZone}`}</span></p>
    <dl>
      <dt>Surface de la zone</dt><dd data-gd-decoupage-zone>{surfaceLue(r.aireZoneM2)}</dd>
      <dt>Surface couverte</dt><dd data-gd-decoupage-couverte>{r.aireCouverteM2 === null ? "non évaluée" : surfaceLue(r.aireCouverteM2)}</dd>
      <dt>Part couverte</dt><dd data-gd-decoupage-part>{part === null ? "non évaluée" : partLue(part)}</dd>
    </dl>
    {r.aireCouverteM2 === null && <p className="gd-discret">Aucune couche de surfaces parmi les couches découpées.</p>}
    <table>
      <thead><tr><th scope="col">Couche</th><th scope="col">Objets</th><th scope="col">Surface</th><th scope="col">Longueur</th></tr></thead>
      <tbody>{lignes.map((l) => <tr key={l.coucheId} data-gd-decoupage-ligne={l.coucheId}>
        <th scope="row">{titre(l.coucheId)}</th><td>{formatNombre(l.objets, 0)}</td><td>{mesure(l.aireM2, surfaceLue)}</td><td>{mesure(l.longueurM, longueurLue)}</td></tr>)}</tbody>
    </table>
    <p className="gd-discret">Des objets superposés sont comptés chacun dans la colonne Surface, une seule fois dans la surface couverte.</p>
    {contacts > 0 && <p className="gd-discret">{contacts === 1 ? "1 objet touche seulement le bord de la zone : il n’est pas compté." : `${formatNombre(contacts, 0)} objets touchent seulement le bord de la zone : ils ne sont pas comptés.`}</p>}
    {!!r.objetsNonExamines && <p className="gd-alerte">{r.objetsNonExamines === 1 ? "1 objet très étendu (segment de plus de 10°) n’a pas été examiné." : `${formatNombre(r.objetsNonExamines, 0)} objets très étendus (segments de plus de 10°) n’ont pas été examinés.`}</p>}
    {ecartees.length > 0 && <details data-gd-decoupage-ecartees>
      <SommairePliable titre="Couches non découpées" resume={ecartees.length === 1 ? motifDe(ecartees[0]!) : `${ecartees.length} couches`} />
      <ul>{ecartees.map((c) => <li key={c.coucheId}>{titre(c.coucheId)}{" : "}<span>{motifDe(c)}</span></li>)}</ul>
    </details>}
    <details data-gd-decoupage-methode>
      <SommairePliable titre="Méthode et sources" resume={r.sources.length === 1 ? "Plan local, 1 source" : `Plan local, ${r.sources.length} sources`} />
      <p>Calcul dans un plan local centré sur la zone, qui conserve les surfaces (projection de Lambert azimutale équivalente, en mètres).</p>
      {r.cercle && <p>{`Cercle calculé avec ${formatNombre(r.cercle.segments, 0)} segments, à ${formatNombre(r.cercle.flecheM, 3)} m au plus du cercle exact.`}</p>}
      <p className="gd-discret">{`Méthode ${r.methode.id}, version ${r.methode.version}`}</p>
      <ul>{r.sources.map((s) => <li key={s.coucheId}>{titre(s.coucheId)}{" : "}<span translate="no">{[s.attribution, s.licence].filter(Boolean).join(", ")}</span>{!qualifiee(s.coucheId) && <>{" · "}<span>source non qualifiée</span></>}</li>)}</ul>
    </details>
  </div>;
}
