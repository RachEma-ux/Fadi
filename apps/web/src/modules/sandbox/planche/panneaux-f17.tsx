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
import { type ClassesAnalyse, type ComparaisonSeuil, type DateEtude, HEURES_EPW, type LieuMeteo, MAX_POINTS_ANALYSE, type ModeleCiel, PALETTE_ANALYSE, PAS_HEURES_DIAGRAMME, type PeriodeAnalyse, type PeriodeIrradiation, type ResultatCourseSolaire, type ResultatEnsoleillement, type ResultatIrradiation, classeAnalyse, texteHeure, texteHeureEtude } from "@parcours/sandbox-planche-model";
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

/** Nom d'une face analysée : objet le plus proche et rang, « face 2 » à la racine. */
export const nomFaceAnalyse = (objet: string | null, rang: number): string => (objet ? t("planche.f17.heures.face-objet", { objet, n: String(rang) }) : t("planche.f17.heures.face", { n: String(rang) }));

export function SectionHeuresEnsoleillement(p: {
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
  readonly classes: ClassesAnalyse | null;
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
  const parJour = (v: number) => (r && r.jours > 0 ? v / r.jours : 0);
  return (
    <div className="planche-f17" data-planche-heures-ensoleillement>
      <h4>{t("planche.f17.heures.section")}</h4>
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
            {t("planche.f17.heures.points-valeur", { n: p.points === null ? "—" : p.points.toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR"), max: MAX_POINTS_ANALYSE.toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR") })}
          </Ligne>
          <span className="planche-f17-sous-titre">{t(p.legale ? "planche.f17.heures.periode-legale" : "planche.f17.heures.periode-solaire")}</span>
          <div className="planche-f17-heures">
            <label>
              {t("planche.f17.heures.du")}
              <input type="date" value={valeurJour(p.annee, per.du)} onChange={(e) => { const d = lireJour(e.target.value); if (d) p.onPeriode({ ...per, du: d }); }} data-planche-heures-du />
            </label>
            <label>
              {t("planche.f17.heures.au")}
              <input type="date" value={valeurJour(p.annee, per.au)} onChange={(e) => { const d = lireJour(e.target.value); if (d) p.onPeriode({ ...per, au: d }); }} data-planche-heures-au />
            </label>
            <label>
              {t("planche.f17.heures.pas-periode")}
              <select value={String(per.pasJours)} onChange={(e) => p.onPeriode({ ...per, pasJours: Number(e.target.value) })} data-planche-heures-pas-jours>
                {PAS_JOURS_PROPOSES.map((n) => <option key={n} value={String(n)}>{t(n === 1 ? "planche.f17.heures.un-jour" : "planche.f17.heures.jours-n", { n: String(n) })}</option>)}
              </select>
            </label>
            <label>
              {t("planche.f17.heures.de")}
              <select value={String(per.de)} onChange={(e) => p.onPeriode({ ...per, de: Number(e.target.value) })} data-planche-heures-de>
                {HEURES_PERIODE.slice(0, 24).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
              </select>
            </label>
            <label>
              {t("planche.f17.heures.a")}
              <select value={String(per.a)} onChange={(e) => p.onPeriode({ ...per, a: Number(e.target.value) })} data-planche-heures-a>
                {HEURES_PERIODE.slice(1).map((h) => <option key={h} value={String(h)}>{`${h}:00`}</option>)}
              </select>
            </label>
            <label>
              {t("planche.f17.heures.pas-periode")}
              <select value={String(per.pasMinutes)} onChange={(e) => p.onPeriode({ ...per, pasMinutes: Number(e.target.value) })} data-planche-heures-pas-minutes>
                {PAS_MINUTES_PROPOSES.map((n) => <option key={n} value={String(n)}>{t("planche.f17.heures.minutes-n", { n: String(n) })}</option>)}
              </select>
            </label>
          </div>
          <Ligne libelle={t("planche.f17.heures.jours")} attribut="data-planche-heures-jours">
            {p.jours ? t("planche.f17.heures.jours-valeur", { c: String(p.jours.calcules), t: String(p.jours.total) }) : "—"}
          </Ligne>
          <Ligne libelle={t("planche.f17.heures.instants")} attribut="data-planche-heures-instants">
            {p.instants === null ? "—" : p.instants.toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR")}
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
          <p className="inspecteur-aide">{t("planche.f17.heures.note", { max: MAX_POINTS_ANALYSE.toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR") })}</p>
        </>
      ) : (
        <>
          <Ligne libelle={t("planche.f17.heures.periode")}>
            {t(r.legale ? "planche.f17.heures.periode-valeur-legale" : "planche.f17.heures.periode-valeur-solaire", { du: nomDateF17(r.periode.du.mois, r.periode.du.jour), au: nomDateF17(r.periode.au.mois, r.periode.au.jour) })}
          </Ligne>
          <Ligne libelle={t("planche.f17.heures.jours")}>{t("planche.f17.heures.jours-pas", { c: String(r.joursCalcules), t: String(r.jours), p: String(r.periode.pasJours) })}</Ligne>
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
                const moy = parJour(f.moyenne);
                const k = p.classes ? Math.max(0, Math.min(PALETTE_ANALYSE.length - 1, Math.floor((moy - p.classes.min) / p.classes.pas + 1e-9))) : 0;
                return (
                  <tr key={f.cle} data-planche-heures-face={f.cle}>
                    <td><span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[k] }} />{p.nomsResultat[i] ?? f.cle}</td>
                    <td>{f.orientation === null ? "—" : `${nombreF17(f.orientation)}°`}</td>
                    <td>{t("planche.f17.heures.m2", { n: nombreF17(f.aire, f.aire < 10 ? 1 : 0) })}</td>
                    <td><b data-planche-heures-moyenne>{nombreF17(moy, 1)}</b></td>
                    <td>{nombreF17(parJour(f.min), 1)}</td>
                    <td>{nombreF17(parJour(f.max), 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="inspecteur-aide">{t("planche.f17.heures.unite-note")}</p>
          <p className="planche-f17-hypotheses" data-planche-heures-hypotheses>{t("planche.f17.heures.hypotheses")}</p>
          <Ligne libelle={t("planche.f17.heures.conformite")} attribut="data-planche-heures-conformite">{t("planche.f17.heures.conformite-valeur")}</Ligne>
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
  );
}

/** Légende commune des cartes d'analyse (socle 0), en surcouche de la vue : cinq classes d'égale étendue. */
export function LegendeAnalyse({ classes, titre, decimales = 1 }: { classes: ClassesAnalyse; titre: string; decimales?: number }) {
  return (
    <div className="planche-f17-legende" data-planche-legende-analyse>
      <b>{titre}</b>
      {[...PALETTE_ANALYSE.keys()].reverse().map((i) => (
        <div key={i} className="planche-f17-legende-classe" data-planche-legende-classe={i}>
          <span className="planche-f17-pastille" style={{ background: PALETTE_ANALYSE[i] }} />
          {t("planche.f17.heures.legende-classe", { de: nombreF17(classes.bornes[i] ?? 0, decimales), a: nombreF17(classes.bornes[i + 1] ?? classes.max, decimales) })}
        </div>
      ))}
      <small>{t("planche.f17.heures.legende-note")}</small>
    </div>
  );
}

// ——————————————————————————————————————————————————————————— F17, lot 6 : irradiation (maquettes f17-lot6a à 6c, n° 104)

const kilo = (n: number): string => Math.round(n).toLocaleString(LANGUE_INTERFACE === "en" ? "en-GB" : "fr-FR");
const coordonnee = (v: number, pos: string, neg: string): string => `${nombreF17(Math.abs(v), 2)} ${v >= 0 ? pos : neg}`;

/** Fichier météo lu (son nom et ce que dit son en-tête), tel que la section le montre. */
export interface MeteoAffichee {
  readonly nom: string;
  readonly lieu: LieuMeteo;
  readonly heures: number;
}

export function SectionIrradiation(p: {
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
  readonly refus: string | null;
  readonly resultat: ResultatIrradiation | null;
  readonly nomsResultat: readonly string[];
  readonly classes: ClassesAnalyse | null;
  readonly exporter: ReactNode;
  readonly onEffacer: () => void;
}) {
  const r = p.resultat;
  const m = p.meteo;
  const admis = Number(p.ecartMax.replace(",", "."));
  return (
    <div className="planche-f17" data-planche-irradiation>
      <h4>{t("planche.f17.irradiation.section")}</h4>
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
              <Ligne libelle={t("planche.f17.irradiation.fichier")} attribut="data-planche-irradiation-fichier">{m.nom}</Ligne>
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
          {p.avancement && (
            <div className="planche-f17-avancement" role="status" data-planche-irradiation-avancement>
              <progress max={p.avancement.total} value={p.avancement.faits} />
              <span>{t("planche.f17.heures.avancement", { f: String(p.avancement.faits), t: String(p.avancement.total) })}</span>
              <button type="button" onClick={p.onAnnuler} data-planche-irradiation-annuler>{t("planche.f17.heures.annuler")}</button>
            </div>
          )}
          {p.refus && <p className="inspecteur-aide planche-f17-refus" role="status" data-planche-irradiation-refus>{p.refus}</p>}
          <p className="inspecteur-aide">{t("planche.f17.irradiation.note")}</p>
        </>
      ) : (
        <>
          <Ligne libelle={t("planche.f17.irradiation.fichier-meteo")} attribut="data-planche-irradiation-fichier">{t("planche.f17.irradiation.fichier-valeur", { nom: p.meteo?.nom ?? "" })}</Ligne>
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
  );
}
