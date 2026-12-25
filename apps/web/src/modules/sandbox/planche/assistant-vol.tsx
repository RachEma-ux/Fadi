/**
 * Section « Assistant » du panneau « Plan de vol » (cas 4, lot C2, volet P, étape 6, lot AP-2 ; plan et maquette visés le
 * 22.12.2026). Fadi n'envoie rien : la personne copie sa demande et la donne à son assistant, branché par jeton dans
 * « Agents ». La proposition qu'il dépose s'affiche ici ; la personne la prévisualise sans rien écrire, décoche ce
 * qu'elle ne veut pas, puis accepte en un seul pas d'annulation, ou refuse.
 *
 * Tout ce qui vient de l'assistant est du texte : rendu par React, jamais interprété, jamais copié dans le presse-papiers.
 * « Accepter » ne répond pas pendant l'instant où une proposition vient de paraître ou d'en remplacer une autre.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  bilanProposition, changementsPresentation, controlerProposition, DEMANDE_MAX, empreintePlanche, ESSAIS_MAX, planDeVolDe, planDeVolPropose, restreindrePresentation,
  type ChangementPresentation, type Modele, type PlanDeVol, type Pictogramme as PictogrammeRegistre,
} from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { apiAgentsPlanche, RefusAgents, type PresentationAgentLue } from "./agents-client";
import type { Disponibilite, IdCommandeAssistantVol } from "./commandes-objets";
import { SectionPliable } from "./section-pliable";

export type RefusPresentation = "perimee" | "indisponible" | "session";
type Avis = RefusPresentation | "appliquee" | "conservee" | "refusee" | "absente" | "retiree" | "copiee" | "copie-impossible";
/** Délai avant qu'une proposition qui vient de paraître puisse être acceptée. */
export const ATTENTE_ACCORD_MS = 1200;
const RAFRAICHIR_MS = 8000;

export interface HoteAssistantVol {
  /** Panneau « Plan de vol » ouvert, Planche modifiable. */
  readonly actif: boolean;
  readonly planche: string;
  readonly modele: Modele;
  readonly verifier: (p: PresentationAgentLue) => RefusPresentation | null;
  readonly appliquer: (p: PresentationAgentLue, ecartes: readonly string[]) => Promise<RefusPresentation | null>;
  readonly reconcilier: (p: PresentationAgentLue) => Promise<"appliquee" | "conservee" | "absente" | RefusPresentation>;
  readonly previsualiser: (plan: PlanDeVol) => void;
}

/** Demande à porter à son assistant : l'identifiant de la Planche et les outils à employer, sans nom ni lieu du projet. */
export const texteDemandeAssistant = (planche: string, demande: string): string =>
  `${demande.trim()}\n\n${t("planche.vol.assistant.consigne", { planche })}`;

export function useAssistantVol({ actif, planche, modele, verifier, appliquer, reconcilier, previsualiser }: HoteAssistantVol) {
  const [ouverte, setOuverte] = useState(false);
  const [liste, setListe] = useState<readonly PresentationAgentLue[]>([]);
  /** `null` : pas encore lu, ou compte non joint. */
  const [branche, setBranche] = useState<boolean | null>(null);
  const [demande, setDemande] = useState("");
  const [affichee, setAffichee] = useState<string | null>(null);
  const [ecartes, setEcartes] = useState<readonly string[]>([]);
  const [prete, setPrete] = useState<string | null>(null);
  const [avis, setAvis] = useState<Avis | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  const afficheeRef = useRef<string | null>(null);
  const [tick, setTick] = useState(0);

  const montrer = useCallback((l: readonly PresentationAgentLue[]) => {
    setListe(l);
    const ancienne = afficheeRef.current;
    if (ancienne !== null && l.some((x) => x.id === ancienne)) return;
    const suivante = l.at(-1)?.id ?? null;
    if (ancienne !== null && !enCours.current) setAvis("retiree");
    // Une proposition arrive : l'annonce d'avant (demande copiée, refus) ne la concerne pas.
    if (ancienne === null && suivante !== null) setAvis((a) => (a === "copiee" || a === "refusee" ? null : a));
    afficheeRef.current = suivante;
    setAffichee(suivante);
    setEcartes([]);
  }, []);

  useEffect(() => {
    if (!actif) return;
    const c = new AbortController();
    let lecture = false;
    const charger = async () => {
      if (lecture) return;
      lecture = true;
      try {
        const [l, j] = await Promise.all([apiAgentsPlanche.presentations(planche, c.signal), apiAgentsPlanche.jetons()]);
        if (c.signal.aborted) return;
        montrer(l);
        setBranche(j.some((x) => !x.revoqueLe && Date.parse(x.expireLe) > Date.now() && (x.plancheId === null || x.plancheId === planche)));
      } catch (e) {
        if (c.signal.aborted) return;
        montrer([]);
        setBranche(e instanceof RefusAgents && e.code === "authentication_required" ? false : null);
      } finally {
        lecture = false;
      }
    };
    void charger();
    const minuterie = window.setInterval(() => { if (document.visibilityState === "visible") void charger(); }, RAFRAICHIR_MS);
    return () => { window.clearInterval(minuterie); c.abort(); };
  }, [actif, planche, tick, montrer]);
  // Autre Planche : rien de l'ancienne ne reste à l'écran.
  useEffect(() => {
    afficheeRef.current = null;
    setAffichee(null); setListe([]); setEcartes([]); setAvis(null); setBranche(null); setDemande(""); setOuverte(false);
  }, [planche]);
  useEffect(() => {
    if (affichee === null) return;
    const minuterie = window.setTimeout(() => setPrete(affichee), ATTENTE_ACCORD_MS);
    return () => window.clearTimeout(minuterie);
  }, [affichee]);

  const p = actif ? liste.find((x) => x.id === affichee) ?? null : null;
  const id = p?.id, empreinte = p?.empreinte;
  const empreinteOuverte = useMemo(() => (id === undefined ? null : empreintePlanche(modele)), [id, modele]);
  // Issue indéterminée : seul le serveur tranche, le dessin ouvert n'y change rien.
  const raison: RefusPresentation | null = !p || p.indeterminee ? null : p.perimee || p.base !== empreinteOuverte ? "perimee" : verifier(p);
  const lue = useMemo(() => {
    if (!p) return null;
    const complete = p.demande.presentation, gardee = restreindrePresentation(complete, ecartes);
    return {
      gardee,
      changements: changementsPresentation(modele, complete),
      parts: new Map([...bilanProposition(modele, complete).plans, ...bilanProposition(modele, gardee).plans].map((x) => [x.plan, x])),
      acceptable: controlerProposition(modele, gardee).length === 0,
      plan: planDeVolPropose(modele, gardee),
    };
  }, [id, empreinte, ecartes, modele]); // eslint-disable-line react-hooks/exhaustive-deps

  const disponibilite = (c: IdCommandeAssistantVol): Disponibilite => {
    const non = (motif: CleMessage): Disponibilite => ({ disponible: false, motif });
    if (c === "copier-demande-vol") return demande.trim() ? { disponible: true, motif: null } : non("planche.vol.assistant.motif.demande");
    if (!p) return non("planche.vol.assistant.motif.aucune");
    if (occupe) return non("planche.vol.assistant.motif.occupe");
    if (c === "refuser-proposition-vol") return p.indeterminee ? non("planche.vol.assistant.motif.indeterminee") : { disponible: true, motif: null };
    if (p.indeterminee) return non("planche.vol.assistant.motif.indeterminee");
    if (raison === "perimee") return non("planche.vol.assistant.perimee");
    if (c === "previsualiser-proposition-vol") return lue?.plan ? { disponible: true, motif: null } : non("planche.vol.assistant.motif.plan");
    if (raison) return non(raison === "session" ? "planche.vol.assistant.session" : "planche.vol.assistant.avis.indisponible");
    if (!lue?.acceptable) return non("planche.vol.assistant.motif.rien");
    return prete === p.id ? { disponible: true, motif: null } : non("planche.vol.assistant.motif.lire");
  };
  /** Une décision à la fois ; la liste est relue après, quelle qu'en soit l'issue. */
  const decider = async (f: () => Promise<Avis | null>) => {
    if (enCours.current) return;
    enCours.current = true; setOccupe(true); setAvis(null);
    try { setAvis(await f()); } catch (e) { setAvis(e instanceof RefusAgents && e.code === "perimee" ? "perimee" : "indisponible"); }
    finally { enCours.current = false; setOccupe(false); setTick((n) => n + 1); }
  };
  const oublier = () => { afficheeRef.current = null; setAffichee(null); setEcartes([]); };
  const executer = (c: IdCommandeAssistantVol) => {
    setOuverte(true);
    if (!disponibilite(c).disponible) return;
    if (c === "copier-demande-vol") {
      const ecrire = navigator.clipboard?.writeText(texteDemandeAssistant(planche, demande)) ?? Promise.reject(new Error("presse-papiers"));
      void ecrire.then(() => setAvis("copiee"), () => setAvis("copie-impossible"));
    } else if (c === "previsualiser-proposition-vol") previsualiser(lue!.plan!);
    else if (c === "refuser-proposition-vol") void decider(async () => { await apiAgentsPlanche.refuserPresentation(planche, p!); oublier(); return raison === "perimee" ? null : "refusee"; });
    else void decider(async () => { const refus = await appliquer(p!, ecartes); if (!refus) oublier(); return refus ?? "appliquee"; });
  };
  const verifierIssue = () => { if (p) void decider(async () => { const r = await reconcilier(p); if (r === "appliquee" || r === "conservee") oublier(); return r; }); };
  const basculer = (cle: string) => setEcartes((x) => (x.includes(cle) ? x.filter((k) => k !== cle) : [...x, cle]));
  const apercu = useMemo(() => {
    if (!ouverte || !lue?.plan || raison || p?.indeterminee) return null;
    const vus = lue.changements.flatMap((x) => ((x.genre === "station" || x.genre === "visee") && !ecartes.includes(x.cle) ? [x.plan] : []));
    return vus.length > 0 ? { plan: lue.plan, courants: new Set(vus) } : null;
  }, [ouverte, lue, raison, p?.indeterminee, ecartes]);
  return { ouverte, setOuverte, liste, branche, demande, setDemande, p, raison, lue, ecartes, basculer, avis, occupe, disponibilite, executer, verifierIssue, apercu, planAccepte: planDeVolDe(modele) !== null };
}
export type EtatAssistantVol = ReturnType<typeof useAssistantVol>;

const pourcent = (x: number, decimales: number) => t("planche.vol.assistant.pourcent", { n: (x * 100).toLocaleString(NOMBRES, { maximumFractionDigits: decimales }) });
/** « Durée : 11 % de la visite, au lieu de 8 % » ; une décimale si l'arrondi cacherait le changement. */
export function phraseDuree(avant: number, apres: number): string {
  for (const d of [0, 1]) {
    const a = pourcent(avant, d), b = pourcent(apres, d);
    if (a !== b) return t("planche.vol.assistant.duree", { apres: b, avant: a });
  }
  return t("planche.vol.assistant.duree.infime");
}

/** Une valeur et son unité, ou les milliers d'un nombre, ne se séparent pas en fin de ligne ; le texte enregistré ne change pas. */
export const insecable = (texte: string): string => texte.replace(/(\d) (?=(?:mm|cm|m²|m2|m³|m3|m|%)(?![\p{L}\p{N}])|\d{3}(?!\d))/gu, "$1\u00a0");
/** « 1,2 m » ; au centimètre, car la personne juge un déplacement, elle ne le mesure pas. */
const metres = (d: number) => t("planche.vol.assistant.metres", { n: (d < 0.01 ? 0.01 : d).toLocaleString(NOMBRES, { maximumFractionDigits: 2 }) });

function Changement({ c, etat }: { readonly c: ChangementPresentation; readonly etat: EtatAssistantVol }) {
  const parts = c.genre === "duree" ? etat.lue!.parts.get(c.plan) : undefined;
  const texte = c.genre === "duree" ? phraseDuree(parts?.partAvant ?? 0, parts?.partApres ?? 0)
    : c.genre === "ambiance" ? t(c.allume ? "planche.vol.assistant.allume" : "planche.vol.assistant.eteint", { nom: t(`planche.ambiance.${c.interrupteur}`) })
    : c.genre === "texte" ? (c.texte === null ? t("planche.vol.assistant.texte.retire") : null)
    : t(`planche.vol.assistant.${c.genre}${c.distance < 0.01 ? ".infime" : ""}`, { distance: metres(c.distance) });
  return (
    <label className="planche-assistant-vol-changement" data-planche-assistant-vol-changement={c.cle}>
      <input type="checkbox" checked={!etat.ecartes.includes(c.cle)} disabled={etat.occupe} onChange={() => etat.basculer(c.cle)} />
      <span>{texte ?? <>{t("planche.vol.assistant.texte")} <span translate="no">{t("planche.vol.assistant.cite", { texte: c.genre === "texte" ? insecable(c.texte ?? "") : "" })}</span></>}</span>
    </label>
  );
}

export function SectionAssistantVol({ etat, titres, bouton, ouvrirAgents, brouillonDifferent, cachee }: {
  readonly etat: EtatAssistantVol;
  /** Titres des plans du vol accepté. */
  readonly titres: readonly { readonly titre: string; readonly saisi: boolean }[];
  readonly bouton: (id: IdCommandeAssistantVol, texte: CleMessage, principal?: boolean) => React.ReactNode;
  readonly ouvrirAgents: { readonly picto: PictogrammeRegistre; readonly executer: () => void };
  /** Le brouillon du plan de vol n'est pas le plan accepté : accepter la proposition le remplacera. */
  readonly brouillonDifferent: boolean;
  readonly cachee: boolean;
}) {
  const { p, raison, lue, liste } = etat;
  const n = lue?.changements.length ?? 0;
  const resume = p
    ? raison === "perimee" ? t("planche.vol.assistant.perimee")
      : [liste.length > 1 ? t("planche.vol.assistant.resume.propositions", { n: String(liste.length) }) : t("planche.vol.assistant.resume.proposition"),
        t(n > 1 ? "planche.vol.assistant.resume.changements" : "planche.vol.assistant.resume.changement", { n: String(n) }),
        t("planche.vol.assistant.resume.essai", { n: String(p.demande.presentation.essai), max: String(ESSAIS_MAX) })].join(" · ")
    : t(etat.branche === false ? "planche.vol.assistant.resume.non-branche" : "planche.vol.assistant.resume.aucune");
  const plans = [...new Set(lue?.changements.flatMap((c) => (c.genre === "ambiance" ? [] : [c.plan])) ?? [])];
  const ambiance = lue?.changements.filter((c) => c.genre === "ambiance") ?? [];
  const agents = (principal: boolean) => (
    <button type="button" className={principal ? "est-principal" : undefined} onClick={ouvrirAgents.executer} data-planche-assistant-vol-agents>
      <Pictogramme picto={ouvrirAgents.picto} /> {t("planche.vol.assistant.ouvrir-agents")}
    </button>
  );
  const demander = (
    <>
      <label className="planche-assistant-vol-demande">
        {t("planche.vol.assistant.demande")}
        <textarea value={etat.demande} maxLength={DEMANDE_MAX} rows={3} placeholder={t("planche.vol.assistant.demande.exemple")} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => etat.setDemande(e.target.value)} data-planche-assistant-vol-demande />
      </label>
      <p>{t("planche.vol.assistant.rien-envoye")}</p>
      {!etat.planAccepte && <p>{t("planche.vol.assistant.sans-plan")}</p>}
    </>
  );
  return (
    <div className="planche-assistant-vol" hidden={cachee} data-planche-assistant-vol>
      <SectionPliable nom="assistant-vol" titre={t("planche.vol.assistant.titre")} resume={resume} alerte={raison === "perimee"} etat={{ ouverte: etat.ouverte, poser: etat.setOuverte }}>
        {etat.avis && <p role="status" data-planche-assistant-vol-avis={etat.avis}>{t(`planche.vol.assistant.avis.${etat.avis}`)}</p>}
        {p?.indeterminee ? (
          <>
            <p>{t("planche.vol.assistant.motif.indeterminee")}</p>
            <div className="planche-assistant-vol-barre"><button type="button" disabled={etat.occupe} onClick={etat.verifierIssue} data-planche-assistant-vol-reconcilier>{t("planche.vol.assistant.reconcilier")}</button></div>
          </>
        ) : p && raison === "perimee" ? (
          <>
            <p>{t("planche.vol.assistant.perimee.detail")}</p>
            {demander}
            <div className="planche-assistant-vol-barre">
              <button type="button" disabled={etat.occupe} onClick={() => etat.executer("refuser-proposition-vol")} data-planche-commande="refuser-proposition-vol"><IconeSandbox nom="fermer" /> {t("planche.fermer")}</button>
              {bouton("copier-demande-vol", "planche.vol.assistant.copier", true)}
            </div>
          </>
        ) : p && lue ? (
          <>
            <p>{t("planche.vol.assistant.jeton")} <span translate="no">{t("planche.vol.assistant.cite", { texte: p.nomJeton })}</span></p>
            <p>{t("planche.vol.assistant.demande-recue")} <span translate="no" data-planche-assistant-vol-recue>{t("planche.vol.assistant.cite", { texte: insecable(p.demande.presentation.demande) })}</span></p>
            {plans.map((i) => (
              <fieldset key={i} data-planche-assistant-vol-plan={i + 1}>
                <legend>{i + 1}. <span translate={titres[i]?.saisi ? "no" : undefined}>{titres[i]?.titre ?? ""}</span></legend>
                {lue.changements.filter((c) => c.genre !== "ambiance" && c.plan === i).map((c) => <Changement key={c.cle} c={c} etat={etat} />)}
              </fieldset>
            ))}
            {ambiance.length > 0 && (
              <fieldset data-planche-assistant-vol-ambiance>
                <legend>{t("planche.vol.assistant.ambiance")}</legend>
                {ambiance.map((c) => <Changement key={c.cle} c={c} etat={etat} />)}
              </fieldset>
            )}
            {(p.demande.presentation.hypotheses ?? []).map((h, i) => (
              <p key={i} data-planche-assistant-vol-hypothese><b>{t("planche.vol.assistant.hypothese")}</b> <span translate="no">{insecable(h)}</span></p>
            ))}
            <p>{t(raison === "session" ? "planche.vol.assistant.session" : "planche.vol.assistant.rien-ecrit")}</p>
            {brouillonDifferent && <p data-planche-assistant-vol-brouillon>{t("planche.vol.assistant.brouillon")}</p>}
            <div className="planche-assistant-vol-barre est-decision">
              {bouton("previsualiser-proposition-vol", "planche.vol.assistant.previsualiser")}
              {bouton("refuser-proposition-vol", "planche.vol.assistant.refuser")}
              {bouton("accepter-proposition-vol", "planche.vol.assistant.accepter", true)}
            </div>
          </>
        ) : etat.branche === false ? (
          <>
            <p>{t("planche.vol.assistant.brancher")}</p>
            <div className="planche-assistant-vol-barre">{agents(true)}</div>
          </>
        ) : (
          <>
            {demander}
            <div className="planche-assistant-vol-barre">{agents(false)}{bouton("copier-demande-vol", "planche.vol.assistant.copier", true)}</div>
          </>
        )}
      </SectionPliable>
    </div>
  );
}
