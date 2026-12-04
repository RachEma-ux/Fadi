/**
 * Famille F17 « Analyses », lots 1 et 2 (maquettes validées le 29 novembre 2026, point 34) : sections des panneaux
 * Ombres et Scènes.
 * - Étude solaire : dates (21 mars, 21 juin, 21 décembre proposés, d'autres au calendrier), heures De / À / Pas, puis
 *   « Créer les scènes » ;
 * - Série d'images : scènes cochées, une image PNG par scène dans un seul .zip, pied d'image ;
 * - Diagramme solaire 3D : affichage autour du point de base, « Poser dans le modèle » ;
 * - Course solaire depuis un point : la date des Ombres en quatrième course (case à cocher), périodes masquées.
 * Aucun calcul ici : tout vient du modèle pur (`etude-solaire.ts`, `soleil-l5.ts`).
 */
import { type DateEtude, PAS_HEURES_DIAGRAMME, type ResultatCourseSolaire, texteHeure, texteHeureEtude } from "@parcours/sandbox-planche-model";
import { type ReactNode, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";

/** Nombre écrit à la française (virgule) ou à l'anglaise selon la langue de l'interface. */
export const nombreF17 = (n: number, d = 0): string => (LANGUE_INTERFACE === "en" ? n.toFixed(d) : n.toFixed(d).replace(".", ","));

/** « 21 juin » (« 21 June ») : jour et mois, sans année. L’année de référence bissextile préserve le 29 février. */
export function nomDateF17(mois: number, jour: number): string {
  return new Intl.DateTimeFormat(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(Date.UTC(2000, mois - 1, jour));
}

/** « 21 juin 2026 ». */
export function nomDateCompleteF17(annee: number, mois: number, jour: number): string {
  return new Intl.DateTimeFormat(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(annee, mois - 1, jour));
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
    <div className="planche-f17" data-planche-etude-solaire>
      <h4>{t("planche.f17.etude.section")}</h4>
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
        {nombre === null ? "—" : t("planche.f17.etude.compte-valeur", { d: String(dates.length), h: String(heures), n: String(nombre) })}
      </Ligne>
      {exemple && <Ligne libelle={t("planche.f17.etude.nom")}>« {nomSceneEtude(exemple.mois, exemple.jour, de <= 13 && a >= 13 ? 13 : de)} »</Ligne>}
      {commande}
      {refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-etude-refus>{refus}</p>}
      <p className="inspecteur-aide">{t("planche.f17.etude.note", { n: String(nombre ?? 0) })}</p>
    </div>
  );
}

export function SectionSerieImages({ cochees, commande }: { cochees: number; commande: ReactNode }) {
  return (
    <div className="planche-f17" data-planche-serie-images>
      <h4>{t("planche.f17.serie.section")}</h4>
      <Ligne libelle={t("planche.f17.serie.cochees")} attribut="data-planche-serie-cochees">{String(cochees)}</Ligne>
      <Ligne libelle={t("planche.f17.serie.format")}>{t("planche.f17.serie.format-valeur")}</Ligne>
      <Ligne libelle={t("planche.f17.serie.pied")}>{t("planche.f17.serie.pied-valeur")}</Ligne>
      {commande}
      <p className="inspecteur-aide">{t("planche.f17.serie.note")}</p>
    </div>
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
    <div className="planche-f17" data-planche-diagramme-solaire>
      <h4>{t("planche.f17.diagramme.section")}</h4>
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
