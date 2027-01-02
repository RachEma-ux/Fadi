/**
 * Page « Informations » de la Planche (menu de la Planche), dans le style de la page Informations d'Excel : à gauche
 * des cartes « bouton + titre + explication », à droite les propriétés (taille, nom, niveau, dates). Composant pur :
 * il reçoit les chiffres et les rappels ; la Planche exécute. Rien n'est inventé : chaque ligne est mesurée (contenu,
 * taille du document enregistré) ou déclarée par l'utilisateur (nom, niveau de référence).
 */
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { formaterDateJournal, type EntreeJournal } from "./journal-planche";
import type { InfoPlanche } from "./registre-planches";
import type { EtatSauvegarde } from "./sauvegarde-brouillon";
import type { EtatServeur } from "./synchro-serveur";
import type { EtudeRecue } from "./planches-client";
import { BORNES_PLANCHE_SERVEUR } from "@parcours/sandbox-planche-model";

/** Date et heure locales d'un instant du serveur (« 29.11.2026 », « 05:12 ») ; `null` si illisible. */
export function dateHeureServeur(iso: string): { readonly date: string; readonly heure: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (x: number) => String(x).padStart(2, "0");
  return { date: `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`, heure: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

/**
 * État d'enregistrement de la carte « Gérer » (lot 7, maquette validée le 29.11.2026) : celui du navigateur, et, une
 * fois le dessin écrit ici, celui du serveur (version et date, ou envoi en attente hors ligne).
 */
export function texteEnregistrement(etat: EtatSauvegarde, serveur: EtatServeur): string {
  if (etat !== "enregistre") return t(`planche.sauvegarde.${etat}`);
  switch (serveur.genre) {
    case "inconnu":
      return t("planche.sauvegarde.enregistre");
    case "enregistre": {
      const q = dateHeureServeur(serveur.modifieLe);
      return q ? t("planche.serveur.enregistre", { version: String(serveur.version), ...q }) : t("planche.sauvegarde.enregistre");
    }
    case "limite":
      return t("planche.serveur.limite", { max: String(BORNES_PLANCHE_SERVEUR.planches) });
    default:
      return t(`planche.serveur.${serveur.genre}`);
  }
}

export interface InformationsPlanche {
  /** Taille du document enregistré (octets, UTF-8). */
  readonly octets: number;
  readonly objets: number;
  readonly faces: number;
  readonly aretes: number;
  readonly annotations: number;
  readonly aretesLibres: number;
  readonly nonEtanches: number;
  readonly pasAnnulables: number;
  /** Les 5 modifications les plus récentes, la plus récente d'abord. */
  readonly chronologie: readonly EntreeJournal[];
}

export function formaterTaille(octets: number, langue = LANGUE_INTERFACE): string {
  const unite = langue === "en" ? ["B", "KB", "MB"] : ["o", "Ko", "Mo"];
  if (octets < 1024) return `${octets} ${unite[0]}`;
  const x = octets / (octets < 1024 * 1024 ? 1024 : 1024 * 1024);
  return `${x.toFixed(x < 10 ? 1 : 0).replace(".", langue === "en" ? "." : ",")} ${unite[octets < 1024 * 1024 ? 1 : 2]}`;
}

const dateLocale = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });
};

/** Lignes de l'inspection : seulement ce qui mérite d'être su avant un export (jamais une ligne vide). */
export function lignesInspection(i: InformationsPlanche): string[] {
  const l = [t("planche.sb.info.inspecter.contenu", { objets: String(i.objets), faces: String(i.faces), aretes: String(i.aretes) })];
  if (i.annotations > 0) l.push(t("planche.sb.info.inspecter.annotations", { n: String(i.annotations) }));
  if (i.aretesLibres > 0) l.push(t("planche.sb.info.inspecter.libres", { n: String(i.aretesLibres) }));
  if (i.nonEtanches > 0) l.push(t("planche.sb.info.inspecter.ouverts", { n: String(i.nonEtanches) }));
  if (l.length === 1) l.push(t("planche.sb.info.inspecter.rien"));
  return l;
}

interface Carte {
  readonly cle: string;
  readonly icone: Parameters<typeof IconeSandbox>[0]["nom"];
  readonly bouton: string;
  readonly titre: string;
  readonly corps: React.ReactNode;
  /** Absente : le bouton est inactif, et le texte dit pourquoi. */
  readonly action?: (() => void) | undefined;
  readonly danger?: boolean;
}

/** Adresse écrite en toutes lettres : le Sandbox n'importe rien du Studio. */
const adresseEtude = (id: string) => `/studio/analyse-sites?${new URLSearchParams({ onglet: "cadrer", etude: id })}`;

function CorpsEtudeRecue({ recue: r }: { recue: EtudeRecue }) {
  const revision = String(r.revision);
  const q = dateHeureServeur(r.recueLe);
  const recu = q ? t("planche.sb.info.etude.recue", { revision, ...q }) : t("planche.sb.info.etude.revision", { revision });
  return (
    <>
      <p>{t("planche.sb.info.etude.texte")}</p>
      <ul data-planche-etude-recue={r.suspendue ? "suspendue" : "vivante"}>
        <li>{r.nom !== null && <><strong translate="no">{r.nom}</strong>, </>}{recu}</li>
        {r.question && <li>{t("planche.sb.info.etude.question")} <span translate="no">{r.question}</span></li>}
        {r.revisionPubliee !== null && <li><strong>{t("planche.sb.info.etude.nouvelle", { revision: String(r.revisionPubliee) })}</strong></li>}
        {r.etude === null && <li><strong>{t(`planche.sb.info.etude.${r.sansAcces ? "acces" : r.suspendue ? "suspendue" : "archivee"}`)}</strong></li>}
      </ul>
    </>
  );
}

export function InformationsPlancheVue({ info, total, stats, etat, serveur = { genre: "inconnu" }, recues = [], onRelireRecues, onContours, nomAffiche, onFermer, onRenommer, onInspecter, onHistorique, onEnregistrer, onPartager, onSupprimer }: {
  info: InfoPlanche;
  total: number;
  stats: InformationsPlanche;
  etat: EtatSauvegarde;
  serveur?: EtatServeur;
  /** Études de site reçues pour consultation ; vide : aucune carte ; `null` : lecture en échec, dite par une carte. */
  recues?: readonly EtudeRecue[] | null;
  onRelireRecues?(): void;
  /** Insérer les contours d'une étude reçue ; absente : dessin en lecture seule. */
  onContours?: ((recue: EtudeRecue) => void) | undefined;
  nomAffiche: string;
  onFermer(): void;
  onRenommer(): void;
  onInspecter(): void;
  onHistorique(): void;
  onEnregistrer(): void;
  onPartager(): void;
  onSupprimer(): void;
}) {
  const cartes: Carte[] = [
    { cle: "nom", icone: "menuRenommer", bouton: t("planche.sb.info.nom.bouton"), titre: t("planche.sb.info.nom.titre"), corps: <p>{t("planche.sb.info.nom.texte")}</p>, action: onRenommer },
    {
      cle: "inspecter",
      icone: "menuInformations",
      bouton: t("planche.sb.info.inspecter.bouton"),
      titre: t("planche.sb.info.inspecter.titre"),
      corps: (
        <>
          <p>{t("planche.sb.info.inspecter.texte")}</p>
          <ul>{lignesInspection(stats).map((x) => <li key={x}>{x}</li>)}</ul>
        </>
      ),
      action: onInspecter,
    },
    {
      cle: "historique",
      icone: "menuHistorique",
      bouton: t("planche.sb.info.historique.bouton"),
      titre: t("planche.sb.info.historique.titre"),
      corps:
        stats.chronologie.length === 0 ? (
          <p>{t("planche.sb.info.historique.vide")}</p>
        ) : (
          <>
            <p>{t("planche.sb.info.historique.texte")}</p>
            <ol className="planche-info-chronologie">
              {stats.chronologie.slice(0, 5).map((e, i) => (
                <li key={`${e.a}-${i}`}>
                  <time dateTime={e.a}>{formaterDateJournal(e.a)}</time>, {e.auteur}, {e.description}
                </li>
              ))}
            </ol>
          </>
        ),
      action: onHistorique,
    },
    ...(recues === null ? [{
      cle: "etudes-illisibles", icone: "contexteRelireJeu", bouton: t("planche.sb.info.etude.relire"), titre: t("planche.sb.info.etude.illisible.titre"),
      corps: <p role="alert">{t("planche.sb.info.etude.illisible")}</p>, action: onRelireRecues,
    } satisfies Carte] : recues).flatMap((r): Carte[] => "cle" in r ? [r] : [{
      cle: `etude-${r.id}`, icone: "menuInformations", bouton: t("planche.sb.info.etude.bouton"), titre: t("planche.sb.info.etude.titre"),
      corps: <CorpsEtudeRecue recue={r} />, action: r.etude === null ? undefined : () => window.location.assign(adresseEtude(r.etude!)),
    }, ...(r.etude !== null && onContours ? [{
      cle: `contours-${r.id}`, icone: "menuContours", bouton: t("planche.contours.bouton"), titre: t("planche.contours.carte"),
      // L'emplacement se lit dans la Planche enregistrée : tant qu'elle ne l'est pas, le geste attend.
      corps: <p>{t(etat === "enregistre" && serveur.genre === "enregistre" ? "planche.contours.texte" : "planche.contours.attente")}</p>,
      action: etat === "enregistre" && serveur.genre === "enregistre" ? () => onContours(r) : undefined,
    } satisfies Carte] : [])]),
    { cle: "gerer", icone: "menuEnregistrer", bouton: t("planche.sb.info.gerer.bouton"), titre: t("planche.sb.info.gerer.titre"), corps: <p data-planche-info-enregistrement data-serveur={serveur.genre}>{texteEnregistrement(etat, serveur)}</p>, action: onEnregistrer },
    { cle: "partager", icone: "menuPartager", bouton: t("planche.sb.info.partager.bouton"), titre: t("planche.sb.info.partager.titre"), corps: <p>{t("planche.sb.info.partager.texte")}</p>, action: onPartager },
    { cle: "supprimer", icone: "menuSupprimer", bouton: t("planche.sb.info.supprimer.titre"), titre: t("planche.sb.info.supprimer.titre"), corps: <p>{t("planche.sb.info.supprimer.texte")}</p>, action: onSupprimer, danger: true },
  ];
  return (
    <div className="planche-info" role="dialog" aria-modal="true" aria-label={t("planche.sb.info.titre")} data-planche-informations>
      <div className="planche-info-corps">
        <header className="planche-info-entete">
          <button type="button" className="planche-info-retour" onClick={onFermer} aria-label={t("planche.sb.info.retour")} title={t("planche.sb.info.retour")} data-planche-info-fermer>
            <IconeSandbox nom="menuRetour" />
          </button>
          <h2>{t("planche.sb.info.titre")}</h2>
        </header>
        <div className="planche-info-colonnes">
          <ul className="planche-info-cartes">
            {cartes.map((c) => (
              <li key={c.cle} className="planche-info-carte" data-planche-info-carte={c.cle}>
                <button type="button" className={`planche-info-bouton${c.danger ? " est-danger" : ""}`} onClick={c.action} disabled={!c.action} data-planche-info-action={c.cle}>
                  <IconeSandbox nom={c.icone} className="planche-info-icone" />
                  <span>{c.bouton}</span>
                </button>
                <div className="planche-info-texte">
                  <h3>{c.titre}</h3>
                  {c.corps}
                </div>
              </li>
            ))}
          </ul>
          <aside className="planche-info-proprietes" aria-label={t("planche.sb.info.proprietes")}>
            <h3>{t("planche.sb.info.proprietes")}</h3>
            <dl>
              <dt>{t("planche.sb.info.taille")}</dt><dd>{formaterTaille(stats.octets)}</dd>
              <dt>{t("planche.sb.info.nom")}</dt><dd>{nomAffiche}</dd>
              <dt>{t("planche.sb.info.niveau")}</dt><dd>{info.altitudeRef === null ? t("planche.sb.info.niveau.aucun") : `${String(info.altitudeRef).replace(".", LANGUE_INTERFACE === "en" ? "." : ",")} m`}</dd>
              <dt>{t("planche.sb.info.contenu")}</dt><dd>{t("planche.sb.info.inspecter.contenu", { objets: String(stats.objets), faces: String(stats.faces), aretes: String(stats.aretes) })}</dd>
              <dt>{t("planche.sb.info.annulables")}</dt><dd>{stats.pasAnnulables}</dd>
            </dl>
            <h3>{t("planche.sb.info.dates")}</h3>
            <dl>
              <dt>{t("planche.sb.info.modifiee")}</dt><dd>{dateLocale(info.modifieA)}</dd>
              <dt>{t("planche.sb.info.creee")}</dt><dd>{dateLocale(info.creeA)}</dd>
            </dl>
            <h3>{t("planche.sb.info.stockage")}</h3>
            <dl>
              <dt>{t("planche.sb.info.stockage")}</dt><dd>{t("planche.sb.info.stockage.valeur")}</dd>
              <dt>{t("planche.sb.info.nombre")}</dt><dd>{total}</dd>
            </dl>
          </aside>
        </div>
      </div>
    </div>
  );
}
