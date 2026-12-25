/**
 * Plans d'acquisition d'une source (programme « Source universelle », SU-5), dans l'onglet Source. L'interface ne décide
 * rien : elle envoie une demande (fiche approuvée par son nom, modalité, budget, durée de cache), puis affiche l'état du
 * plan et ses motifs de blocage en clair, tels que le serveur les a évalués sur les conditions réelles en base. Les boutons
 * suivent l'état et les rôles du compte ; chaque action est de nouveau contrôlée par le serveur. Aucune adresse n'est
 * saisie : l'adresse lue est celle de la fiche approuvée.
 */
import { useState } from "react";
import {
  LIBELLES_ETATS_PLAN, LIBELLES_MODALITES, LIBELLES_PORTEES, LIBELLES_RAISONS_ECHEC, PORTEES_DONNEE, LIBELLES_TYPES_CIBLE, LIBELLES_USAGES, MODALITES_DISPONIBILITE, TYPES_CIBLE, estEtatPlan, estModalite, libelleMotifPlan,
  type MotifPlan, type PorteeDonnee, type RaisonEchecPlan, type TypeCible,
} from "@parcours/geodata-model";
import { api, ErreurGeoData, type DemandePlanEnvoyee, type PlanAcquisitionRecu } from "../client";
import { IconeTabler } from "./IconeTabler";

type Action = "evaluer" | "autoriser" | "lancer" | "reprendre" | "annuler";
type Etat = { etat: "ferme" } | { etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "pret"; plans: PlanAcquisitionRecu[]; preparer: boolean; autoriser: boolean };

const LIBELLES_ACTIONS: Readonly<Record<Action, string>> = { evaluer: "Réévaluer", autoriser: "Autoriser", lancer: "Lancer", reprendre: "Reprendre le plan", annuler: "Annuler le plan" };

/** Actions proposées pour un état (le serveur reste seul juge). */
function actionsPour(p: PlanAcquisitionRecu, preparer: boolean, autoriser: boolean): Action[] {
  const a: Action[] = [];
  if ((p.etat === "brouillon" || p.etat === "refuse") && (preparer || autoriser)) a.push("evaluer");
  if (p.etat === "brouillon" && autoriser && !p.motifs.length) a.push("autoriser");
  if (p.etat === "autorise" && preparer) a.push("lancer");
  if (p.etat === "echoue" && preparer) a.push("reprendre");
  if (!["termine", "annule"].includes(p.etat) && (preparer || autoriser)) a.push("annuler");
  return a;
}

const message = (e: unknown) => (e instanceof ErreurGeoData ? e.message : "Action impossible.");

/** Raison de l'échec, repliée : le serveur n'en rend qu'un code, jamais son message interne. */
function EchecPlan({ p }: { p: PlanAcquisitionRecu }) {
  const raison = LIBELLES_RAISONS_ECHEC[p.raisonEchec as RaisonEchecPlan] ?? LIBELLES_RAISONS_ECHEC.interrompu;
  return <details data-gd-plan-echec={p.raisonEchec ?? ""}>
    <summary className="gd-jeu-sommaire"><span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span><span>Pourquoi ce plan a échoué</span></summary>
    <p>{raison}</p>
    {!!p.motifs.length && <ul>{p.motifs.map((m) => <li key={m}>{libelleMotifPlan(m as MotifPlan, LIBELLES_USAGES)}</li>)}</ul>}
  </details>;
}

/**
 * G1-015 : la demande porte toujours sa portée, choisie dans le formulaire (« Donnée privée » par défaut) ; jamais
 * laissée au défaut du serveur. Un refus est rendu tel quel : aucun second envoi, jamais en portée commune.
 */
export function demandePlan(d: Omit<DemandePlanEnvoyee, "portee"> & { portee: PorteeDonnee }): DemandePlanEnvoyee & { portee: PorteeDonnee } {
  return { ...d, portee: d.portee };
}
/** Un seul envoi : le refus remonte à l'appelant, sans repli. */
export const envoyerPlan = (creer: (d: DemandePlanEnvoyee) => Promise<{ plan: PlanAcquisitionRecu }>, d: DemandePlanEnvoyee & { portee: PorteeDonnee }) => creer(d);

export function PlansAcquisition({ source, zone }: { source: string; zone?: { pays: string; code: string | null; rang: number | null } | null }) {
  const [etat, setEtat] = useState<Etat>({ etat: "ferme" });
  const [type, setType] = useState<TypeCible>("terrain");
  const [fiche, setFiche] = useState("");
  const [modalite, setModalite] = useState("permanent");
  const [aLaDemande, setALaDemande] = useState(false);
  const [portee, setPortee] = useState<PorteeDonnee>("privee");
  const [octets, setOctets] = useState(""), [requetes, setRequetes] = useState(""), [duree, setDuree] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const charger = () => {
    setEtat({ etat: "chargement" });
    api.plansAcquisition(source)
      .then((r) => setEtat({ etat: "pret", plans: r.plans, preparer: r.capacites.preparer, autoriser: r.capacites.autoriser }))
      .catch((e) => setEtat({ etat: "erreur", message: message(e) }));
  };
  const remplacer = (p: PlanAcquisitionRecu) => setEtat((e) => (e.etat === "pret" ? { ...e, plans: [p, ...e.plans.filter((x) => x.id !== p.id)] } : e));

  const preparer = () => {
    setErreur(null);
    const o = Number(octets), r = Number(requetes);
    if (!Number.isSafeInteger(o) || !Number.isSafeInteger(r) || !octets || !requetes) { setErreur("Budget : nombres entiers d'octets et de requêtes requis."); return; }
    const d = duree ? Number(duree) : null;
    setEnCours(true);
    const territoire = zone ? { pays: zone.pays } : {};
    const unite = zone?.code ? { unite: { code: zone.code, rang: zone.rang } } : {};
    envoyerPlan(api.creerPlanAcquisition, demandePlan({ source, ...territoire, ...unite, cible: { type, fiche: fiche.trim() }, modalite, aLaDemande, portee, budget: { octets: o, requetes: r }, ...(modalite === "hybride" ? { dureeCacheSecondes: d } : {}) }))
      .then((x) => remplacer(x.plan))
      .catch((e) => setErreur(message(e)))
      .finally(() => setEnCours(false));
  };
  const agir = (p: PlanAcquisitionRecu, a: Action) => {
    setErreur(null);
    setEnCours(true);
    api.agirPlanAcquisition(p.id, a).then((x) => remplacer(x.plan)).catch((e) => setErreur(message(e))).finally(() => setEnCours(false));
  };

  if (etat.etat === "ferme") return <button type="button" onClick={charger} data-gd-plan-preparer>Préparer un plan d’acquisition</button>;
  return <section className="gd-source-diagnostic" aria-label="Plans d’acquisition" data-gd-plans>
    <h3>Plans d’acquisition</h3>
    {etat.etat === "chargement" && <p role="status">Chargement des plans…</p>}
    {etat.etat === "erreur" && <div role="alert"><p>{etat.message}</p><button type="button" onClick={charger}>Réessayer</button></div>}
    {etat.etat === "pret" && <>
      <p>La décision est prise par le serveur sur les conditions réelles en base ; aucune adresse n’est saisie.</p>
      {!etat.preparer && <p>Préparer un plan est réservé au rôle GeoData « gestionnaire de données ».</p>}
      {etat.preparer && <div className="gd-source-filtres" data-gd-plan-formulaire>
        <label>Fiche approuvée<select value={type} onChange={(e) => setType(e.target.value as TypeCible)}>{TYPES_CIBLE.map((t) => <option key={t} value={t}>{LIBELLES_TYPES_CIBLE[t]}</option>)}</select></label>
        <label>Nom de la fiche<input value={fiche} maxLength={80} pattern="[a-z0-9][a-z0-9\-]{2,79}" onChange={(e) => setFiche(e.target.value)} translate="no" data-gd-plan-fiche /></label>
        <label>Modalité de disponibilité<select value={modalite} onChange={(e) => setModalite(e.target.value)} data-gd-plan-modalite>{MODALITES_DISPONIBILITE.map((m) => <option key={m} value={m}>{LIBELLES_MODALITES[m]}</option>)}</select></label>
        <label>Portée<select value={portee} onChange={(e) => setPortee(e.target.value as PorteeDonnee)} data-gd-plan-portee>{PORTEES_DONNEE.map((x) => <option key={x} value={x}>{LIBELLES_PORTEES[x]}</option>)}</select></label>
        <label className="gd-plan-case"><input type="checkbox" checked={aLaDemande} onChange={(e) => setALaDemande(e.target.checked)} /> Acquisition à la demande</label>
        <label>Budget en octets<input inputMode="numeric" value={octets} onChange={(e) => setOctets(e.target.value.replace(/\D/g, ""))} data-gd-plan-octets /></label>
        <label>Budget en requêtes<input inputMode="numeric" value={requetes} onChange={(e) => setRequetes(e.target.value.replace(/\D/g, ""))} data-gd-plan-requetes /></label>
        {modalite === "hybride" && <label>Durée du cache (secondes)<input inputMode="numeric" value={duree} onChange={(e) => setDuree(e.target.value.replace(/\D/g, ""))} /></label>}
        <button type="button" disabled={enCours || !fiche.trim()} onClick={preparer} data-gd-plan-creer>Préparer le plan</button>
      </div>}
      {erreur && <p role="alert">{erreur}</p>}
      {!etat.plans.length && <p>Aucun plan d’acquisition pour cette source.</p>}
      {etat.plans.map((p) => <div key={p.id} data-gd-plan={p.id} data-gd-plan-etat={p.etat}>
        <p><strong>{estEtatPlan(p.etat) ? LIBELLES_ETATS_PLAN[p.etat] : p.etat}</strong> — <span>{estModalite(p.modalite) ? LIBELLES_MODALITES[p.modalite] : p.modalite}</span> — {p.titre ? <span translate="no" data-gd-plan-source>{p.titre}</span> : <span data-gd-plan-source>Nom de la source non évalué</span>}</p>
        {p.etat === "echoue" ? <EchecPlan p={p} /> : !!p.motifs.length && <><p>Motifs de blocage :</p><ul>{p.motifs.map((m) => <li key={m}>{libelleMotifPlan(m as MotifPlan, LIBELLES_USAGES)}</li>)}</ul></>}
        {p.etat === "brouillon" && !p.motifs.length && <p>Plan admissible : il attend l’autorisation d’un responsable de publication.</p>}
        {p.etat === "en-cours" && <p>Exécution confiée au travailleur d’acquisition.</p>}
        <div className="gd-source-modes">{actionsPour(p, etat.preparer, etat.autoriser).map((a) => <button key={a} type="button" disabled={enCours} onClick={() => agir(p, a)} data-gd-plan-action={a}>{LIBELLES_ACTIONS[a]}</button>)}</div>
      </div>)}
    </>}
  </section>;
}
