import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  estParcoursVisite, TEXTE_PLAN_MAX, type GrapheVisite, type Modele, type ParcoursVisite,
} from "@parcours/sandbox-planche-model";
import { avancerLecture, directionLecture, norme, pointsGuide, type CurseurLecture } from "../../../lib/moteur-3d/lecture-immersive";
import { preparerParcoursVisite, type MotifImmersif, type ParcoursImmersif, type PointImmersif } from "../../../lib/moteur-3d/navigation-immersive";
import { t, type CleMessage } from "../messages";
import { ConfirmationPanneau } from "./confirmation-panneau";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { SectionPliable } from "./section-pliable";
import type { HoteVisitePlanche } from "./visite-immersive";

interface Props {
  readonly modele: Modele;
  readonly graphe: GrapheVisite;
  readonly niveaux: readonly { id: string; nom: string }[];
  readonly hote: HoteVisitePlanche;
  /** Aucun local à parcourir : ce qu'il faut faire, ou ce qui manque aux locaux présents. */
  readonly motifVide: CleMessage | null;
  readonly motifs: Readonly<Record<MotifImmersif, CleMessage>>;
  readonly onAnnuler: () => void;
  readonly onApercu: (actif: boolean) => void;
  /** Ferme la visite. */
  readonly onQuitter: () => void;
  /** Échap ou « Quitter la visite » pendant la préparation : l'aperçu se ferme d'abord, une saisie n'est jamais perdue sans accord. */
  readonly sortie: RefObject<((geste: "echap" | "quitter") => void) | null>;
  readonly onEnregistrer?: (revision: Modele, parcours: ParcoursVisite) => Modele | null;
}

interface Etape {
  readonly id: string;
  readonly cle: number;
}

const ICONES = {
  ajouter: "plus", monter: "arrow-up", descendre: "arrow-down", retirer: "trash",
  lire: "player-play", pause: "player-pause", retour: "arrow-left", enregistrer: "device-floppy",
  precedent: "chevron-left", suivant: "chevron-right", refus: "alert-triangle", ok: "circle-check",
} as const;

const picto = (nom: keyof typeof ICONES) => <Pictogramme picto={{ nom: ICONES[nom], source: "tabler", teinte: "camera" }} />;

/** Contenu comparable d'un parcours ; `null` = aucun parcours enregistré. */
const contenu = (p: ParcoursVisite | undefined) => (p ? JSON.stringify([p.nom, p.locaux]) : null);

export function DesignerVisite({ modele, graphe, niveaux, hote, motifVide, motifs, onAnnuler, onApercu, onQuitter, sortie, onEnregistrer }: Props) {
  const sauve = modele.annotations?.parcoursVisite;
  const [nom, setNom] = useState(sauve?.nom ?? "");
  const [etapes, setEtapes] = useState<readonly Etape[]>(() => sauve?.locaux.map((id, cle) => ({ id, cle })) ?? []);
  const prochaineCle = useRef(etapes.length);
  // Section pliée à l'ouverture ; elle s'ouvre dans le même rendu que l'étape ajoutée, sinon le focus viserait un bouton caché.
  const [etapesOuvertes, setEtapesOuvertes] = useState(false);
  const [listeApercuOuverte, setListeApercuOuverte] = useState(false);
  const [niveauChoisi, setNiveauChoisi] = useState("");
  const [localChoisi, setLocalChoisi] = useState("");
  const [revision, setRevision] = useState(modele);
  const [revisionInvalidee, setRevisionInvalidee] = useState(false);
  const [resultatSauvegarde, setResultatSauvegarde] = useState<CleMessage | null>(null);
  const [apercu, setApercu] = useState<ParcoursImmersif | null>(null);
  const [arret, setArret] = useState(0);
  const [pause, setPause] = useState(false);
  /** Parcours enregistré dont part cette préparation : un autre enregistré depuis n'est jamais remplacé sans choix. */
  const [lu, setLu] = useState(sauve);
  const [depart, setDepart] = useState<"quitter" | "annuler" | null>(null);
  const modeleCourant = useRef(modele);
  modeleCourant.current = modele;
  const lecture = useRef<CurseurLecture | null>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const etapesId = useId();
  const focusEtape = useRef("");
  const nomChamp = useRef<HTMLInputElement>(null);
  const localChamp = useRef<HTMLSelectElement>(null);
  const apercuBouton = useRef<HTMLButtonElement>(null);
  const pauseBouton = useRef<HTMLButtonElement>(null);
  const reverifierBouton = useRef<HTMLButtonElement>(null);
  const motifFocus = useRef<HTMLParagraphElement>(null);
  const retourApercu = useRef(false);

  const locaux = useMemo(() => etapes.map((e) => e.id), [etapes]);
  const parcours = { nom: nom.trim(), locaux };
  const resultat = useMemo(() => preparerParcoursVisite(graphe, locaux, hote.hauteurOeil), [graphe, locaux, hote.hauteurOeil]);
  const brouillon = contenu(etapes.length || parcours.nom ? parcours : undefined);
  const conflit = contenu(sauve) !== contenu(lu) && contenu(sauve) !== brouillon;
  const modifie = brouillon !== contenu(lu) && brouillon !== contenu(sauve);
  const perime = conflit || revisionInvalidee || modele !== revision;
  const erreur: CleMessage | null = conflit ? "planche.visite.designer.conflit"
    : perime ? "planche.visite.designer.revision"
    : motifVide ?? (resultat.ok ? null
    : resultat.motif === "parcours-incomplet" ? "planche.visite.designer.incomplet"
    : motifs[resultat.motif]);

  const etapeRefusee = !perime && !resultat.ok && resultat.motif !== "parcours-incomplet" ? resultat.etape : null;

  const niveauxChoisis = niveaux.filter((n) => graphe.locaux.some((l) => l.niveau === n.id));
  const niveau = niveauxChoisis.find((n) => n.id === niveauChoisi)?.id ?? niveauxChoisis[0]?.id ?? "";
  const candidats = graphe.locaux.filter((l) => l.niveau === niveau);
  const local = candidats.find((l) => l.id === localChoisi)?.id ?? candidats[0]?.id ?? "";
  const nomLocal = (id: string) => modele.annotations?.locaux?.[id]?.nom ?? t("planche.visite.designer.local-absent");

  const placerArret = useCallback((valeur: ParcoursImmersif, indice: number, directionArrivee?: PointImmersif) => {
    const etat = indice === 0 ? valeur.depart : valeur.etapes[indice - 1]!.arrivee;
    const suivant = valeur.etapes[indice];
    const curseur = suivant ? { images: pointsGuide(suivant), indice: 0, sol: etat.sol } : null;
    lecture.current = curseur;
    hote.placer({
      sol: etat.sol, hauteurOeil: etat.hauteurOeil,
      direction: (curseur && directionLecture(curseur)) || directionArrivee || hote.direction(),
    });
    setArret(indice);
  }, [hote]);

  const fermerApercu = useCallback(() => {
    lecture.current = null;
    hote.restaurer();
    retourApercu.current = true;
    setApercu(null);
    onApercu(false);
  }, [hote, onApercu]);

  const partir = (geste: "quitter" | "annuler") => {
    if (modifie) setDepart(geste);
    else if (geste === "quitter") onQuitter();
    else onAnnuler();
  };
  useLayoutEffect(() => {
    sortie.current = (geste) => {
      if (apercu && (geste === "echap" || modifie)) fermerApercu();
      if (!apercu || geste === "quitter") partir("quitter");
    };
    return () => { sortie.current = null; };
  });

  useLayoutEffect(() => {
    if (modele !== revision) setRevisionInvalidee(true);
    if (apercu && perime) fermerApercu();
  }, [apercu, fermerApercu, modele, perime, revision]);

  useLayoutEffect(() => { (nomChamp.current ?? motifFocus.current)?.focus({ preventScroll: true }); }, []);

  useLayoutEffect(() => {
    if (apercu) pauseBouton.current?.focus({ preventScroll: true });
    else if (retourApercu.current) {
      retourApercu.current = false;
      const cible = perime ? reverifierBouton.current : apercuBouton.current?.disabled ? motifFocus.current : apercuBouton.current;
      cible?.focus({ preventScroll: true });
    }
  }, [apercu, perime]);

  useLayoutEffect(() => {
    if (!focusEtape.current) return;
    panneau.current?.querySelector<HTMLElement>(`[data-parcours-focus="${focusEtape.current}"]`)?.focus();
    focusEtape.current = "";
  }, [etapes]);

  useEffect(() => {
    const fenetre = hote.zone.ownerDocument.defaultView;
    const curseur = lecture.current;
    if (!apercu || pause || !fenetre || !curseur || perime) return;
    const reduire = fenetre.matchMedia("(prefers-reduced-motion: reduce)");
    let id = 0;
    let precedent: number | null = null;
    const image = (temps: number) => {
      if (lecture.current !== curseur || modeleCourant.current !== revision) return;
      const avance = precedent === null ? 0 : Math.max(0, temps - precedent);
      precedent = temps;
      const { direction, dernierPoint, arrivee } = avancerLecture(curseur, norme(hote.deplacement(avance)));
      if (arrivee) {
        placerArret(apercu, arret + 1, direction ?? undefined);
        return;
      }
      const sol = reduire.matches ? dernierPoint : curseur.sol;
      if (direction && sol) hote.placer({ sol, direction, hauteurOeil: apercu.depart.hauteurOeil });
      id = fenetre.requestAnimationFrame(image);
    };
    id = fenetre.requestAnimationFrame(image);
    return () => fenetre.cancelAnimationFrame(id);
  }, [apercu, arret, hote, pause, perime, placerArret, revision]);

  const modifierEtapes = (suite: readonly Etape[], prochainFocus: string) => {
    focusEtape.current = prochainFocus;
    setEtapes(suite);
    setEtapesOuvertes(true);
    setResultatSauvegarde(null);
  };

  const permuter = (i: number, sens: -1 | 1) => {
    const j = i + sens;
    if (j < 0 || j >= etapes.length) return;
    const suite = [...etapes];
    const deplacee = suite[i]!;
    suite[i] = suite[j]!;
    suite[j] = deplacee;
    const commande = j === 0 ? "descendre" : j === suite.length - 1 ? "monter" : sens < 0 ? "monter" : "descendre";
    modifierEtapes(suite, `${deplacee.cle}-${commande}`);
  };

  const ouvrirApercu = () => {
    if (!resultat.ok || perime) return;
    hote.ouvrirLecteur();
    placerArret(resultat.valeur, 0);
    setPause(false);
    setListeApercuOuverte(false);
    setApercu(resultat.valeur);
    onApercu(true);
  };

  const enregistrer = () => {
    if (erreur || !estParcoursVisite(parcours) || !onEnregistrer) return;
    const suivante = onEnregistrer(revision, parcours);
    if (suivante) {
      setRevision(suivante);
      setLu(suivante.annotations?.parcoursVisite);
    }
    setResultatSauvegarde(suivante ? "planche.visite.designer.enregistre" : "planche.visite.designer.echec");
  };

  const reverifier = () => {
    setRevision(modele);
    setRevisionInvalidee(false);
    setResultatSauvegarde(null);
    setLu(sauve);
    retourApercu.current = true;
  };
  const prendreEnregistre = () => {
    setNom(sauve?.nom ?? "");
    setEtapes(sauve?.locaux.map((id) => ({ id, cle: prochaineCle.current++ })) ?? []);
    reverifier();
  };

  const liste = (
    <ol role="list" className="planche-parcours-etapes" aria-label={t("planche.visite.designer.etapes")}>
      {etapes.map(({ id, cle }, i) => {
        const nomEtape = nomLocal(id);
        const idNiveau = graphe.locaux.find((l) => l.id === id)?.niveau;
        const n = niveaux.find((item) => item.id === idNiveau);
        const position = i === 0 ? "planche.visite.depart" : i === etapes.length - 1 ? "planche.visite.designer.arrivee" : null;
        const idNom = `${etapesId}-${cle}`;
        const active = !!apercu && i === arret;
        const refusee = i === etapeRefusee;
        return (
          <li key={cle} aria-current={active ? "step" : undefined} data-refuse={refusee || undefined}>
            <div>
              <strong id={idNom} translate={modele.annotations?.locaux?.[id] ? "no" : undefined}>{nomEtape}</strong>
              <small>{n && <span translate="no">{n.nom}</span>}{position && <span>{t(position)}</span>}</small>
            </div>
            {!apercu && <div className="planche-parcours-actions-etape">
              <button type="button" aria-label={t("planche.visite.designer.monter")} aria-describedby={idNom} data-parcours-focus={`${cle}-monter`}
                disabled={i === 0} onClick={() => permuter(i, -1)}>{picto("monter")}</button>
              <button type="button" aria-label={t("planche.visite.designer.descendre")} aria-describedby={idNom} data-parcours-focus={`${cle}-descendre`}
                disabled={i === etapes.length - 1} onClick={() => permuter(i, 1)}>{picto("descendre")}</button>
              <button type="button" aria-label={t("planche.visite.designer.retirer")} aria-describedby={idNom} data-parcours-focus={`${cle}-retirer`}
                onClick={() => {
                  const suite = etapes.filter((_, j) => j !== i);
                  const voisine = suite[Math.min(i, suite.length - 1)];
                  modifierEtapes(suite, voisine ? `${voisine.cle}-retirer` : "ajouter");
                }}>{picto("retirer")}</button>
            </div>}
          </li>
        );
      })}
    </ol>
  );

  if (apercu) {
    const derniere = arret === etapes.length - 1;
    const position = <>{t("planche.visite.designer.position", { rang: String(arret + 1), total: String(etapes.length) })}, <span translate="no">{nomLocal(etapes[arret]!.id)}</span></>;
    return (
      <div className="planche-parcours" data-planche-parcours="apercu">
        <p className="sr-only" role="status" data-planche-parcours-arret={arret}>{position}</p>
        <div className="planche-parcours-lecture">
          <button type="button" aria-label={t("planche.visite.designer.precedent")} disabled={arret === 0}
            onClick={() => { placerArret(apercu, arret - 1); if (arret === 1) pauseBouton.current?.focus(); }}>{picto("precedent")}</button>
          <button ref={pauseBouton} type="button" aria-pressed={pause} aria-disabled={derniere}
            onClick={() => { if (!derniere) setPause((p) => !p); }}>
            {picto(pause ? "lire" : "pause")}{t(pause ? "planche.visite.reprendre" : "planche.visite.pause")}
          </button>
          <button type="button" aria-label={t("planche.visite.designer.suivant")} disabled={derniere}
            onClick={() => { placerArret(apercu, arret + 1); if (arret === etapes.length - 2) pauseBouton.current?.focus(); }}>{picto("suivant")}</button>
        </div>
        <SectionPliable nom="parcours-lecture" titre={t("planche.visite.designer.etapes")} resume={position}
          etat={{ ouverte: listeApercuOuverte, poser: setListeApercuOuverte }}>{liste}</SectionPliable>
        {pause && !derniere && <p role="status">{t("planche.visite.designer.suspendue")}</p>}
        <footer><button type="button" onClick={fermerApercu}>{picto("retour")}{t("planche.visite.designer.revenir")}</button></footer>
      </div>
    );
  }

  if (motifVide && !etapes.length) {
    return (
      <div className="planche-parcours" data-planche-parcours="vide">
        <p ref={motifFocus} tabIndex={-1} role="status">{t(motifVide)}</p>
        <footer><button type="button" onClick={onAnnuler}>{picto("retour")}{t("planche.visite.designer.annuler")}</button></footer>
      </div>
    );
  }

  return (
    <div ref={panneau} className="planche-parcours" data-planche-parcours="preparation">
      <label>
        {t("planche.visite.designer.nom")}
        <input ref={nomChamp} value={nom} maxLength={TEXTE_PLAN_MAX} onChange={(e) => { setNom(e.target.value); setResultatSauvegarde(null); }} />
      </label>
      <div className="planche-parcours-ajout">
        <label>
          {t("planche.visite.niveau")}
          <select value={niveau} disabled={!niveau} onChange={(e) => {
            setNiveauChoisi(e.target.value);
            setLocalChoisi("");
            localChamp.current?.focus();
          }}>
            {niveauxChoisis.map((n) => <option value={n.id} key={n.id} translate="no">{n.nom}</option>)}
          </select>
        </label>
        <label>
          {t("planche.visite.designer.local")}
          <select ref={localChamp} value={local} disabled={!local} onChange={(e) => setLocalChoisi(e.target.value)}>
            {candidats.map((l) => <option value={l.id} key={l.id} translate="no">{nomLocal(l.id)}</option>)}
          </select>
        </label>
        <button type="button" aria-label={t("planche.visite.designer.ajouter")} data-parcours-focus="ajouter" disabled={!local}
          onClick={() => {
            const cle = prochaineCle.current++;
            modifierEtapes([...etapes, { id: local, cle }], `${cle}-retirer`);
          }}>{picto("ajouter")}</button>
      </div>
      <SectionPliable nom="parcours-etapes" titre={t("planche.visite.designer.etapes")}
        etat={{ ouverte: etapesOuvertes, poser: setEtapesOuvertes }} alerte={etapeRefusee !== null}
        resume={etapes.length ? <span className="est-abregeable" translate="no">{etapes.map((e) => nomLocal(e.id)).join(" · ")}</span> : t("planche.visite.designer.aucune")}>
        {etapes.length ? liste : <p>{t("planche.visite.designer.incomplet")}</p>}
      </SectionPliable>
      {erreur && <p ref={motifFocus} tabIndex={-1} className="planche-parcours-motif" role="status">{picto("refus")}{t(erreur)}</p>}
      {conflit && <div className="planche-parcours-conflit" data-planche-parcours-conflit>
        <button ref={reverifierBouton} type="button" onClick={reverifier}>{t("planche.visite.designer.garder")}</button>
        <button type="button" onClick={prendreEnregistre}>{t("planche.visite.designer.prendre")}</button>
      </div>}
      {perime && !conflit && <button ref={reverifierBouton} type="button" onClick={reverifier}>{picto("ok")}{t("planche.visite.designer.reverifier")}</button>}
      {!perime && resultatSauvegarde && <p role="status">{picto(resultatSauvegarde === "planche.visite.designer.enregistre" ? "ok" : "refus")}{t(resultatSauvegarde)}</p>}
      {!onEnregistrer && <p role="status" data-planche-parcours-lecture-seule>{t("planche.visite.designer.lecture-seule")}</p>}
      {depart && <ConfirmationPanneau nom="parcours-sortie" texte={t("planche.visite.designer.non-enregistre")} confirmer={t("planche.visite.designer.sans-enregistrer")} annuler={t("planche.visite.designer.continuer")}
        onConfirmer={depart === "quitter" ? onQuitter : onAnnuler}
        onAnnuler={() => { setDepart(null); nomChamp.current?.focus({ preventScroll: true }); }} />}
      <footer hidden={!!depart}>
        <button type="button" onClick={() => partir("annuler")}>{picto("retour")}{t("planche.visite.designer.annuler")}</button>
        <button ref={apercuBouton} type="button" onClick={ouvrirApercu} disabled={!!erreur}>{picto("lire")}{t("planche.visite.designer.apercu")}</button>
        {onEnregistrer && <button type="button" className="planche-parcours-principal" onClick={enregistrer}
          disabled={!!erreur || !estParcoursVisite(parcours)}>{picto("enregistrer")}{t("planche.visite.designer.enregistrer")}</button>}
      </footer>
    </div>
  );
}
