/**
 * Panneau « Plan de vol » (cas 4, lot C2, volet P, étape 1 ; « C2 Note 1 » ; maquettes `c2-p1a-plan-de-vol.png` et
 * `c2-p1b-apercu.jpg`, accord du maître d'ouvrage du 29.11.2026, 22 h 38) : story-board calculé depuis la Planche (un
 * plan par ligne : numéro, vignette, titre, détail, plage de progression), plans sautés avec leur motif, porte d'entrée à
 * désigner s'il y en a plusieurs, puis Lire l'aperçu, Recalculer et Accepter.
 * La frise de progression (bas de la vue) et le bandeau de lecture (haut de la vue) sont dans ce fichier.
 *
 * Designer de présentation (voie A, lot A16a ; plan et maquette visés le 20.12.2026) : une ligne de scène porte le badge
 * « Scène » ; sous le plan choisi, Monter, Descendre et Retirer ; « Ajouter une scène » ouvre dans le panneau la liste de
 * « Mes scènes » (dossiers, scène déjà présente ou parallèle désactivée avec son motif), fermée par Échap.
 */
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { t, type CleMessage } from "../messages";
import { ConfirmationPanneau } from "./confirmation-panneau";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { SectionAssistantVol } from "./assistant-vol";
import { COMMANDES_PLAN_DE_VOL, type Disponibilite, type IdCommandePlanDeVol } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface LignePlanDeVol {
  readonly titre: string;
  readonly detail: string;
  /** « 0,36–0,50 ». */
  readonly plage: string;
  readonly vignette: string | null;
  /** Plan ajouté depuis « Mes scènes » (A16a) : badge « Scène ». */
  readonly scene?: boolean;
  /** Le plan vise un objet qui n'est plus dans le dessin. */
  readonly absent?: boolean;
}

/** Ligne de la liste d'ajout (A16a) : en-tête de dossier ou scène de « Mes scènes ». */
export type LigneAjoutVol =
  | { readonly genre: "dossier"; readonly id: string; readonly libelle: string }
  | { readonly genre: "scene"; readonly id: string; readonly nom: string; readonly vignette: string | null; readonly ajoutable: boolean; readonly note: string | null; readonly parallele: boolean };

function ListeAjoutScenes({ titre, lignes, onAjouter, onFermer }: { titre: string; lignes: readonly LigneAjoutVol[]; onAjouter: (id: string) => void; onFermer: () => void }) {
  const racine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Sans scène ajoutable, le focus va au bouton Fermer : Échap doit toujours pouvoir fermer la liste.
    const premiere = racine.current?.querySelector<HTMLButtonElement>("button[data-planche-vol-ajout-scene]:not([disabled])");
    (premiere ?? racine.current?.querySelector<HTMLButtonElement>("[data-planche-vol-ajout-fermer]"))?.focus();
  }, []);
  return (
    <div
      className="planche-plan-de-vol-ajout"
      ref={racine}
      data-planche-vol-ajout
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onFermer();
      }}
    >
      <div className="planche-plan-de-vol-ajout-tete">
        <Pictogramme picto={commande("ajouter-scene-vol").picto} />
        <b>{titre}</b>
        <button type="button" className="planche-plan-de-vol-ajout-fermer" onClick={onFermer} title={`${t("planche.vol.ajout.fermer")} (${t("planche.vol.touche.echap")})`} aria-label={t("planche.vol.ajout.fermer")} data-planche-vol-ajout-fermer>
          <IconeSandbox nom="fermer" />
        </button>
      </div>
      <ul aria-label={t("planche.vol.ajout.liste")}>
        {lignes.map((l) =>
          l.genre === "dossier" ? (
            <li key={`d:${l.id}`} className="planche-plan-de-vol-ajout-dossier" translate="no" data-planche-vol-ajout-dossier={l.id}>
              {l.libelle}
            </li>
          ) : (
            <li key={`s:${l.id}`}>
              <button type="button" disabled={!l.ajoutable} className={l.parallele ? "est-refusee" : undefined} onClick={() => onAjouter(l.id)} data-planche-vol-ajout-scene={l.id} data-etat={l.ajoutable ? "ajoutable" : l.parallele ? "parallele" : "deja"}>
                {l.vignette ? <img className="planche-plan-de-vol-vignette" src={l.vignette} alt="" /> : <span className="planche-plan-de-vol-vignette" aria-hidden="true" />}
                <span className="planche-plan-de-vol-ajout-nom" translate="no">{l.nom}</span>
                {l.note && (
                  <small>
                    {l.parallele && <IconeSandbox nom="constatAttention" />} {l.note}
                  </small>
                )}
              </button>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

const commande = (id: IdCommandePlanDeVol) => COMMANDES_PLAN_DE_VOL.find((c) => c.id === id)!;
const touche = (id: IdCommandePlanDeVol) => commande(id).raccourci.split(",").pop()!.trim();

function BoutonVol({ id, executer, disponibilite, principal, avecTouche, icone, texte }: { texte?: CleMessage; id: IdCommandePlanDeVol; executer: (id: IdCommandePlanDeVol) => void; disponibilite: (id: IdCommandePlanDeVol) => Disponibilite; principal?: boolean; avecTouche?: boolean; icone?: boolean }) {
  const c = commande(id);
  const d = disponibilite(id);
  return (
    <button
      type="button"
      className={principal ? "est-principal" : undefined}
      disabled={!d.disponible}
      title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}
      aria-label={t(c.libelle)}
      onClick={() => executer(id)}
      data-planche-commande={id}
    >
      <Pictogramme picto={c.picto} />
      {!icone && ` ${t(texte ?? c.libelle)}`}
      {avecTouche && <kbd>{afficherRaccourci(`Maj+M, ${touche(id)}`)}</kbd>}
    </button>
  );
}

export function PanneauPlanDeVol({
  lignes,
  courant,
  onChoisir,
  sautes,
  avertissement,
  absents,
  portes,
  entree,
  onEntree,
  accepte,
  lecture,
  onArreter,
  onPleinEcran,
  executer,
  disponibilite,
  ajout = null,
  onAjouter,
  onFermerAjout,
  signalements = [],
  confirmationRecalcul = null,
  assistant = null,
}: {
  /** Section « Assistant » (AP-2) ; `null` = Planche en lecture seule. */
  assistant?: Omit<ComponentProps<typeof SectionAssistantVol>, "bouton" | "cachee"> | null;
  lignes: readonly LignePlanDeVol[];
  courant: number | null;
  onChoisir: (i: number) => void;
  sautes: string;
  avertissement: string | null;
  /** Numéros des plans dont l'objet a disparu (« 3 », « 3 et 5 ») et leur nombre ; `null` : aucun. */
  absents: { readonly nombre: number; readonly plans: string } | null;
  /** Portes du modèle quand il y en a plusieurs (désignation de l'entrée) ; `null` sinon. */
  portes: readonly { readonly cle: string; readonly libelle: string }[] | null;
  entree: string;
  onEntree: (cle: string) => void;
  accepte: boolean;
  lecture: boolean;
  onArreter: () => void;
  onPleinEcran: () => void;
  executer: (id: IdCommandePlanDeVol) => void;
  disponibilite: (id: IdCommandePlanDeVol) => Disponibilite;
  /** Liste d'ajout ouverte (A16a) : titre et lignes ; `null` = fermée. */
  ajout?: { readonly titre: string; readonly lignes: readonly LigneAjoutVol[] } | null;
  onAjouter?: (id: string) => void;
  onFermerAjout?: () => void;
  /** Signalements du designer (champ de la scène différent du vol), un par ligne. */
  signalements?: readonly string[];
  /** Confirmation en ligne de « Recalculer » quand des scènes ajoutées seraient retirées (A16a) ; `null` = aucune. */
  confirmationRecalcul?: { readonly texte: string; readonly onConfirmer: () => void; readonly onAnnuler: () => void } | null;
}) {
  const liste = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (courant === null) return;
    liste.current?.querySelector(`[data-planche-vol-plan="${courant + 1}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [courant]);
  return (
    <div className="planche-controle planche-plan-de-vol" data-planche-plan-de-vol={lecture ? "lecture" : "edition"}>
      <p className="inspecteur-aide">{t(lecture ? "planche.vol.aide.lecture" : accepte ? "planche.vol.aide.accepte" : "planche.vol.aide")}</p>
      {portes && !lecture && (
        <label className="planche-plan-de-vol-entree">
          {t("planche.vol.entree")}
          <select value={entree} onKeyDown={arreter} onChange={(e) => onEntree(e.target.value)} data-planche-vol-entree>
            <option value="">{t("planche.vol.entree.choisir")}</option>
            {portes.map((p) => (
              <option key={p.cle} value={p.cle}>
                {p.libelle}
              </option>
            ))}
          </select>
        </label>
      )}
      {absents && (
        <div className="planche-avis-objet" role="status" data-planche-vol-absents={absents.nombre}>
          <IconeSandbox nom="constatAttention" />
          <p><b>{t(absents.nombre === 1 ? "planche.vol.absents.un" : "planche.vol.absents", { plans: absents.plans })}</b><br />{t(absents.nombre === 1 ? "planche.vol.absents.suite.un" : "planche.vol.absents.suite")}</p>
        </div>
      )}
      <ol className="planche-plan-de-vol-liste" aria-label={t("planche.vol.liste")} ref={liste}>
        {lignes.map((l, i) => (
          <li key={i} className={i === courant ? "est-courant" : undefined} data-planche-vol-plan={i + 1}>
            <button type="button" onClick={() => onChoisir(i)} aria-current={i === courant ? "step" : undefined}>
              <span className="planche-plan-de-vol-numero">{i + 1}</span>
              {!lecture && (l.vignette ? <img className="planche-plan-de-vol-vignette" src={l.vignette} alt="" /> : <span className="planche-plan-de-vol-vignette" aria-hidden="true" />)}
              <span className="planche-plan-de-vol-texte">
                <b>{l.titre}</b>
                {l.scene && (
                  <span className="planche-plan-de-vol-badge" data-planche-vol-badge-scene>
                    <IconeSandbox nom="volScene" /> {t("planche.vol.badge.scene")}
                  </span>
                )}
                <small>{l.absent && <IconeSandbox nom="constatAttention" />}{l.detail}</small>
              </span>
              <span className="planche-plan-de-vol-plage">{l.plage}</span>
            </button>
            {!lecture && i === courant && (
              <span className="planche-plan-de-vol-actions" role="group" aria-label={t("planche.vol.barre")} data-planche-vol-actions>
                <BoutonVol id="monter-plan-vol" executer={executer} disponibilite={disponibilite} icone />
                <BoutonVol id="descendre-plan-vol" executer={executer} disponibilite={disponibilite} icone />
                <BoutonVol id="retirer-plan-vol" executer={executer} disponibilite={disponibilite} icone />
              </span>
            )}
          </li>
        ))}
      </ol>
      {!lecture && ajout && onAjouter && onFermerAjout && <ListeAjoutScenes titre={ajout.titre} lignes={ajout.lignes} onAjouter={onAjouter} onFermer={onFermerAjout} />}
      {!lecture &&
        signalements.map((x) => (
          <p key={x} className="inspecteur-aide planche-plan-de-vol-avertissement" role="status" data-planche-vol-champ>
            <IconeSandbox nom="constatAttention" /> {x}
          </p>
        ))}
      {avertissement && <p className="inspecteur-aide planche-plan-de-vol-avertissement" role="status" data-planche-vol-avertissement>{avertissement}</p>}
      {!lecture && <p className="inspecteur-aide" data-planche-vol-sautes>{sautes}</p>}
      {!lecture && confirmationRecalcul && (
        <ConfirmationPanneau nom="vol-recalcul" texte={confirmationRecalcul.texte} confirmer={t("planche.vol.recalculer.confirmer.oui")} onConfirmer={confirmationRecalcul.onConfirmer} onAnnuler={confirmationRecalcul.onAnnuler} />
      )}
      <div className="planche-debit-barre planche-plan-de-vol-barre" role="toolbar" aria-label={t("planche.vol.barre")}>
        {lecture ? (
          <>
            <button type="button" onClick={onArreter} title={`${t("planche.vol.arreter")} (${t("planche.vol.touche.echap")})`} data-planche-vol-arreter>
              <IconeSandbox nom="volArreter" /> {t("planche.vol.arreter")}
            </button>
            <button type="button" onClick={onPleinEcran} title={`${t("planche.vol.plein-ecran")} (F)`} data-planche-vol-plein-ecran>
              <IconeSandbox nom="volPleinEcran" /> {t("planche.vol.plein-ecran")}
            </button>
          </>
        ) : (
          <>
            <BoutonVol id="ajouter-scene-vol" executer={executer} disponibilite={disponibilite} avecTouche />
            <BoutonVol id="lire-plan-de-vol" executer={executer} disponibilite={disponibilite} avecTouche />
            <BoutonVol id="recalculer-plan-de-vol" executer={executer} disponibilite={disponibilite} />
          </>
        )}
        <BoutonVol id="accepter-plan-de-vol" executer={executer} disponibilite={disponibilite} principal />
      </div>
      {assistant && (
        <SectionAssistantVol {...assistant} cachee={lecture} bouton={(id, texte, principal) => <BoutonVol key={id} id={id} texte={texte} principal={principal} executer={executer} disponibilite={disponibilite} />} />
      )}
    </div>
  );
}

/** Plage d'un plan, en pourcentage entier de la présentation : « 0 à 33 % ». */
export const plageEnPourcent = (p: { readonly debut: number; readonly fin: number }) =>
  t("planche.vol.plage", { debut: String(Math.round(p.debut * 100)), fin: String(Math.round(p.fin * 100)) });

/**
 * Frise de la progression 0 → 1, en bas de la vue : un segment par plan (largeur = sa plage), une séparation glissable
 * entre deux plans pour en régler la durée (appliquée au lâcher), et le curseur de la progression en lecture.
 */
export function FrisePlanDeVol({
  plages,
  titres,
  courant,
  progression,
  onChoisir,
  onSeparation,
  modifiable,
}: {
  plages: readonly { readonly debut: number; readonly fin: number }[];
  titres: readonly string[];
  courant: number | null;
  progression: number | null;
  onChoisir: (i: number) => void;
  /** `i` : le plan qui suit la séparation (convention de `reglerSeparation`). */
  onSeparation: (i: number, t: number) => void;
  modifiable: boolean;
}) {
  const barre = useRef<HTMLDivElement>(null);
  const [glisse, setGlisse] = useState<{ i: number; t: number } | null>(null);
  const bornes = plages.map((p, i) => (glisse && i === glisse.i ? { debut: p.debut, fin: glisse.t } : glisse && i === glisse.i + 1 ? { debut: glisse.t, fin: p.fin } : p));
  const pc = (x: number) => `${(x * 100).toFixed(3)}%`;
  const lireT = (clientX: number) => {
    const r = barre.current?.getBoundingClientRect();
    return r && r.width > 0 ? Math.min(1, Math.max(0, (clientX - r.left) / r.width)) : 0;
  };
  return (
    <div className="planche-frise-vol" data-planche-frise-vol>
      <div className="planche-frise-vol-barre" ref={barre}>
        {bornes.map((p, i) => (
          <button
            key={i}
            type="button"
            className={`planche-frise-vol-plan${i === courant ? " est-courant" : ""}`}
            style={{ left: pc(p.debut), width: pc(p.fin - p.debut) }}
            title={t("planche.vol.frise.plan", { n: String(i + 1), titre: titres[i] ?? "", plage: plageEnPourcent(p) })}
            onClick={() => onChoisir(i)}
            data-planche-frise-plan={i + 1}
          >
            {i + 1}
          </button>
        ))}
        {modifiable &&
          bornes.slice(0, -1).map((p, i) => (
            <span
              key={`s${i}`}
              className="planche-frise-vol-separation"
              style={{ left: pc(p.fin) }}
              role="separator"
              aria-orientation="vertical"
              aria-label={t("planche.vol.frise.separation", { a: String(i + 1), b: String(i + 2) })}
              aria-valuenow={Math.round(p.fin * 100)}
              data-planche-frise-separation={i + 1}
              onPointerDown={(e) => {
                e.preventDefault();
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                setGlisse({ i, t: p.fin });
              }}
              onPointerMove={(e) => {
                if (!glisse || glisse.i !== i) return;
                const a = plages[i]!.debut;
                const b = plages[i + 1]!.fin;
                setGlisse({ i, t: Math.min(b - 0.02, Math.max(a + 0.02, lireT(e.clientX))) });
              }}
              onPointerUp={() => {
                if (glisse && glisse.i === i) onSeparation(i + 1, glisse.t);
                setGlisse(null);
              }}
              onPointerCancel={() => setGlisse(null)}
            />
          ))}
        {progression !== null && <span className="planche-frise-vol-curseur" style={{ left: pc(progression) }} data-planche-frise-curseur aria-hidden="true" />}
      </div>
      <div className="planche-frise-vol-legende">
        <span>{t("planche.vol.pourcent", { n: "0" })}</span>
        <span>{t("planche.vol.frise")}</span>
        <span>{t("planche.vol.pourcent", { n: "100" })}</span>
      </div>
    </div>
  );
}

/** Bandeau de lecture, en haut de la vue : plan précédent, pause / lecture, plan suivant, plan en cours, aide. */
export function BandeauLecturePlanDeVol({ i, n, titre, enPause, onPrecedent, onPause, onSuivant }: { i: number; n: number; titre: string; enPause: boolean; onPrecedent: () => void; onPause: () => void; onSuivant: () => void }) {
  return (
    <div className="planche-bandeau-vol" role="toolbar" aria-label={t("planche.vol.barre")} data-planche-bandeau-vol>
      <button type="button" onClick={onPrecedent} aria-label={t("planche.vol.precedent")} title={`${t("planche.vol.precedent")} (${t("planche.vol.touche.gauche")})`} data-planche-vol-precedent>
        <IconeSandbox nom="volPrecedent" />
      </button>
      <button type="button" onClick={onPause} aria-label={t(enPause ? "planche.vol.jouer" : "planche.vol.pause")} title={`${t(enPause ? "planche.vol.jouer" : "planche.vol.pause")} (${afficherRaccourci("Espace")})`} data-planche-vol-pause={enPause ? "pause" : "lecture"}>
        <IconeSandbox nom={enPause ? "volLecture" : "volPause"} />
      </button>
      <button type="button" onClick={onSuivant} aria-label={t("planche.vol.suivant")} title={`${t("planche.vol.suivant")} (${t("planche.vol.touche.droite")})`} data-planche-vol-suivant>
        <IconeSandbox nom="volSuivant" />
      </button>
      <span data-planche-vol-bandeau-plan>{t("planche.vol.bandeau", { i: String(i + 1), n: String(n), titre })}</span>
      <small>{t("planche.vol.bandeau.aide")}</small>
    </div>
  );
}
