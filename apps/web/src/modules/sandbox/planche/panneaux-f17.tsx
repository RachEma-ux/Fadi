/**
 * Famille F17 « Analyses », lots 1 et 2 (maquettes validées le 29 novembre 2026, point 34) : sections des panneaux
 * Ombres et Scènes.
 * - Étude solaire : dates (21 mars, 21 juin, 21 décembre proposés, d'autres au calendrier), heures De / À / Pas, puis
 *   « Créer les scènes » ;
 * - Série d'images : scènes cochées, une image PNG par scène dans un seul .zip, pied d'image ;
 * - Diagramme solaire 3D : affichage autour du point de base, « Poser dans le modèle » ;
 * - Course solaire depuis un point : la date des Ombres en quatrième course (case à cocher), périodes masquées.
 * Socle 0 et lot 3 (maquettes validées le 4 décembre 2026, n° 95) : section « Heures d'ensoleillement » (faces, pas de la
 * grille, période, calcul annulable, valeurs par face, hypothèses, comparaison à un seuil saisi, CSV) et légende commune.
 * Lot 6 (maquettes validées le 5 décembre 2026, n° 104) : section « Irradiation » (fichier météo EPW et sa source, écart à
 * l'Emplacement, période, modèle du diffus, albédo sourcé, calcul annulable, statistiques par face, hypothèses, CSV).
 * Aucun calcul ici : tout vient du modèle pur (`etude-solaire.ts`, `soleil-l5.ts`, `analyse-solaire.ts`, `ensoleillement.ts`).
 */
import { type ChangementHeureCivile, resumerChangementsHeure, classeAnalyse, type ClassesAnalyse, type ComparaisonSeuil, type DateEtude, HEURES_EPW, type LieuMeteo, MAX_INSTANTS_ANALYSE, MAX_POINTS_ANALYSE, type ModeleCiel, PALETTE_ANALYSE, PAS_HEURES_DIAGRAMME, type PeriodeAnalyse, type PeriodeIrradiation, type ResultatCourseSolaire, type ResultatEnsoleillement, type ResultatIrradiation, type ResultatOmbresCumulees, type ResultatOmbreVoisins, texteHeure, texteHeureEtude } from "@parcours/sandbox-planche-model";
import { type ReactNode, useState } from "react";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import type { SurcoucheF17 } from "../../../lib/contrats-projet/superpositions-a11";
import { LANGUE_INTERFACE, t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { NOMBRES } from "../../../lib/i18n";
import { SectionPliable } from "./section-pliable";

/** Nombre écrit à la française (virgule) ou à l'anglaise selon la langue de l'interface. */
export const nombreF17 = (n: number, d = 0): string => (LANGUE_INTERFACE === "en" ? n.toFixed(d) : n.toFixed(d).replace(".", ","));

/** « 21 juin » (« 21 June ») : jour et mois, sans année. L’année de référence bissextile préserve le 29 février. */
export function nomDateF17(mois: number, jour: number): string {
  return new Intl.DateTimeFormat(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(Date.UTC(2000, mois - 1, jour));
}

/** « 21 juin 2026 ». */
export function nomDateCompleteF17(annee: number, mois: number, jour: number, forme: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: forme, year: "numeric", timeZone: "UTC" }).format(Date.UTC(annee, mois - 1, jour));
}

/**
 * Avertissement du panneau Ombres, toujours visible hors des sections pliées ; `motif` : ce qui empêche l'évaluation. Une lecture
 * en cours n'est pas un avertissement. `reessayer` : ce que la personne peut refaire ; le bouton reste en place pendant l'essai.
 */
export function AvisHoraire({ motif, reessayer, relecture = false, children }: { motif: string; reessayer?: () => void; relecture?: boolean; children: ReactNode }) {
  return (
    <div className={`planche-f17-avis${motif === "lecture" ? " est-neutre" : ""}`} role="status" data-planche-f17-fuseau={motif}>
      {motif !== "lecture" && <IconeSandbox nom="constatAttention" />}
      <span>{children}</span>
      {reessayer && <button type="button" aria-disabled={relecture} onClick={() => { if (!relecture) reessayer(); }} data-planche-f17-reessayer>{t(relecture ? "planche.f17.fuseau.relecture" : "planche.f17.fuseau.reessayer")}</button>}
    </div>
  );
}

/**
 * (F17, temps légal du serveur) Heures civiles touchées par un changement d'heure : sautées (instants exclus) ou répétées
 * (deux instants). Chaque jour touché est dit avec son motif et ce que le calcul en a fait ; rien n'est retiré en silence.
 */
export function ChangementsHeure({ liste, contexte }: { readonly liste: readonly ChangementHeureCivile[] | undefined; readonly contexte: "diagramme" | "course" | "periode" }) {
  const resume = resumerChangementsHeure(liste ?? []);
  if (!resume.length) return null;
  return (
    <div className="inspecteur-aide" role="status" data-planche-f17-changements-heure={contexte}>
      <p>{t("planche.f17.changement-heure.titre")}</p>
      <ul>
        {resume.map((c) => (
          <li key={`${c.mois}-${c.jour}-${c.motif}`} data-planche-f17-changement-heure={c.motif}>
            {t(`planche.f17.changement-heure.${c.motif}.${contexte}`, { date: nomDateF17(c.mois, c.jour), de: texteHeureEtude(c.de), a: texteHeureEtude(c.a), n: String(c.n) })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Nom d'une scène de l'étude : « 21 juin, 13:00 ». */
export const nomSceneEtude = (mois: number, jour: number, heure: number): string => t("planche.f17.etude.nom-scene", { date: nomDateF17(mois, jour), heure: texteHeureEtude(heure) });

const PAS_PROPOSES = [0.25, 0.5, 1, 2, 3, 4] as const;

const lireHeure = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
};
const valeurHeure = (h: number): string => texteHeureEtude(h).padStart(5, "0");

/** Une ligne « libellé … valeur » des sections F17 (valeur à droite, en gras). */
function Ligne({ libelle, children, attribut }: { libelle: string; children: ReactNode; attribut?: string }) {
  return (
    <div className="planche-f17-ligne" {...(attribut ? { [attribut]: "" } : {})}>
      <span>{libelle}</span>
      <b>{children}</b>
    </div>
  );
}

/**
 * Section pliée d'une analyse. Sans Emplacement, le résumé dit « Position requise » (l'alerte reste à la cause, « Position et
 * nord ») ; un refus remplace le résumé, avec l'alerte. Un nouveau résultat ouvre la section.
 */
function SectionF17({ nom, titre, resume, position = true, refus = null, resultat = null, children }: {
  nom: string; titre: string; resume: string; position?: boolean; refus?: string | null; resultat?: unknown; children: ReactNode;
}) {
  const requise = !position && !resultat;
  return (
    <SectionPliable nom={nom} titre={titre} resume={requise ? t("planche.section.position-requise") : refus ?? resume} alerte={!requise && refus !== null} resultat={resultat ?? undefined}>
      {children}
    </SectionPliable>
  );
}

/** « 1 face », « 3 faces » : le nombre et son accord. */
const compte = (cle: "faces" | "scenes-cochees" | "scenes" | "dates" | "heures", n: number): string => t(n === 1 ? `planche.section.${cle}.un` : `planche.section.${cle}`, { n: String(n) });

/** Résumé d'un calcul sur des faces : en cours, calculé, ou non calculé avec ce qui est choisi. */
const resumeCalcul = (faces: number, enCours: boolean, resultat: number | null): string =>
  enCours ? t("planche.section.calcul-en-cours")
    : resultat !== null ? t("planche.section.calcule", { quoi: compte("faces", resultat) })
      : t("planche.section.non-calcule", { quoi: faces === 0 ? t("planche.section.face-aucune") : compte("faces", faces) });

export function SectionEtudeSolaire({ dates, de, a, pas, legale, nombre, refus, commande, onDates, onHeures }: {
  dates: readonly DateEtude[];
  de: number;
  a: number;
  pas: number;
  legale: boolean;
  /** Nombre de scènes du plan (null : plan refusé). */
  nombre: number | null;
  refus: string | null;
  /** Bouton « Créer les scènes » (commande de la porte Site). */
  commande: ReactNode;
  onDates: (d: readonly DateEtude[]) => void;
  onHeures: (h: { de: number; a: number; pas: number }) => void;
}) {
  const [calendrier, setCalendrier] = useState(false);
  const heures = nombre !== null && dates.length > 0 ? nombre / dates.length : 0;
  const exemple = dates.find((d) => d.mois === 6 && d.jour === 21) ?? dates[0];
  return (
    <SectionF17 nom="etude-solaire" titre={t("planche.f17.etude.section")} refus={refus}
      resume={nombre === null ? "—" : t("planche.section.etude", { d: compte("dates", dates.length), h: compte("heures", heures), n: compte("scenes", nombre) })}>
      <div className="planche-f17" data-planche-etude-solaire>
      <span className="planche-f17-sous-titre">{t("planche.f17.etude.dates")}</span>
      <div className="planche-f17-dates">
        {dates.map((d) => (
          <button key={`${d.mois}-${d.jour}`} type="button" aria-label={t("planche.f17.etude.retirer-date", { date: nomDateF17(d.mois, d.jour) })} title={t("planche.f17.etude.retirer-date", { date: nomDateF17(d.mois, d.jour) })} onClick={() => onDates(dates.filter((x) => x !== d))} data-planche-etude-date={`${d.mois}-${d.jour}`}>
            {nomDateF17(d.mois, d.jour)}
          </button>
        ))}
      </div>
      {calendrier ? (
        <input
          type="date"
          autoFocus
          onChange={(e) => {
            const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(e.target.value);
            if (!m) return;
            const d = { mois: Number(m[1]), jour: Number(m[2]) };
            if (!dates.some((x) => x.mois === d.mois && x.jour === d.jour)) onDates([...dates, d]);
            setCalendrier(false);
          }}
          onBlur={() => setCalendrier(false)}
          data-planche-etude-calendrier
        />
      ) : (
        <button type="button" className="planche-f17-ajouter" onClick={() => setCalendrier(true)} data-planche-etude-ajouter-date>{t("planche.f17.etude.ajouter-date")}</button>
      )}
      <span className="planche-f17-sous-titre">{t(legale ? "planche.f17.etude.heures-legales" : "planche.f17.etude.heures-solaires")}</span>
      <div className="planche-f17-heures">
        <label>
          {t("planche.f17.etude.de")}
          <input type="time" step={900} value={valeurHeure(de)} onChange={(e) => { const h = lireHeure(e.target.value); if (h !== null) onHeures({ de: h, a, pas }); }} data-planche-etude-de />
        </label>
        <label>
          {t("planche.f17.etude.a")}
          <input type="time" step={900} value={valeurHeure(a)} onChange={(e) => { const h = lireHeure(e.target.value); if (h !== null) onHeures({ de, a: h, pas }); }} data-planche-etude-a />
        </label>
        <label>
          {t("planche.f17.etude.pas")}
          <select value={String(pas)} onChange={(e) => onHeures({ de, a, pas: Number(e.target.value) })} data-planche-etude-pas>
            {PAS_PROPOSES.map((p) => (
              <option key={p} value={String(p)}>{t("planche.f17.etude.pas-valeur", { n: nombreF17(p, p % 1 === 0 ? 0 : 2).replace(/[.,]?0+$/, "") })}</option>
            ))}
          </select>
        </label>
      </div>
      <Ligne libelle={t("planche.f17.etude.compte")} attribut="data-planche-etude-compte">
        {nombre === null ? "—" : t("planche.f17.etude.compte-valeur", { d: compte("dates", dates.length), h: compte("heures", heures), n: String(nombre) })}
      </Ligne>
      {exemple && <Ligne libelle={t("planche.f17.etude.nom")}>« {nomSceneEtude(exemple.mois, exemple.jour, de <= 13 && a >= 13 ? 13 : de)} »</Ligne>}
      {commande}
      {refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-etude-refus>{refus}</p>}
      <p className="inspecteur-aide">{t("planche.f17.etude.note", { n: String(nombre ?? 0) })}</p>
      </div>
    </SectionF17>
  );
}

export function SectionSerieImages({ cochees, commande }: { cochees: number; commande: ReactNode }) {
  return (
    <SectionF17 nom="serie-images" titre={t("planche.f17.serie.section")} refus={cochees === 0 ? t("planche.section.scenes-cochees.aucune") : null}
      resume={t("planche.section.serie-images", { quoi: compte("scenes-cochees", cochees) })}>
      <div className="planche-f17" data-planche-serie-images>
      <Ligne libelle={t("planche.f17.serie.cochees")} attribut="data-planche-serie-cochees">{String(cochees)}</Ligne>
      <Ligne libelle={t("planche.f17.serie.format")}>{t("planche.f17.serie.format-valeur")}</Ligne>
      <Ligne libelle={t("planche.f17.serie.pied")}>{t("planche.f17.serie.pied-valeur")}</Ligne>
      {commande}
      <p className="inspecteur-aide">{t("planche.f17.serie.note")}</p>
      </div>
    </SectionF17>
  );
}

export function SectionDiagrammeSolaire({ affiche, lecture, journee, nord, emplacement, onAfficher, commandes }: {
  affiche: boolean;
  lecture: boolean;
  /** Journée choisie (date des Ombres) si elle diffère des trois dates fixes. */
  journee: { mois: number; jour: number } | null;
  nord: number;
  emplacement: boolean;
  onAfficher: (v: boolean) => void;
  commandes: ReactNode;
}) {
  void lecture;
  return (
    <SectionF17 nom="diagramme-solaire" titre={t("planche.f17.diagramme.section")} resume={t(affiche ? "planche.section.affiche" : "planche.section.masque")}>
      <div className="planche-f17" data-planche-diagramme-solaire>
      <label>
        <input type="checkbox" checked={affiche} onChange={(e) => onAfficher(e.target.checked)} data-planche-diagramme-afficher /> {t("planche.f17.diagramme.afficher")}
      </label>
      <Ligne libelle={t("planche.f17.diagramme.courses")}>{t("planche.f17.diagramme.courses-valeur")}</Ligne>
      <Ligne libelle={t("planche.f17.diagramme.journee")} attribut="data-planche-diagramme-journee">
        <span className={journee ? "planche-f17-choisie" : undefined}>{journee ? nomDateF17(journee.mois, journee.jour) : t("planche.f17.diagramme.journee-aucune")}</span>
      </Ligne>
      <Ligne libelle={t("planche.f17.diagramme.heures")}>{t("planche.f17.diagramme.heures-valeur", { n: String(PAS_HEURES_DIAGRAMME) })}</Ligne>
      <Ligne libelle={t("planche.f17.diagramme.nord")}>{t(emplacement ? "planche.f17.diagramme.nord-emplacement" : "planche.f17.diagramme.nord-dessin", { n: nombreF17(nord, nord % 1 === 0 ? 0 : 1) })}</Ligne>
      {commandes}
      <p className="inspecteur-aide">{t("planche.f17.diagramme.note")}</p>
      </div>
    </SectionF17>
  );
}

/** Case « Ajouter la date des Ombres » de la course solaire depuis un point. */
export function CaseJourneeChoisie({ coche, mois, jour, onCoche }: { coche: boolean; mois: number; jour: number; onCoche: (v: boolean) => void }) {
  return (
    <label className="planche-f17-case" data-planche-course-journee>
      <input type="checkbox" checked={coche} onChange={(e) => onCoche(e.target.checked)} /> {t("planche.f17.course.journee", { date: nomDateF17(mois, jour) })}
    </label>
  );
}

/** Couleurs des courses (déjà en usage dans la Planche) : juin, mars, décembre, puis la journée choisie en bleu. */
export const COULEURS_COURSES = { 6: "#e0a800", 3: "#b54708", 12: "#1f1f1f", choisie: "#1a5fd6" } as const;
export const couleurCourse = (c: { readonly mois: number; readonly choisie?: boolean }): string => (c.choisie ? COULEURS_COURSES.choisie : (COULEURS_COURSES as Record<number, string>)[c.mois] ?? "#1f1f1f");

/** Périodes masquées de chaque course (panneau Ombres, sous la course solaire). */
export function SectionPeriodesMasquees({ resultat }: { resultat: ResultatCourseSolaire }) {
  return (
    <div className="planche-f17" data-planche-course-periodes>
      <h4>{t("planche.f17.course.periodes")}</h4>
      {resultat.courses.map((c) => (
        <div key={`${c.mois}-${c.jour}`} className={`planche-f17-ligne${c.choisie ? " planche-f17-choisie" : ""}`} data-planche-course-periode={`${c.mois}-${c.jour}`}>
          <span>{nomDateF17(c.mois, c.jour)}</span>
          <b>{c.points.length === 0 ? t("planche.f17.course.nuit") : c.masquees.length === 0 ? t("planche.f17.course.aucune") : c.masquees.map((m) => t("planche.f17.course.periode", { de: texteHeure(m.de), a: texteHeure(m.a) })).join(" ; ")}</b>
        </div>
      ))}
      <p className="inspecteur-aide">{t("planche.f17.course.note")}</p>
    </div>
  );
}

// ——————————————————————————————————————————————————— Socle 0 et lot 3 : heures d'ensoleillement

const PAS_JOURS_PROPOSES = [1, 2, 3, 7, 14, 30] as const;
const PAS_MINUTES_PROPOSES = [5, 10, 15, 30, 60] as const;
const HEURES_PERIODE = Array.from({ length: 25 }, (_, i) => i);

/** Champ date du navigateur pour un jour de la période (l'année de l'étude sert seulement à l'affichage). */
const valeurJour = (annee: number, d: { mois: number; jour: number }): string => `${String(annee).padStart(4, "0")}-${String(d.mois).padStart(2, "0")}-${String(d.jour).padStart(2, "0")}`;
const lireJour = (v: string): { mois: number; jour: number } | null => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(v);
  return m ? { mois: Number(m[1]), jour: Number(m[2]) } : null;
};

/** Champs de la période (socle 0) : du, au, pas en jours ; de, à, pas en minutes. Partagés par les lots 3 et 4. */
function ChampsPeriode({ annee, periode: per, onPeriode, prefixe }: { annee: number; periode: PeriodeAnalyse; onPeriode: (p: PeriodeAnalyse) => void; prefixe: string }) {
  return (
    <div className="planche-f17-heures">
      <label>
        {t("planche.f17.heures.du")}
        <input type="date" value={valeurJour(annee, per.du)} onChange={(e) => { const d = lireJour(e.target.value); if (d) onPeriode({ ...per, du: d }); }} {...{ [`data-planche-${prefixe}-du`]: "" }} />
      </label>
      <label>
        {t("planche.f17.heures.au")}
        <input type="date" value={valeurJour(annee, per.au)} onChange={(e) => { const d = lireJour(e.target.value); if (d) onPeriode({ ...per, au: d }); }} {...{ [`data-planche-${prefixe}-au`]: "" }} />
      </label>
      <label>
        {t("planche.f17.heures.pas-periode")}
        <select value={String(per.pasJours)} onChange={(e) => onPeriode({ ...per, pasJours: Number(e.target.value) })} {...{ [`data-planche-${prefixe}-pas-jours`]: "" }}>
          {PAS_JOURS_PROPOSES.map((n) => <option key={n} value={String(n)}>{t(n === 1 ? "planche.f17.heures.un-jour" : "planche.f17.heures.jours-n", { n: String(n) })}</option>)}
        </select>
      </label>
      <label>
        {t("planche.f17.heures.de")}
        <select value={String(per.de)} onChange={(e) => onPeriode({ ...per, de: Number(e.target.value) })} {...{ [`data-planche-${prefixe}-de`]: "" }}>
          {HEURES_PERIODE.slice(0, 24).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
        </select>
      </label>
      <label>
        {t("planche.f17.heures.a")}
        <select value={String(per.a)} onChange={(e) => onPeriode({ ...per, a: Number(e.target.value) })} {...{ [`data-planche-${prefixe}-a`]: "" }}>
          {HEURES_PERIODE.slice(1).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
        </select>
      </label>
      <label>
        {t("planche.f17.heures.pas-periode")}
        <select value={String(per.pasMinutes)} onChange={(e) => onPeriode({ ...per, pasMinutes: Number(e.target.value) })} {...{ [`data-planche-${prefixe}-pas-minutes`]: "" }}>
          {PAS_MINUTES_PROPOSES.map((n) => <option key={n} value={String(n)}>{t("planche.f17.heures.minutes-n", { n: String(n) })}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Nom d'une face analysée : objet le plus proche et rang, « face 2 » à la racine. */
export const nomFaceAnalyse = (objet: string | null, rang: number): string => (objet ? t("planche.f17.heures.face-objet", { objet, n: String(rang) }) : t("planche.f17.heures.face", { n: String(rang) }));

export function SectionHeuresEnsoleillement(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly annee: number;
  readonly faces: readonly string[];
  readonly pas: number;
  readonly reglagePas: boolean;
  readonly onReglerPas: () => void;
  readonly points: number | null;
  readonly periode: PeriodeAnalyse;
  readonly onPeriode: (p: PeriodeAnalyse) => void;
  readonly legale: boolean;
  readonly jours: { readonly calcules: number; readonly total: number } | null;
  readonly instants: number | null;
  readonly refus: string | null;
  readonly calculer: ReactNode;
  readonly avancement: { readonly faits: number; readonly total: number } | null;
  readonly onAnnuler: () => void;
  readonly resultat: ResultatEnsoleillement | null;
  readonly nomsResultat: readonly string[];
  readonly surcouche: SurcoucheF17 | null;
  readonly seuil: string;
  readonly source: string;
  readonly onSeuil: (seuil: string, source: string) => void;
  readonly comparaison: ComparaisonSeuil | null;
  readonly refusSeuil: string | null;
  readonly exporter: ReactNode;
  readonly onEffacer: () => void;
}) {
  const per = p.periode;
  const r = p.resultat;
  const [cleFaceLue, setCleFaceLue] = useState<string | null>(null);
  const surcouche = p.surcouche;
  const faceLue = surcouche?.faces.find((face) => face.cle === cleFaceLue) ?? surcouche?.faces[0];
  const parJour = (v: number) => (r && r.jours > 0 ? v / r.jours : 0);
  return (
    <SectionF17 nom="heures-ensoleillement" titre={t("planche.f17.heures.section")} position={p.position} refus={r ? p.refusSeuil : p.refus} resultat={r}
      resume={resumeCalcul(p.faces.length, p.avancement !== null, r ? r.faces.length : null)}>
      <div className="planche-f17" data-planche-heures-ensoleillement>
      {!r ? (
        <>
          <Ligne libelle={t("planche.f17.heures.faces")} attribut="data-planche-heures-faces">
            {p.faces.length === 0 ? t("planche.f17.heures.faces-aucune") : t("planche.f17.heures.faces-valeur", { n: String(p.faces.length), noms: p.faces.slice(0, 3).join(", ") + (p.faces.length > 3 ? "…" : "") })}
          </Ligne>
          <div className="planche-f17-ligne">
            <span>{t("planche.f17.heures.pas")}</span>
            <button type="button" className="planche-f17-valeur" aria-pressed={p.reglagePas} title={t("planche.f17.heures.pas-regler")} aria-label={t("planche.f17.heures.pas-regler")} onClick={p.onReglerPas} data-planche-heures-pas>
              {t("planche.f17.heures.metres", { n: nombreF17(p.pas, p.pas % 1 === 0 ? 0 : 1) })}
            </button>
          </div>
          <Ligne libelle={t("planche.f17.heures.points")} attribut="data-planche-heures-points">
            {t("planche.f17.heures.points-valeur", { n: p.points === null ? "—" : p.points.toLocaleString(NOMBRES), max: MAX_POINTS_ANALYSE.toLocaleString(NOMBRES) })}
          </Ligne>
          <span className="planche-f17-sous-titre">{t(p.legale ? "planche.f17.heures.periode-legale" : "planche.f17.heures.periode-solaire")}</span>
          <ChampsPeriode annee={p.annee} periode={per} onPeriode={p.onPeriode} prefixe="heures" />
          <Ligne libelle={t("planche.f17.heures.jours")} attribut="data-planche-heures-jours">
            {p.jours ? t("planche.f17.heures.jours-valeur", { c: String(p.jours.calcules), t: String(p.jours.total) }) : "—"}
          </Ligne>
          <Ligne libelle={t("planche.f17.heures.instants")} attribut="data-planche-heures-instants">
            {p.instants === null ? "—" : p.instants.toLocaleString(NOMBRES)}
          </Ligne>
          {p.calculer}
          {p.avancement && (
            <div className="planche-f17-avancement" role="status" data-planche-heures-avancement>
              <progress max={p.avancement.total} value={p.avancement.faits} />
              <span>{t("planche.f17.heures.avancement", { f: String(p.avancement.faits), t: String(p.avancement.total) })}</span>
              <button type="button" onClick={p.onAnnuler} data-planche-heures-annuler>{t("planche.f17.heures.annuler")}</button>
            </div>
          )}
          {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-heures-refus>{p.refus}</p>}
          <p className="inspecteur-aide">{t("planche.f17.heures.note", { max: MAX_POINTS_ANALYSE.toLocaleString(NOMBRES) })}</p>
        </>
      ) : (
        <>
          <Ligne libelle={t("planche.f17.heures.periode")}>
            {t(r.legale ? "planche.f17.heures.periode-valeur-legale" : "planche.f17.heures.periode-valeur-solaire", { du: nomDateF17(r.periode.du.mois, r.periode.du.jour), au: nomDateF17(r.periode.au.mois, r.periode.au.jour) })}
          </Ligne>
          <Ligne libelle={t("planche.f17.heures.jours")}>{t("planche.f17.heures.jours-pas", { c: String(r.joursCalcules), t: String(r.jours), p: String(r.periode.pasJours) })}</Ligne>
          {surcouche && faceLue && (
            <>
              <label className="planche-f17-champ">
                {t("planche.f17.heures.face-lue")}
                <select value={faceLue.cle} onChange={(e) => setCleFaceLue(e.target.value)} data-planche-heures-face-lue>
                  {surcouche.faces.map((face, i) => <option key={face.cle} value={face.cle} translate="no">{p.nomsResultat[i] ?? face.cle}</option>)}
                </select>
              </label>
              <Ligne libelle={t("planche.f17.heures.moyenne-jour")}>
                <span data-planche-heures-valeur-lue={faceLue.etat}>
                  {faceLue.heuresParJour === null ? t("planche.f17.heures.conformite-valeur") : t("planche.f17.heures.valeur-jour", { n: nombreF17(faceLue.heuresParJour, 1) })}
                </span>
              </Ligne>
              <Ligne libelle={t("planche.f17.heures.provenance")} attribut="data-planche-heures-provenance">{surcouche.provenance.reference}</Ligne>
            </>
          )}
          <table className="planche-f17-tableau" data-planche-heures-tableau>
            <thead>
              <tr>
                <th>{t("planche.f17.heures.col.face")}</th>
                <th>{t("planche.f17.heures.col.orientation")}</th>
                <th>{t("planche.f17.heures.col.aire")}</th>
                <th>{t("planche.f17.heures.col.moyenne")}</th>
                <th>{t("planche.f17.heures.col.min")}</th>
                <th>{t("planche.f17.heures.col.max")}</th>
              </tr>
            </thead>
            <tbody>
              {r.faces.map((f, i) => {
                const moyenne = surcouche?.faces[i]?.heuresParJour ?? null;
                const classe = moyenne === null || !surcouche ? null : classeAnalyse(moyenne, surcouche.classes.min, surcouche.classes.pas);
                const sansEchantillon = t("planche.f17.heures.conformite-valeur");
                return (
                  <tr key={f.cle} data-planche-heures-face={f.cle}>
                    <td>{classe !== null && <span className="planche-f17-pastille" style={{ background: surcouche?.palette[classe] }} />}{p.nomsResultat[i] ?? f.cle}</td>
                    <td>{f.orientation === null
                      ? t("planche.f17.heures.orientation-horizontale")
                      : t("planche.f17.heures.orientation-degres", { n: nombreF17(f.orientation) })}</td>
                    <td>{t("planche.f17.heures.m2", { n: nombreF17(f.aire, f.aire < 10 ? 1 : 0) })}</td>
                    <td><b data-planche-heures-moyenne>{moyenne === null ? sansEchantillon : nombreF17(moyenne, 1)}</b></td>
                    <td>{moyenne === null ? sansEchantillon : nombreF17(parJour(f.min), 1)}</td>
                    <td>{moyenne === null ? sansEchantillon : nombreF17(parJour(f.max), 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="inspecteur-aide">{t("planche.f17.heures.unite-note")}</p>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-heures-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
          <details className="planche-f17-hypotheses">
            <summary><Pictogramme picto={{ source: "tabler", nom: "info-circle", teinte: "info" }} /> {t("planche.f17.heures.hypotheses-titre")}</summary>
            <p data-planche-heures-hypotheses>{t("planche.f17.heures.hypotheses")}</p>
          </details>
          <label className="planche-f17-champ">
            {t("planche.f17.heures.seuil")}
            <input type="text" inputMode="decimal" value={p.seuil} placeholder={t("planche.f17.heures.seuil-aucun")} onChange={(e) => p.onSeuil(e.target.value, p.source)} data-planche-heures-seuil />
          </label>
          <label className="planche-f17-champ">
            {t("planche.f17.heures.source")}
            <input type="text" value={p.source} placeholder={t("planche.f17.heures.source-obligatoire")} onChange={(e) => p.onSeuil(p.seuil, e.target.value)} data-planche-heures-source />
          </label>
          {p.refusSeuil && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-heures-refus-seuil>{p.refusSeuil}</p>}
          {p.comparaison && (
            <div className="planche-f17" data-planche-heures-comparaison>
              <span className="planche-f17-sous-titre">{t("planche.f17.heures.comparaison", { s: nombreF17(p.comparaison.seuil.heuresParJour, 1), src: p.comparaison.seuil.source })}</span>
              {p.comparaison.faces.map((c, i) => (
                <Ligne key={c.cle} libelle={p.nomsResultat[i] ?? c.cle}>{t(c.atteint ? "planche.f17.heures.atteint" : "planche.f17.heures.non-atteint")}</Ligne>
              ))}
            </div>
          )}
          {p.exporter}
          <button type="button" onClick={p.onEffacer} data-planche-heures-effacer>{t("planche.f17.heures.effacer")}</button>
          <p className="inspecteur-aide">{t("planche.f17.heures.note-seuil")}</p>
        </>
      )}
      </div>
    </SectionF17>
  );
}

/** Légende commune des cartes d'analyse (socle 0), en surcouche de la vue : cinq classes d'égale étendue. */
export function LegendeAnalyse({ classes, titre, classe, zero, decimales = 1 }: { classes: ClassesAnalyse | null; titre: string; classe?: (de: number, a: number) => string; zero?: { readonly couleur: string; readonly texte: string }; decimales?: number }) {
  return (
    <div className="planche-f17-legende" data-planche-legende-analyse>
      <b>{titre}</b>
      {classes && [...PALETTE_ANALYSE.keys()].reverse().map((i) => (
        <div key={i} className="planche-f17-legende-classe" data-planche-legende-classe={i}>
          <span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[i] }} />
          {classe ? classe(classes.bornes[i] ?? 0, classes.bornes[i + 1] ?? classes.max) : t("planche.f17.heures.legende-classe", { de: nombreF17(classes.bornes[i] ?? 0, decimales), a: nombreF17(classes.bornes[i + 1] ?? classes.max, decimales) })}
        </div>
      ))}
      {zero && (
        <div className="planche-f17-legende-classe" data-planche-legende-zero>
          <span className="planche-f17-pastille" style={{ background: zero.couleur }} />
          {zero.texte}
        </div>
      )}
      <small>{t("planche.f17.heures.legende-note")}</small>
    </div>
  );
}

// ——————————————————————————————————————————————————— Lot 4 : capturer l'ombre, série, ombres cumulées (n° 105)

/** Pourcentage écrit à la langue de l'interface (une décimale ou aucune). */
export const pourcentF17 = (part: number, d = 1): string => t("planche.f17.ombre.pourcent", { n: nombreF17(part * 100, d) });

/** Section « Capturer l'ombre » : face choisie, soleil de la date et de l'heure des Ombres, commande, groupe créé. */
export function SectionCapturerOmbre(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly face: { readonly nom: string; readonly aire: number } | null;
  readonly soleil: { readonly azimut: number | null; readonly hauteur: number } | null;
  readonly commande: ReactNode;
  readonly resultat: { readonly nom: string; readonly aire: number; readonly part: number; readonly balise: string } | null;
  readonly refus: string | null;
}) {
  return (
    <SectionF17 nom="capturer-ombre" titre={t("planche.f17.ombre.section")} position={p.position} refus={p.refus} resultat={p.resultat}
      resume={p.resultat ? p.resultat.nom : t(p.face ? "planche.section.face-choisie" : "planche.section.face-aucune-maj")}>
      <div className="planche-f17" data-planche-capturer-ombre>
      <Ligne libelle={t("planche.f17.ombre.face")} attribut="data-planche-ombre-face">
        {p.face ? t("planche.f17.ombre.face-valeur", { nom: p.face.nom, aire: nombreF17(p.face.aire, p.face.aire < 10 ? 2 : 0) }) : t("planche.f17.ombre.face-aucune")}
      </Ligne>
      <Ligne libelle={t("planche.f17.ombre.soleil")} attribut="data-planche-ombre-soleil">
        {!p.soleil ? "—" : p.soleil.hauteur <= 0 ? t("planche.f17.ombre.soleil-couche") : p.soleil.azimut === null ? t("planche.f17.ombre.soleil-pole", { h: nombreF17(p.soleil.hauteur, 1) }) : t("planche.f17.ombre.soleil-valeur", { az: nombreF17(p.soleil.azimut, 1), h: nombreF17(p.soleil.hauteur, 1) })}
      </Ligne>
      {p.commande}
      {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-ombre-refus>{p.refus}</p>}
      {p.resultat && (
        <>
          <Ligne libelle={t("planche.f17.ombre.groupe")} attribut="data-planche-ombre-groupe"><span translate="no">{p.resultat.nom}</span></Ligne>
          <Ligne libelle={t("planche.f17.ombre.aire")} attribut="data-planche-ombre-aire">{t("planche.f17.heures.m2", { n: nombreF17(p.resultat.aire, 2) })}</Ligne>
          <Ligne libelle={t("planche.f17.ombre.part")} attribut="data-planche-ombre-part">{pourcentF17(p.resultat.part)}</Ligne>
          <Ligne libelle={t("planche.f17.ombre.balise")}>{p.resultat.balise}</Ligne>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-ombre-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
        </>
      )}
      <p className="planche-f17-hypotheses" data-planche-ombre-hypotheses>{t("planche.f17.ombre.hypotheses")}</p>
      <p className="inspecteur-aide">{t("planche.f17.ombre.note")}</p>
      </div>
    </SectionF17>
  );
}

/** Une ligne du tableau de la série : un groupe posé, ou une heure sans groupe avec son motif. */
export interface LigneSerieOmbres {
  readonly heure: number;
  readonly nom: string | null;
  readonly aire: number | null;
  readonly part: number | null;
  readonly motif: "nuit" | "dos" | "rien" | null;
}

/** Section « Série d'ombres » : De / À / Pas de la journée des Ombres, commande, un groupe par heure. */
export function SectionSerieOmbres(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly de: number;
  readonly a: number;
  readonly pas: number;
  readonly onHeures: (h: { de: number; a: number; pas: number }) => void;
  readonly face: string | null;
  readonly nombre: number;
  readonly max: number;
  readonly commande: ReactNode;
  readonly lignes: readonly LigneSerieOmbres[] | null;
  readonly refus: string | null;
}) {
  const { de, a, pas } = p;
  return (
    <SectionF17 nom="serie-ombres" titre={t("planche.f17.serie-ombres.section")} position={p.position} refus={p.refus} resultat={p.lignes}
      resume={t(p.nombre === 1 ? "planche.section.serie-ombres.un" : "planche.section.serie-ombres", { n: String(p.nombre), quoi: t(p.face ? "planche.section.face-choisie-min" : "planche.section.face-aucune") })}>
      <div className="planche-f17" data-planche-serie-ombres>
      <div className="planche-f17-heures">
        <label>
          {t("planche.f17.etude.de")}
          <input type="time" step={900} value={valeurHeure(de)} onChange={(e) => { const h = lireHeure(e.target.value); if (h !== null) p.onHeures({ de: h, a, pas }); }} data-planche-serie-ombres-de />
        </label>
        <label>
          {t("planche.f17.etude.a")}
          <input type="time" step={900} value={valeurHeure(a)} onChange={(e) => { const h = lireHeure(e.target.value); if (h !== null) p.onHeures({ de, a: h, pas }); }} data-planche-serie-ombres-a />
        </label>
        <label>
          {t("planche.f17.etude.pas")}
          <select value={String(pas)} onChange={(e) => p.onHeures({ de, a, pas: Number(e.target.value) })} data-planche-serie-ombres-pas>
            {PAS_PROPOSES.map((x) => (
              <option key={x} value={String(x)}>{t("planche.f17.etude.pas-valeur", { n: nombreF17(x, x % 1 === 0 ? 0 : 2).replace(/[.,]?0+$/, "") })}</option>
            ))}
          </select>
        </label>
      </div>
      <Ligne libelle={t("planche.f17.ombre.face")} attribut="data-planche-serie-ombres-face">{p.face ?? t("planche.f17.ombre.face-aucune")}</Ligne>
      <Ligne libelle={t("planche.f17.serie-ombres.heures")} attribut="data-planche-serie-ombres-compte">{t("planche.f17.serie-ombres.heures-valeur", { n: String(p.nombre), max: String(p.max) })}</Ligne>
      {p.commande}
      {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-serie-ombres-refus>{p.refus}</p>}
      {p.lignes && (
        <table className="planche-f17-tableau" data-planche-serie-ombres-tableau>
          <thead>
            <tr>
              <th>{t("planche.f17.serie-ombres.col.groupe")}</th>
              <th>{t("planche.f17.serie-ombres.col.aire")}</th>
              <th>{t("planche.f17.serie-ombres.col.part")}</th>
            </tr>
          </thead>
          <tbody>
            {p.lignes.map((l, i) => (
              <tr key={l.heure} data-planche-serie-ombres-ligne={l.nom ? "groupe" : "sans"}>
                <td>{l.nom ? <><span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[i % PALETTE_ANALYSE.length] }} /><span translate="no">{l.nom}</span></> : t("planche.f17.serie-ombres.aucun-groupe", { h: texteHeureEtude(l.heure) })}</td>
                <td><b>{l.aire === null ? "—" : t("planche.f17.heures.m2", { n: nombreF17(l.aire, 2) })}</b></td>
                <td>{l.part !== null ? pourcentF17(l.part) : l.motif ? t(`planche.f17.serie-ombres.motif.${l.motif}`) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="inspecteur-aide">{t("planche.f17.serie-ombres.note")}</p>
      <Ligne libelle={t("planche.f17.heures.conformite")}>{t("planche.f17.heures.conformite-valeur")}</Ligne>
      </div>
    </SectionF17>
  );
}

/** Section « Ombres cumulées » : faces, grille et période du socle 0, calcul hors du fil annulable, valeurs par face. */
export function SectionOmbresCumulees(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly annee: number;
  readonly faces: readonly string[];
  readonly pas: number;
  readonly reglagePas: boolean;
  readonly onReglerPas: () => void;
  readonly points: number | null;
  readonly periode: PeriodeAnalyse;
  readonly onPeriode: (p: PeriodeAnalyse) => void;
  readonly legale: boolean;
  readonly calculer: ReactNode;
  readonly avancement: { readonly faits: number; readonly total: number } | null;
  readonly onAnnuler: () => void;
  readonly refus: string | null;
  readonly resultat: ResultatOmbresCumulees | null;
  readonly nomsResultat: readonly string[];
  readonly classes: ClassesAnalyse | null;
  readonly onEffacer: () => void;
}) {
  const r = p.resultat;
  const jours = r ? r.ensoleillement.jours : 0;
  return (
    <SectionF17 nom="ombres-cumulees" titre={t("planche.f17.cumul.section")} position={p.position} refus={p.refus} resultat={r}
      resume={resumeCalcul(p.faces.length, p.avancement !== null, r ? r.faces.length : null)}>
      <div className="planche-f17" data-planche-ombres-cumulees>
      <Ligne libelle={t("planche.f17.heures.faces")} attribut="data-planche-cumul-faces">
        {p.faces.length === 0 ? t("planche.f17.heures.faces-aucune") : t("planche.f17.heures.faces-valeur", { n: String(p.faces.length), noms: p.faces.slice(0, 3).join(", ") + (p.faces.length > 3 ? "…" : "") })}
      </Ligne>
      <div className="planche-f17-ligne">
        <span>{t("planche.f17.heures.pas")}</span>
        <button type="button" className="planche-f17-valeur" aria-pressed={p.reglagePas} title={t("planche.f17.heures.pas-regler")} aria-label={t("planche.f17.heures.pas-regler")} onClick={p.onReglerPas} data-planche-cumul-pas>
          {t("planche.f17.heures.metres", { n: nombreF17(p.pas, p.pas % 1 === 0 ? 0 : 1) })}
        </button>
      </div>
      <Ligne libelle={t("planche.f17.heures.points")} attribut="data-planche-cumul-points">
        {t("planche.f17.heures.points-valeur", { n: p.points === null ? "—" : p.points.toLocaleString(NOMBRES), max: MAX_POINTS_ANALYSE.toLocaleString(NOMBRES) })}
      </Ligne>
      <span className="planche-f17-sous-titre">{t(p.legale ? "planche.f17.heures.periode-legale" : "planche.f17.heures.periode-solaire")}</span>
      <ChampsPeriode annee={p.annee} periode={p.periode} onPeriode={p.onPeriode} prefixe="cumul" />
      <div className="planche-f17-actions">
        {p.calculer}
        {r && <button type="button" onClick={p.onEffacer} data-planche-cumul-effacer>{t("planche.f17.heures.effacer")}</button>}
      </div>
      {p.avancement && (
        <div className="planche-f17-avancement" role="status" data-planche-cumul-avancement>
          <progress max={p.avancement.total} value={p.avancement.faits} />
          <span>{t("planche.f17.heures.avancement", { f: String(p.avancement.faits), t: String(p.avancement.total) })}</span>
          <button type="button" onClick={p.onAnnuler} data-planche-cumul-annuler>{t("planche.f17.heures.annuler")}</button>
        </div>
      )}
      {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-cumul-refus>{p.refus}</p>}
      {r && (
        <>
          <table className="planche-f17-tableau" data-planche-cumul-tableau>
            <thead>
              <tr>
                <th>{t("planche.f17.heures.col.face")}</th>
                <th>{t("planche.f17.heures.col.aire")}</th>
                <th>{t("planche.f17.heures.col.moyenne")}</th>
                <th>{t("planche.f17.heures.col.min")}</th>
                <th>{t("planche.f17.heures.col.max")}</th>
                <th>{t("planche.f17.cumul.col.ombre")}</th>
              </tr>
            </thead>
            <tbody>
              {r.faces.map((f, i) => {
                const k = p.classes ? classeAnalyse(f.moyenne * 100, p.classes.min, p.classes.pas) : 0;
                return (
                  <tr key={f.cle} data-planche-cumul-face={f.cle}>
                    <td><span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[k] }} />{p.nomsResultat[i] ?? f.cle}</td>
                    <td>{t("planche.f17.heures.m2", { n: nombreF17(f.aire, f.aire < 10 ? 1 : 0) })}</td>
                    <td><b data-planche-cumul-moyenne>{pourcentF17(f.moyenne, 0)}</b></td>
                    <td data-planche-cumul-min>{pourcentF17(f.min, 0)}</td>
                    <td data-planche-cumul-max>{pourcentF17(f.max, 0)}</td>
                    <td>{t("planche.f17.cumul.hj", { n: nombreF17(jours > 0 ? f.heuresOmbre / jours : 0, 1) })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="inspecteur-aide" data-planche-cumul-definition>{t("planche.f17.cumul.definition", { h: nombreF17(jours > 0 ? r.heuresSoleilLeve / jours : 0, 1) })}</p>
          <p className="planche-f17-hypotheses" data-planche-cumul-hypotheses>{t("planche.f17.heures.hypotheses")}</p>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-cumul-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
        </>
      )}
      <p className="inspecteur-aide">{t("planche.f17.cumul.note")}</p>
      </div>
    </SectionF17>
  );
}

// ——————————————————————————————————————————————————— Lot 5 : ombre ajoutée sur les voisins

export type CarteOmbreVoisins = "ajoutee" | "avant" | "apres";

/** Section « Ombre sur les voisins » du panneau Ombres (maquettes validées le 5 décembre 2026, n° 103). */
export function SectionOmbreVoisins(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly voisins: string | null;
  readonly projet: string | null;
  readonly onPrendreVoisins: () => void;
  readonly onViderVoisins: () => void;
  readonly onPrendreProjet: () => void;
  readonly onViderProjet: () => void;
  readonly pas: number;
  readonly reglagePas: boolean;
  readonly onReglerPas: () => void;
  readonly points: number | null;
  readonly dates: readonly DateEtude[];
  readonly onDates: (d: readonly DateEtude[]) => void;
  readonly de: number;
  readonly a: number;
  readonly pasMinutes: number;
  readonly onHeures: (h: { de: number; a: number; pasMinutes: number }) => void;
  readonly instants: number | null;
  readonly calculer: ReactNode;
  readonly avancement: { readonly faits: number; readonly total: number; readonly texte: string } | null;
  readonly onAnnuler: () => void;
  readonly refus: string | null;
  readonly resultat: ResultatOmbreVoisins | null;
  readonly nomsResultat: readonly string[];
  readonly datesResultat: readonly DateEtude[];
  readonly legale: boolean;
  readonly onglet: number;
  readonly onOnglet: (k: number) => void;
  readonly carte: CarteOmbreVoisins;
  readonly onCarte: (c: CarteOmbreVoisins) => void;
  readonly seuil: string;
  readonly source: string;
  readonly onSeuil: (seuil: string, source: string) => void;
  readonly comparaison: ComparaisonSeuil | null;
  readonly refusSeuil: string | null;
  readonly onEffacer: () => void;
}) {
  const [calendrier, setCalendrier] = useState(false);
  const r = p.resultat;
  const k = Math.max(0, Math.min(p.onglet, (r?.periodes.length ?? 1) - 1));
  const per = r?.periodes[k];
  const hj = (v: number) => (per && per.jours > 0 ? v / per.jours : 0);
  const m2 = (v: number) => t("planche.f17.heures.m2", { n: nombreF17(v, v > 0 && v < 10 ? 1 : 0) });
  return (
    <SectionF17 nom="ombre-voisins" titre={t("planche.f17.voisins.section")} position={p.position} refus={r ? p.refusSeuil : p.refus} resultat={r}
      resume={p.avancement ? t("planche.section.calcul-en-cours") : r ? t("planche.section.calcule", { quoi: compte("faces", per?.faces.length ?? 0) }) : t("planche.section.non-calcule", { quoi: p.voisins ?? t("planche.section.voisin-aucun") })}>
      <div className="planche-f17" data-planche-ombre-voisins>
      {!r || !per ? (
        <>
          <Ligne libelle={t("planche.f17.voisins.voisins")} attribut="data-planche-voisins-voisins">{p.voisins ?? t("planche.f17.voisins.voisins-aucun")}</Ligne>
          <div className="planche-f17-avancement">
            <button type="button" onClick={p.onPrendreVoisins} data-planche-voisins-prendre-voisins>{t("planche.f17.voisins.prendre")}</button>
            <button type="button" onClick={p.onViderVoisins} data-planche-voisins-vider-voisins>{t("planche.f17.voisins.vider")}</button>
          </div>
          <Ligne libelle={t("planche.f17.voisins.projet")} attribut="data-planche-voisins-projet">{p.projet ?? t("planche.f17.voisins.projet-aucun")}</Ligne>
          <div className="planche-f17-avancement">
            <button type="button" onClick={p.onPrendreProjet} data-planche-voisins-prendre-projet>{t("planche.f17.voisins.prendre")}</button>
            <button type="button" onClick={p.onViderProjet} data-planche-voisins-vider-projet>{t("planche.f17.voisins.vider")}</button>
          </div>
          <div className="planche-f17-ligne">
            <span>{t("planche.f17.heures.pas")}</span>
            <button type="button" className="planche-f17-valeur" aria-pressed={p.reglagePas} title={t("planche.f17.heures.pas-regler")} aria-label={t("planche.f17.heures.pas-regler")} onClick={p.onReglerPas} data-planche-voisins-pas>
              {t("planche.f17.heures.metres", { n: nombreF17(p.pas, p.pas % 1 === 0 ? 0 : 1) })}
            </button>
          </div>
          <Ligne libelle={t("planche.f17.heures.points")} attribut="data-planche-voisins-points">
            {t("planche.f17.heures.points-valeur", { n: p.points === null ? "—" : p.points.toLocaleString(NOMBRES), max: MAX_POINTS_ANALYSE.toLocaleString(NOMBRES) })}
          </Ligne>
          <span className="planche-f17-sous-titre">{t("planche.f17.voisins.dates")}</span>
          <div className="planche-f17-dates">
            {p.dates.map((d) => (
              <button key={`${d.mois}-${d.jour}`} type="button" aria-label={t("planche.f17.etude.retirer-date", { date: nomDateF17(d.mois, d.jour) })} title={t("planche.f17.etude.retirer-date", { date: nomDateF17(d.mois, d.jour) })} onClick={() => p.onDates(p.dates.filter((x) => x !== d))} data-planche-voisins-date={`${d.mois}-${d.jour}`}>
                {nomDateF17(d.mois, d.jour)}
              </button>
            ))}
            {calendrier ? (
              <input
                type="date"
                autoFocus
                onChange={(e) => {
                  const d = lireJour(e.target.value);
                  if (!d) return;
                  if (!p.dates.some((x) => x.mois === d.mois && x.jour === d.jour)) p.onDates([...p.dates, d]);
                  setCalendrier(false);
                }}
                onBlur={() => setCalendrier(false)}
                data-planche-voisins-calendrier
              />
            ) : (
              <button type="button" className="planche-f17-ajouter" onClick={() => setCalendrier(true)} data-planche-voisins-ajouter-date>{t("planche.f17.etude.ajouter-date")}</button>
            )}
          </div>
          <div className="planche-f17-heures">
            <label>
              {t("planche.f17.heures.de")}
              <select value={String(p.de)} onChange={(e) => p.onHeures({ de: Number(e.target.value), a: p.a, pasMinutes: p.pasMinutes })} data-planche-voisins-de>
                {HEURES_PERIODE.slice(0, 24).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
              </select>
            </label>
            <label>
              {t("planche.f17.heures.a")}
              <select value={String(p.a)} onChange={(e) => p.onHeures({ de: p.de, a: Number(e.target.value), pasMinutes: p.pasMinutes })} data-planche-voisins-a>
                {HEURES_PERIODE.slice(1).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
              </select>
            </label>
            <label>
              {t("planche.f17.heures.pas-periode")}
              <select value={String(p.pasMinutes)} onChange={(e) => p.onHeures({ de: p.de, a: p.a, pasMinutes: Number(e.target.value) })} data-planche-voisins-pas-minutes>
                {PAS_MINUTES_PROPOSES.map((n) => <option key={n} value={String(n)}>{t("planche.f17.heures.minutes-n", { n: String(n) })}</option>)}
              </select>
            </label>
          </div>
          <Ligne libelle={t("planche.f17.voisins.instants", { n: String(p.dates.length) })} attribut="data-planche-voisins-instants">
            {p.instants === null ? "—" : t("planche.f17.voisins.instants-valeur", { n: p.instants.toLocaleString(NOMBRES), max: MAX_INSTANTS_ANALYSE.toLocaleString(NOMBRES) })}
          </Ligne>
          {p.calculer}
          {p.avancement && (
            <div className="planche-f17-avancement" role="status" data-planche-voisins-avancement>
              <progress max={p.avancement.total} value={p.avancement.faits} />
              <span>{p.avancement.texte}</span>
              <button type="button" onClick={p.onAnnuler} data-planche-voisins-annuler>{t("planche.f17.heures.annuler")}</button>
            </div>
          )}
          {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-voisins-refus>{p.refus}</p>}
          <p className="inspecteur-aide">{t("planche.f17.voisins.note", { points: MAX_POINTS_ANALYSE.toLocaleString(NOMBRES), instants: MAX_INSTANTS_ANALYSE.toLocaleString(NOMBRES) })}</p>
        </>
      ) : (
        <>
          <div className="planche-f17-dates" role="tablist">
            {p.datesResultat.map((d, i) => (
              <button key={`${d.mois}-${d.jour}`} type="button" role="tab" aria-selected={i === k} aria-pressed={i === k} onClick={() => p.onOnglet(i)} data-planche-voisins-onglet={`${d.mois}-${d.jour}`}>
                {nomDateF17(d.mois, d.jour)}
              </button>
            ))}
          </div>
          <table className="planche-f17-tableau" data-planche-voisins-tableau>
            <thead>
              <tr>
                <th>{t("planche.f17.heures.col.face")}</th>
                <th>{t("planche.f17.heures.col.orientation")}</th>
                <th>{t("planche.f17.heures.col.aire")}</th>
                <th>{t("planche.f17.voisins.col.avant")}</th>
                <th>{t("planche.f17.voisins.col.apres")}</th>
                <th>{t("planche.f17.voisins.col.ajoutee")}</th>
                <th>{t("planche.f17.voisins.col.aire-ombre")}</th>
              </tr>
            </thead>
            <tbody>
              {per.faces.map((f, i) => (
                <tr key={f.cle} data-planche-voisins-face={f.cle}>
                  <td>{p.nomsResultat[i] ?? f.cle}</td>
                  <td>{f.orientation === null ? t("planche.f17.voisins.horizontale") : `${nombreF17(f.orientation)}°`}</td>
                  <td>{m2(f.aire)}</td>
                  <td>{nombreF17(hj(f.avant), 1)}</td>
                  <td>{nombreF17(hj(f.apres), 1)}</td>
                  <td><b data-planche-voisins-ajoutee>{nombreF17(hj(f.ajoutee), 1)}</b></td>
                  <td data-planche-voisins-aire-ombre>{m2(f.aireOmbreAjoutee)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}><b>{t("planche.f17.voisins.ensemble")}</b></td>
                <td><b>{m2(per.aireVoisins)}</b></td>
                <td />
                <td />
                <td />
                <td><b>{m2(per.aireOmbreAjoutee)}</b></td>
              </tr>
            </tbody>
          </table>
          <p className="inspecteur-aide">{t("planche.f17.voisins.unite-note", { n: String(per.periode.pasMinutes) })}</p>
          <Ligne libelle={t("planche.f17.voisins.date")}>
            {t(p.legale ? "planche.f17.voisins.date-valeur-legale" : "planche.f17.voisins.date-valeur-solaire", { date: nomDateF17(per.periode.du.mois, per.periode.du.jour), de: `${per.periode.de}:00`, a: `${per.periode.a}:00` })}
          </Ligne>
          <Ligne libelle={t("planche.f17.voisins.projet")}>{p.projet ?? "—"}</Ligne>
          <Ligne libelle={t("planche.f17.voisins.aire-voisins")}>{m2(per.aireVoisins)}</Ligne>
          <Ligne libelle={t("planche.f17.voisins.aire-ombre")} attribut="data-planche-voisins-aire-ombre-total">{m2(per.aireOmbreAjoutee)}</Ligne>
          <Ligne libelle={t("planche.f17.voisins.plus-forte")}>{t("planche.f17.voisins.hj", { n: nombreF17(hj(Math.max(0, ...per.faces.map((f) => f.ajouteeMax))), 1) })}</Ligne>
          <span className="planche-f17-sous-titre">{t("planche.f17.voisins.carte")}</span>
          <div className="planche-f17-dates">
            {(["ajoutee", "avant", "apres"] as const).map((c) => (
              <button key={c} type="button" aria-pressed={p.carte === c} onClick={() => p.onCarte(c)} data-planche-voisins-carte={c}>
                {t(`planche.f17.voisins.carte.${c}`)}
              </button>
            ))}
          </div>
          <p className="planche-f17-hypotheses" data-planche-voisins-hypotheses>{t("planche.f17.voisins.hypotheses")}</p>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-voisins-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
          <label className="planche-f17-champ">
            {t("planche.f17.voisins.seuil")}
            <input type="text" inputMode="decimal" value={p.seuil} placeholder={t("planche.f17.heures.seuil-aucun")} onChange={(e) => p.onSeuil(e.target.value, p.source)} data-planche-voisins-seuil />
          </label>
          <label className="planche-f17-champ">
            {t("planche.f17.heures.source")}
            <input type="text" value={p.source} placeholder={t("planche.f17.heures.source-obligatoire")} onChange={(e) => p.onSeuil(p.seuil, e.target.value)} data-planche-voisins-source />
          </label>
          {p.refusSeuil && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-voisins-refus-seuil>{p.refusSeuil}</p>}
          {p.comparaison && (
            <div className="planche-f17" data-planche-voisins-comparaison>
              <span className="planche-f17-sous-titre">{t("planche.f17.heures.comparaison", { s: nombreF17(p.comparaison.seuil.heuresParJour, 1), src: p.comparaison.seuil.source })}</span>
              {p.comparaison.faces.map((c, i) => (
                <Ligne key={c.cle} libelle={p.nomsResultat[i] ?? c.cle}>{t(c.atteint ? "planche.f17.heures.atteint" : "planche.f17.heures.non-atteint")}</Ligne>
              ))}
            </div>
          )}
          <button type="button" onClick={p.onEffacer} data-planche-voisins-effacer>{t("planche.f17.heures.effacer")}</button>
          <p className="inspecteur-aide">{t("planche.f17.voisins.note-seuil")}</p>
        </>
      )}
      </div>
    </SectionF17>
  );
}

// ——————————————————————————————————————————————————————————— F17, lot 6 : irradiation (maquettes f17-lot6a à 6c, n° 104)

const kilo = (n: number): string => Math.round(n).toLocaleString(NOMBRES);
const coordonnee = (v: number, pos: string, neg: string): string => `${nombreF17(Math.abs(v), 2)} ${v >= 0 ? pos : neg}`;

/** Fichier météo lu (son nom et ce que dit son en-tête), tel que la section le montre. */
export interface MeteoAffichee {
  readonly nom: string;
  readonly lieu: LieuMeteo;
  readonly heures: number;
}

export function SectionIrradiation(p: {
  /** L'Emplacement est défini ; sinon le résumé dit « Position requise ». */
  readonly position: boolean;
  readonly annee: number;
  readonly lire: ReactNode;
  readonly meteo: MeteoAffichee | null;
  /** Distance du lieu du fichier à l'Emplacement (km) ; `null` sans Emplacement. */
  readonly distance: number | null;
  readonly ecartMax: string;
  readonly onEcartMax: (v: string) => void;
  readonly source: string;
  readonly onSource: (v: string) => void;
  readonly periode: PeriodeIrradiation;
  readonly onPeriode: (p: PeriodeIrradiation) => void;
  readonly ciel: ModeleCiel;
  readonly onCiel: (c: ModeleCiel) => void;
  readonly albedo: string;
  readonly albedoSource: string;
  readonly onAlbedo: (valeur: string, source: string) => void;
  readonly calculer: ReactNode;
  /** Motif de « Calculer » quand il est refusé (sans fichier, sans source…). */
  readonly motifCalcul: string | null;
  readonly avancement: { readonly faits: number; readonly total: number } | null;
  readonly onAnnuler: () => void;
  /** Archivage du fichier en cours, avant le calcul. */
  readonly archivage: boolean;
  /** Refus du dernier fichier choisi ; le fichier et le résultat précédents restent. */
  readonly avisLecture: string | null;
  readonly refus: string | null;
  /** Nom du fichier météo dont vient le résultat affiché. */
  readonly fichierResultat: string | null;
  readonly resultat: ResultatIrradiation | null;
  readonly nomsResultat: readonly string[];
  readonly classes: ClassesAnalyse | null;
  readonly exporter: ReactNode;
  readonly onEffacer: () => void;
}) {
  const r = p.resultat;
  const m = p.meteo;
  const statuts = (
    <>
      {p.archivage && <p className="inspecteur-aide" role="status" data-planche-irradiation-archivage>{t("planche.f17.irradiation.archivage.en-cours")}</p>}
      {p.avancement && (
        <div className="planche-f17-avancement" role="status" data-planche-irradiation-avancement>
          <progress max={p.avancement.total} value={p.avancement.faits} />
          <span>{t("planche.f17.heures.avancement", { f: String(p.avancement.faits), t: String(p.avancement.total) })}</span>
          <button type="button" onClick={p.onAnnuler} data-planche-irradiation-annuler>{t("planche.f17.heures.annuler")}</button>
        </div>
      )}
      {p.avisLecture && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-irradiation-refus="lecture">{p.avisLecture}</p>}
      {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-irradiation-refus="calcul">{p.refus}</p>}
    </>
  );
  const admis = Number(p.ecartMax.replace(",", "."));
  return (
    <SectionF17 nom="irradiation" titre={t("planche.f17.irradiation.section")} position={p.position} refus={p.refus || (p.avisLecture && !r) ? t("planche.section.irradiation.refusee") : null} resultat={r}
      resume={t(p.avancement || p.archivage ? "planche.section.calcul-en-cours" : r ? "planche.section.irradiation.calculee" : m ? "planche.section.irradiation.fichier" : "planche.section.irradiation.sans-meteo")}>
      <div className="planche-f17" data-planche-irradiation>
      {!r ? (
        <>
          {p.lire}
          {!m ? (
            <>
              <Ligne libelle={t("planche.f17.irradiation.fichier-meteo")} attribut="data-planche-irradiation-fichier">{t("planche.f17.irradiation.aucun")}</Ligne>
              <div className="planche-f17-ligne" data-planche-irradiation-statut>
                <span>{t("planche.f17.irradiation.irradiation")}</span>
                <b className="planche-f17-refus">{t("planche.f17.irradiation.non-evaluee")}</b>
              </div>
            </>
          ) : (
            <>
              <Ligne libelle={t("planche.f17.irradiation.fichier")} attribut="data-planche-irradiation-fichier"><span translate="no">{m.nom}</span></Ligne>
              <Ligne libelle={t("planche.f17.irradiation.lieu")} attribut="data-planche-irradiation-lieu">{[m.lieu.nom, m.lieu.region, m.lieu.pays].filter(Boolean).join(", ") || "—"}</Ligne>
              <Ligne libelle={t("planche.f17.irradiation.coordonnees")}>{`${coordonnee(m.lieu.latitude, "N", "S")} ; ${coordonnee(m.lieu.longitude, "E", LANGUE_INTERFACE === "en" ? "W" : "O")}`}</Ligne>
              <Ligne libelle={t("planche.f17.irradiation.fuseau")}>{t("planche.f17.irradiation.fuseau-valeur", { f: `${m.lieu.fuseau >= 0 ? "+" : "−"}${nombreF17(Math.abs(m.lieu.fuseau), m.lieu.fuseau % 1 === 0 ? 0 : 1)}`, alt: Number.isFinite(m.lieu.altitude) ? `${nombreF17(m.lieu.altitude)} m` : "—" })}</Ligne>
              <Ligne libelle={t("planche.f17.irradiation.source-fichier")}>{m.lieu.sourceFichier || "—"}</Ligne>
              <Ligne libelle={t("planche.f17.irradiation.heures-lues")} attribut="data-planche-irradiation-heures">{t("planche.f17.irradiation.heures-lues-valeur", { n: kilo(m.heures), t: kilo(HEURES_EPW) })}</Ligne>
              <div className="planche-f17-ligne" data-planche-irradiation-ecart>
                <span>{t("planche.f17.irradiation.ecart")}</span>
                <b className={p.distance !== null && Number.isFinite(admis) && p.distance <= admis ? undefined : "planche-f17-refus"}>{p.distance === null ? t("planche.f17.irradiation.ecart-sans-emplacement") : `${nombreF17(p.distance, 1)} km`}</b>
              </div>
            </>
          )}
          <label className="planche-f17-champ">
            {t("planche.f17.irradiation.ecart-admis")}
            <input type="text" inputMode="decimal" value={p.ecartMax} onChange={(e) => p.onEcartMax(e.target.value)} data-planche-irradiation-ecart-max />
          </label>
          <label className="planche-f17-champ">
            {t("planche.f17.irradiation.source")}
            <input type="text" value={p.source} placeholder={t("planche.f17.irradiation.source-placeholder")} onChange={(e) => p.onSource(e.target.value)} data-planche-irradiation-source />
          </label>
          <p className="inspecteur-aide">{t("planche.f17.irradiation.source-note")}</p>
          <div className="planche-f17-heures">
            <label>
              {t("planche.f17.heures.du")}
              <input type="date" value={valeurJour(p.annee, p.periode.du)} onChange={(e) => { const d = lireJour(e.target.value); if (d) p.onPeriode({ ...p.periode, du: d }); }} data-planche-irradiation-du />
            </label>
            <label>
              {t("planche.f17.heures.au")}
              <input type="date" value={valeurJour(p.annee, p.periode.au)} onChange={(e) => { const d = lireJour(e.target.value); if (d) p.onPeriode({ ...p.periode, au: d }); }} data-planche-irradiation-au />
            </label>
          </div>
          <label className="planche-f17-champ">
            {t("planche.f17.irradiation.ciel")}
            <select value={p.ciel} onChange={(e) => p.onCiel(e.target.value as ModeleCiel)} data-planche-irradiation-ciel>
              <option value="isotrope-masques">{t("planche.f17.irradiation.ciel.isotrope-masques")}</option>
              <option value="isotrope">{t("planche.f17.irradiation.ciel.isotrope")}</option>
            </select>
          </label>
          <label className="planche-f17-champ">
            {t("planche.f17.irradiation.albedo")}
            <input type="text" inputMode="decimal" value={p.albedo} placeholder={t("planche.f17.irradiation.albedo-placeholder")} onChange={(e) => p.onAlbedo(e.target.value, p.albedoSource)} data-planche-irradiation-albedo />
          </label>
          <label className="planche-f17-champ">
            {t("planche.f17.irradiation.albedo-source")}
            <input type="text" value={p.albedoSource} placeholder={t("planche.f17.irradiation.albedo-source-placeholder")} onChange={(e) => p.onAlbedo(p.albedo, e.target.value)} data-planche-irradiation-albedo-source />
          </label>
          {p.calculer}
          {p.motifCalcul && !p.avancement && <p className="inspecteur-aide" data-planche-irradiation-motif>{p.motifCalcul}</p>}
          {statuts}
          <p className="inspecteur-aide">{t("planche.f17.irradiation.note")}</p>
        </>
      ) : (
        <>
          <Ligne libelle={t("planche.f17.irradiation.fichier-meteo")} attribut="data-planche-irradiation-fichier">{t("planche.f17.irradiation.fichier-valeur", { nom: p.fichierResultat ?? "" })}</Ligne>
          {statuts}
          <Ligne libelle={t("planche.f17.irradiation.periode")} attribut="data-planche-irradiation-periode">{t("planche.f17.irradiation.periode-valeur", { du: nomDateF17(r.periode.du.mois, r.periode.du.jour), au: nomDateF17(r.periode.au.mois, r.periode.au.jour), n: String(r.jours) })}</Ligne>
          <table className="planche-f17-tableau" data-planche-irradiation-tableau>
            <thead>
              <tr>
                <th>{t("planche.f17.heures.col.face")}</th>
                <th>{t("planche.f17.heures.col.aire")}</th>
                <th>{t("planche.f17.heures.col.moyenne")}</th>
                <th>{t("planche.f17.heures.col.min")}</th>
                <th>{t("planche.f17.heures.col.max")}</th>
                <th>{t("planche.f17.irradiation.col.kwh")}</th>
              </tr>
            </thead>
            <tbody>
              {r.faces.map((f, i) => {
                const k = p.classes ? classeAnalyse(f.moyenne, p.classes.min, p.classes.pas) : 0;
                return (
                  <tr key={f.cle} data-planche-irradiation-face={f.cle}>
                    <td><span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[k] }} />{p.nomsResultat[i] ?? f.cle}</td>
                    <td>{t("planche.f17.heures.m2", { n: nombreF17(f.aire, f.aire < 10 ? 1 : 0) })}</td>
                    <td><b data-planche-irradiation-moyenne>{kilo(f.moyenne)}</b></td>
                    <td>{kilo(f.min)}</td>
                    <td>{kilo(f.max)}</td>
                    <td>{kilo(f.energie)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <table className="planche-f17-tableau" data-planche-irradiation-parts>
            <thead>
              <tr>
                <th>{t("planche.f17.heures.col.face")}</th>
                <th>{t("planche.f17.irradiation.col.direct")}</th>
                <th>{t("planche.f17.irradiation.col.diffus")}</th>
                <th>{t("planche.f17.irradiation.col.reflechi")}</th>
                <th>{t("planche.f17.irradiation.col.masque")}</th>
              </tr>
            </thead>
            <tbody>
              {r.faces.map((f, i) => (
                <tr key={f.cle} data-planche-irradiation-parts-face={f.cle}>
                  <td>{p.nomsResultat[i] ?? f.cle}</td>
                  <td data-planche-irradiation-direct>{kilo(f.direct)}</td>
                  <td data-planche-irradiation-diffus>{kilo(f.diffus)}</td>
                  <td data-planche-irradiation-reflechi>{f.reflechi === null ? t("planche.f17.irradiation.non-evalue") : kilo(f.reflechi)}</td>
                  <td>{f.partMasquee === null ? "—" : `${nombreF17(f.partMasquee * 100)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="inspecteur-aide">{t(r.annee ? "planche.f17.irradiation.unite-an" : "planche.f17.irradiation.unite-periode")}</p>
          <p className="planche-f17-hypotheses" data-planche-irradiation-hypotheses>
            {t("planche.f17.irradiation.hypotheses", {
              ciel: t(r.ciel === "isotrope-masques" ? "planche.f17.irradiation.hyp-ciel-masques" : "planche.f17.irradiation.hyp-ciel-libre"),
              reflechi: r.albedo ? t("planche.f17.irradiation.hyp-reflechi-oui", { a: nombreF17(r.albedo.valeur, 2), s: r.albedo.source }) : t("planche.f17.irradiation.hyp-reflechi-non"),
            })}
          </p>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-irradiation-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
          {p.exporter}
          <button type="button" onClick={p.onEffacer} data-planche-irradiation-effacer>{t("planche.f17.heures.effacer")}</button>
        </>
      )}
      </div>
    </SectionF17>
  );
}
