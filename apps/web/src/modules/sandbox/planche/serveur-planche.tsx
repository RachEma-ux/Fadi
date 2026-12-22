/**
 * Ce que la personne voit de l'enregistrement sur le serveur (lot 7, écart 7 de l'audit des extensions ; maquettes
 * validées par le maître d'ouvrage le 29.11.2026) : le dialogue de conflit (trois choix, ce que contient chaque version ;
 * celle qui n'est pas gardée est d'abord rangée dans « Versions et jalons ») et le
 * bandeau de refus (motif nommé, « Détails »). Composants purs : la Planche exécute les choix.
 */
import { useEffect, useRef, useState } from "react";
import type { ContenuDessin } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { dateHeureServeur } from "./informations-planche";
import type { EtatServeur } from "./synchro-serveur";

type Conflit = Extract<EtatServeur, { genre: "conflit" }>;
type Refus = Extract<EtatServeur, { genre: "refus" }>;

/** Nom de la copie gardée par « Garder les deux ». */
export const nomCopieNavigateur = (nom: string): string => t("planche.serveur.conflit.copie", { nom });

/** Nombre écrit en français : la traduction de l'interface le convertit. */
const compte = (n: number, un: "objet" | "face" | "arete"): string => t(n > 1 ? `planche.serveur.contenu.${un}s` : `planche.serveur.contenu.${un}`, { nombre: n.toLocaleString("fr-FR") });

/** « 3 objets, 2 faces hors objet », « vide » ; les arêtes seules sont comptées quand elles ne portent aucune face. */
export function texteContenu(c: ContenuDessin): string {
  if (c.vide) return t("planche.serveur.contenu.vide");
  const parts = [...(c.objets > 0 ? [compte(c.objets, "objet")] : []), ...(c.faces > 0 ? [compte(c.faces, "face")] : c.aretes > 0 ? [compte(c.aretes, "arete")] : [])];
  return parts.length > 0 ? parts.join(", ") : t("planche.serveur.contenu.reglages");
}

/** Une version du conflit : contenu et date ; `contenu` null = pas encore lu, « illisible » = lecture échouée. */
export interface VersionConflit { readonly contenu: ContenuDessin | "illisible" | null; readonly date: string }

function LigneVersion({ cle, titre, version }: { cle: string; titre: string; version: VersionConflit }) {
  const q = dateHeureServeur(version.date);
  const contenu = version.contenu === null ? t("planche.serveur.contenu.lecture") : version.contenu === "illisible" ? t("planche.serveur.contenu.illisible") : texteContenu(version.contenu);
  return (
    <div data-planche-serveur-version={cle} data-vide={typeof version.contenu === "object" && version.contenu?.vide ? "" : undefined}>
      <dt>{titre}</dt>
      <dd><b>{contenu}</b>{q && <>{", "}<span>{t("planche.serveur.contenu.date", q)}</span></>}</dd>
    </div>
  );
}

export function DialogueConflitServeur({ nom, conflit, ici, serveur, occupe, echec, onRelire, onDeux, onMienne, onServeur }: {
  nom: string;
  conflit: Conflit & { readonly serveur: NonNullable<Conflit["serveur"]> };
  ici: VersionConflit;
  serveur: VersionConflit;
  occupe: boolean;
  /** Motif d'un choix qui n'a rien changé : version du serveur non lue, ou mise de côté impossible. */
  echec: "lecture" | "cote" | null;
  /** Dessin d'ici non relu (`ici.contenu` « illisible ») : seule cette relecture est proposée. */
  onRelire(): void;
  onDeux(): void;
  onMienne(): void;
  onServeur(): void;
}) {
  // Le titre prend le clavier : le dialogue s'ouvre en haut, même quand il défile (téléphone).
  const titre = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => titre.current?.focus(), []);
  // Tab et Maj+Tab restent dans le dialogue ; un appui à côté a pu rendre le clavier à la page, Tab l'y ramène.
  useEffect(() => {
    const boite = titre.current?.closest<HTMLElement>("[role=alertdialog]");
    const page = boite?.ownerDocument;
    if (!boite || !page) return;
    const tabuler = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const boutons = [...boite.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
      const i = boutons.indexOf(page.activeElement as HTMLButtonElement);
      e.preventDefault();
      e.stopPropagation();
      (boutons[i < 0 ? (e.shiftKey ? boutons.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + boutons.length) % boutons.length] ?? titre.current)?.focus();
    };
    page.addEventListener("keydown", tabuler, true);
    return () => page.removeEventListener("keydown", tabuler, true);
  }, []);
  const illisible = ici.contenu === "illisible";
  // Un dessin vide n'a rien à garder à part : aucune copie vide n'est proposée.
  const copiable = !(typeof ici.contenu === "object" && ici.contenu?.vide);
  const choix = (cle: "deux" | "mienne" | "serveur", principal: boolean, effet: string, onClick: () => void) => (
    <button type="button" className={principal ? "button-primary" : "button-secondary"} disabled={occupe} onClick={onClick} data-planche-serveur-choix={cle}>
      <b>{t(`planche.serveur.conflit.${cle}`)}</b>
      <span>{effet}</span>
    </button>
  );
  return (
    <div className="planche-serveur-fond" data-planche-serveur-conflit>
      <div className="planche-serveur-dialogue" role="alertdialog" aria-modal="true" aria-labelledby="planche-serveur-conflit-titre" aria-describedby="planche-serveur-conflit-texte">
        <h2 id="planche-serveur-conflit-titre" ref={titre} tabIndex={-1}>{t("planche.serveur.conflit.titre")}</h2>
        <div id="planche-serveur-conflit-texte">
          <p>{conflit.versionBase > 0 ? t("planche.serveur.conflit.base", { version: String(conflit.serveur.version), base: String(conflit.versionBase) }) : t("planche.serveur.conflit.jamais", { version: String(conflit.serveur.version) })}</p>
          <dl className="planche-serveur-versions" aria-live="polite">
            <LigneVersion cle="ici" titre={t("planche.serveur.conflit.ici")} version={ici} />
            <LigneVersion cle="serveur" titre={t("planche.serveur.conflit.la-bas")} version={serveur} />
          </dl>
          {!illisible && <p className="planche-serveur-doux" data-planche-serveur-assurance>{t("planche.serveur.conflit.assurance")}</p>}
        </div>
        {illisible && <p role="alert" data-planche-serveur-illisible>{t("planche.serveur.conflit.illisible")}</p>}
        {!illisible && echec && <p role="alert" data-planche-serveur-echec={echec}>{t(echec === "cote" ? "planche.serveur.conflit.echec-cote" : "planche.serveur.conflit.echec")}</p>}
        {illisible ? (
          <div className="planche-serveur-choix">
            <button type="button" className="button-primary" onClick={onRelire} data-planche-serveur-relire>{t("planche.serveur.conflit.relire")}</button>
          </div>
        ) : (
          <div className="planche-serveur-choix">
            {copiable && choix("deux", true, t("planche.serveur.conflit.deux.effet", { copie: nomCopieNavigateur(nom) }), onDeux)}
            {choix("mienne", false, t("planche.serveur.conflit.mienne.effet", { version: String(conflit.serveur.version + 1) }), onMienne)}
            {choix("serveur", !copiable, t("planche.serveur.conflit.serveur.effet"), onServeur)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Mo à deux décimales, arrondi au-dessus : un dessin à peine trop lourd ne s'affiche pas au poids de la limite. */
const poidsEnMo = (octets: number): string => (Math.ceil((octets / (1024 * 1024)) * 100) / 100).toLocaleString(NOMBRES, { maximumFractionDigits: 2 });

export function BandeauRefusServeur({ refus }: { refus: Refus }) {
  const [details, setDetails] = useState(false);
  const op = refus.operation;
  const poids = refus.poids ? { taille: poidsEnMo(refus.poids.octets), limite: refus.poids.limite === null ? null : poidsEnMo(refus.poids.limite) } : null;
  const texte = poids ? (poids.limite === null ? t("planche.serveur.refus.taille-sans-limite", { taille: poids.taille }) : t("planche.serveur.refus.taille", { taille: poids.taille, limite: poids.limite })) : op ? t(`planche.serveur.refus.${op.motif}`, { operation: op.nom }) : t("planche.serveur.refus.champ", { champ: refus.champ ?? "modele" });
  const resume = poids ? (poids.limite === null ? t("planche.serveur.refus.resume.taille-sans-limite", { taille: poids.taille }) : t("planche.serveur.refus.resume.taille", { taille: poids.taille, limite: poids.limite })) : t("planche.serveur.refus.resume");
  return (
    <div className="planche-sauvegarde-erreur planche-serveur-refus" role="alert" data-planche-serveur-refus={poids ? "taille" : op?.motif ?? "champ"}>
      <button type="button" className="planche-serveur-resume" aria-expanded={details} onClick={() => setDetails((d) => !d)} data-planche-serveur-details>
        <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
        <span>{resume}</span>
      </button>
      {details && (
        <div className="planche-serveur-explication" tabIndex={0} role="region" aria-label={t("planche.serveur.refus.details")}>
          <p>{texte}</p>
          <p className="planche-serveur-doux" data-planche-serveur-detail>
          {poids ? t("planche.serveur.refus.detail.taille") : <>{op ? t("planche.serveur.refus.detail.operation", { extension: op.extension, operation: op.nom }) : t("planche.serveur.refus.detail.champ", { champ: refus.champ ?? "modele" })} {t("planche.serveur.refus.detail.regle")}</>}
          </p>
        </div>
      )}
    </div>
  );
}
