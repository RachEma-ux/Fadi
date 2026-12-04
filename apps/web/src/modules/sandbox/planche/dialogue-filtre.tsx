/**
 * Famille F05, lot 1 (maquette validée le 29 novembre 2026, point 37) : encadré « Filtrer la sélection ». La sélection
 * courante est comptée par type, par état, par matière et par balise (`compterPourFiltre`, noyau pur) ; « Garder » ou
 * « Retirer » change la sélection aussitôt. Ctrl+Z, tant que l'encadré est ouvert, revient au geste précédent (la
 * sélection n'est pas dans l'historique du dessin). Les lignes à zéro ne s'affichent pas.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { type ComptesSelection, type CritereFiltre, ETATS_FILTRE, type Id, type LigneValeur, type Modele, TYPES_FILTRE, compterPourFiltre, filtrerSelection } from "@parcours/sandbox-planche-model";
import { type CleMessage, t } from "../messages";

export interface ProprietesDialogueFiltre {
  readonly modele: Modele;
  readonly selection: readonly Id[];
  /** Contexte ouvert (groupe ou composant) ; absent : racine. */
  readonly dans: Id | undefined;
  /** Pose la nouvelle sélection (vue, Info entité, barre d'actions suivent). */
  readonly onSelection: (ids: readonly Id[]) => void;
  readonly onFermer: () => void;
  /** Rebranche les écouteurs quand le portail de la Planche change de document. */
  readonly fenetreCle: string;
}

/** « 12 faces », « 4 objets » quand un seul genre, sinon « n éléments ». */
function compte(l: LigneValeur): string {
  if (l.faces === l.elements) return t("planche.filtre.compte.faces", { nombre: String(l.elements) });
  if (l.objets === l.elements) return t("planche.filtre.compte.objets", { nombre: String(l.elements) });
  return t("planche.filtre.compte.elements", { nombre: String(l.elements) });
}

function LigneCompte({ libelle, nombre, onGarder, onRetirer, cle }: { libelle: string; nombre: number; onGarder: () => void; onRetirer: () => void; cle: string }) {
  return (
    <li className="planche-filtre-ligne" data-planche-filtre-ligne={cle}>
      <span className="planche-filtre-nom">{libelle}</span>
      <b className="planche-filtre-nombre" data-planche-filtre-nombre={cle}>{nombre}</b>
      <button type="button" onClick={onGarder} title={t("planche.filtre.garder.titre", { ligne: libelle })} data-planche-filtre-garder={cle}>{t("planche.filtre.garder")}</button>
      <button type="button" onClick={onRetirer} title={t("planche.filtre.retirer.titre", { ligne: libelle })} data-planche-filtre-retirer={cle}>{t("planche.filtre.retirer")}</button>
    </li>
  );
}

function ChoixValeur({ genre, lignes, libelle, onFiltrer }: { genre: "materiau" | "balise"; lignes: readonly LigneValeur[]; libelle: (l: LigneValeur) => string; onFiltrer: (id: Id | null, garder: boolean) => void }) {
  const [choix, setChoix] = useState(0);
  const i = Math.min(choix, lignes.length - 1);
  const l = lignes[i];
  if (!l) return null;
  return (
    <div className="planche-filtre-valeur" data-planche-filtre-valeur={genre}>
      <select value={i} onChange={(e) => setChoix(Number(e.target.value))} aria-label={t(genre === "materiau" ? "planche.info.materiau" : "planche.info.balise")} data-planche-filtre-choix={genre}>
        {lignes.map((x, k) => (
          <option key={x.id ?? "-"} value={k}>{libelle(x)}</option>
        ))}
      </select>
      <button type="button" onClick={() => onFiltrer(l.id, true)} title={t("planche.filtre.garder.titre", { ligne: libelle(l) })} data-planche-filtre-garder={genre}>{t("planche.filtre.garder")}</button>
      <button type="button" onClick={() => onFiltrer(l.id, false)} title={t("planche.filtre.retirer.titre", { ligne: libelle(l) })} data-planche-filtre-retirer={genre}>{t("planche.filtre.retirer")}</button>
    </div>
  );
}

export function DialogueFiltre({ modele, selection, dans, onSelection, onFermer, fenetreCle }: ProprietesDialogueFiltre) {
  const comptes: ComptesSelection = useMemo(() => compterPourFiltre(modele, selection, dans), [modele, selection, dans]);
  // Gestes précédents de l'encadré : Ctrl+Z y revient, un à un.
  const pile = useRef<(readonly Id[])[]>([]);
  const etat = useRef({ selection, onSelection, onFermer });
  etat.current = { selection, onSelection, onFermer };
  const dialogue = useRef<HTMLDivElement | null>(null);
  const fermer = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const encadre = dialogue.current;
    const hote = encadre?.ownerDocument.defaultView;
    if (!encadre || !hote) return;
    fermer.current?.focus();
    // Intercepter avant le clavier du dessin, même si un bouton filtré disparaît et rend le focus au document.
    // Ne pas annuler les actions natives des contrôles (Entrée, Espace, flèches du select).
    const surTouche = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        etat.current.onFermer();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        const avant = pile.current.pop();
        if (avant) etat.current.onSelection(avant);
      } else if (e.key === "Tab") {
        const controles = Array.from(encadre.querySelectorAll<HTMLElement>("button:not(:disabled), select:not(:disabled)"));
        const premier = controles[0];
        const dernier = controles[controles.length - 1];
        const actif = encadre.ownerDocument.activeElement;
        if (!encadre.contains(actif) || (e.shiftKey ? actif === premier : actif === dernier)) {
          e.preventDefault();
          (e.shiftKey ? dernier : premier)?.focus();
        }
      }
    };
    const garderCollage = (e: ClipboardEvent) => e.stopPropagation();
    hote.addEventListener("keydown", surTouche, true);
    hote.addEventListener("paste", garderCollage, true);
    return () => {
      hote.removeEventListener("keydown", surTouche, true);
      hote.removeEventListener("paste", garderCollage, true);
    };
  }, [fenetreCle]);
  const filtrer = (k: CritereFiltre, garder: boolean) => {
    pile.current.push(selection);
    onSelection(filtrerSelection(modele, selection, k, garder, dans));
  };
  const nomMateriau = (id: Id | null) => (id === null ? t("planche.filtre.par-defaut") : modele.annotations?.materiaux[id]?.nom ?? id);
  const nomBalise = (id: Id | null) => (id === null ? t("planche.filtre.sans-balise") : modele.annotations?.balises[id]?.nom ?? id);
  const types = TYPES_FILTRE.filter((k) => comptes.types[k] > 0);
  const etats = ETATS_FILTRE.filter((k) => comptes.etats[k] > 0);
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div ref={dialogue} className="planche-recherche planche-dialogue planche-filtre" role="dialog" aria-modal="true" aria-label={t("planche.filtre.titre")} data-planche-filtre>
        <h3>{t("planche.filtre.titre")}</h3>
        <p className="inspecteur-aide" data-planche-filtre-total={comptes.total}>
          {comptes.total === 0 ? t("planche.filtre.vide") : comptes.total === 1 ? t("planche.filtre.aide.un") : t("planche.filtre.aide", { nombre: String(comptes.total) })}
        </p>
        {types.length > 0 && (
          <>
            <div className="planche-filtre-titre">{t("planche.filtre.types")}</div>
            <ul className="planche-filtre-liste">
              {types.map((k) => (
                <LigneCompte key={k} cle={k} libelle={t(`planche.filtre.type.${k}` as CleMessage)} nombre={comptes.types[k]} onGarder={() => filtrer({ genre: "type", type: k }, true)} onRetirer={() => filtrer({ genre: "type", type: k }, false)} />
              ))}
            </ul>
          </>
        )}
        {comptes.total > 0 && (
          <>
            <div className="planche-filtre-titre">{t("planche.filtre.etats")}</div>
            {etats.length === 0 ? (
              <p className="inspecteur-aide" data-planche-filtre-etats="aucun">{t("planche.filtre.etats.aucun")}</p>
            ) : (
              <ul className="planche-filtre-liste">
                {etats.map((k) => (
                  <LigneCompte key={k} cle={k} libelle={t(`planche.filtre.etat.${k}` as CleMessage)} nombre={comptes.etats[k]} onGarder={() => filtrer({ genre: "etat", etat: k }, true)} onRetirer={() => filtrer({ genre: "etat", etat: k }, false)} />
                ))}
              </ul>
            )}
            <div className="planche-filtre-titre">{t("planche.filtre.valeurs")}</div>
            <ChoixValeur genre="materiau" lignes={comptes.materiaux} libelle={(l) => t("planche.filtre.materiau", { nom: nomMateriau(l.id), compte: compte(l) })} onFiltrer={(id, g) => filtrer({ genre: "materiau", materiau: id }, g)} />
            <ChoixValeur genre="balise" lignes={comptes.balises} libelle={(l) => t("planche.filtre.balise", { nom: nomBalise(l.id), compte: compte(l) })} onFiltrer={(id, g) => filtrer({ genre: "balise", balise: id }, g)} />
          </>
        )}
        <div className="planche-filtre-actions">
          <button type="button" ref={fermer} onClick={onFermer} data-planche-filtre-fermer>{t("planche.filtre.fermer")}</button>
        </div>
      </div>
    </div>
  );
}
