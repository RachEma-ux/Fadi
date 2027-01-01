/**
 * Cas 2 du catalogue, lot 5 — emplacement, altitudes et soleil (maquettes validées le 28 novembre 2026,
 * `analyses/catalogue-extensions/cas-2/lot-5/`). Réglages par interaction :
 * - ±0,00 du projet (n° 5) : une seule altitude NGF, cliquée puis tapée en place (Entrée enregistre, Échap abandonne) ;
 *   c'est le niveau de référence des Niveaux et le H du point de base ;
 * - système de coordonnées et d'altitudes (n° 92) : liste fermée lue par l'API (systèmes dont Fadi a la définition),
 *   rappelée dans Info modèle ;
 * - altitudes basse et haute et encombrement de l'objet (n° 45, 18) dans Info entité ;
 * - diagramme de la course solaire et des masques depuis un point (n° 110).
 * Interface ≠ base de données : aucune valeur n'est fournie par le code ; une valeur absente est « non évaluée ».
 */
import { type Id, type Modele, type PointDeBase, type ResultatCourseSolaire, type QualiteAltitude, type StatutValeur, encombrement, estStatutValeur, lireAltitude, STATUTS_VALEUR, SYSTEME_VERTICAL_MAX, type desaccordVertical, systemeVerticalPlanche, texteAltitudeZero, texteHeure, versNGF } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { SectionPliable } from "./section-pliable";
import type { SystemesConnus } from "./projections-client";
import { couleurCourse, nomDateF17 } from "./panneaux-f17";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const signe = (v: number): string => {
  const a = Math.round(v * 100) / 100;
  const s = Math.abs(a).toFixed(2).replace(".", separateur());
  return a === 0 ? `±${s}` : a > 0 ? `+${s}` : `−${s}`;
};

export const altitudeSaisieTexte = (v: number): string => texteAltitudeZero(v, separateur());

/** Deux systèmes verticaux d'un projet ancien ; `null` = aucun désaccord. */
export type DesaccordVertical = ReturnType<typeof desaccordVertical>;

/** Statut d'une valeur au féminin (« altitude ») ; l'absence de choix est « statut non précisé ». */
const libelleStatut = (s: StatutValeur | null): string => t(`planche.statut-valeur.altitude.${s ?? "non-precise"}`);

/** Altitude absolue et son système vertical ; sans système déclaré, il est dit « non évalué », jamais supposé. */
export const texteAltitudeAbsolue = (v: number, systeme: string | undefined, sep: "." | ","): string =>
  `${v.toFixed(2).replace(".", sep)} ${systeme || t("planche.l5.systeme-non-evalue")}`;

/** Choix du statut d'une valeur : « Non précisé » tant que personne n'a choisi. */
export function ChoixStatut({ statut, disabled, onStatut, ...donnees }: { statut: StatutValeur | null; disabled: boolean; onStatut: (s: StatutValeur | null) => void } & { readonly [cle: `data-${string}`]: string }) {
  return (
    <select value={statut ?? ""} disabled={disabled} onKeyDown={arreter} onChange={(e) => onStatut(estStatutValeur(e.target.value) ? e.target.value : null)} {...donnees}>
      <option value="">{t("planche.statut-valeur.choix.non-precise")}</option>
      {STATUTS_VALEUR.map((s) => <option key={s} value={s}>{t(`planche.statut-valeur.choix.${s}`)}</option>)}
    </select>
  );
}

/** ±0,00 du projet (n° 5) : valeur cliquée puis tapée en place. */
export function SectionZeroProjet({ session = null, nonLu = false, desaccord = null, reference, qualite, lecture, erreur, onReference, onQualite }: { /** Session partagée : le ±0,00 y est en lecture seule ; voici le motif. */ session?: string | null; /** Le ±0,00 du compte n'est pas encore lu : inconnu, pas vide. */ nonLu?: boolean; desaccord?: DesaccordVertical; reference: number | null; qualite: QualiteAltitude | null; lecture: boolean; erreur: boolean; onReference: (texte: string) => void; onQualite: (q: QualiteAltitude) => void }) {
  const [saisie, setSaisie] = useState<string | null>(null);
  const systeme = qualite?.systemeVertical ?? "";
  const statut = qualite?.statut ?? null;
  const [systemeSaisi, setSystemeSaisi] = useState(systeme);
  useEffect(() => setSystemeSaisi(systeme), [systeme, reference]);
  const poserSysteme = () => {
    if (systemeSaisi.trim() !== systeme) onQualite({ systemeVertical: systemeSaisi.trim(), statut });
  };
  useEffect(() => setSaisie(null), [reference]);
  const texte = nonLu ? t("planche.zero.non-lu") : reference === null ? t("planche.l5.zero.non-declare") : altitudeSaisieTexte(reference);
  return (
    <div className="planche-l5-zero" data-planche-zero={nonLu ? "non-lu" : reference === null ? "non-declare" : reference}>
    <SectionPliable
      nom="zero"
      titre={t("planche.l5.zero.titre")}
      resume={nonLu || reference === null ? <span>{texte}</span> : <><span>{texte}, </span><span>{desaccord ? t("planche.l5.zero.desaccord-resume") : systeme || t("planche.l5.zero.sans-systeme")}, </span><span>{libelleStatut(statut)}</span></>}
      alerte={reference !== null && (systeme === "" || statut === null)}
    >
      <div className="planche-debit-reglages">
        <label className="planche-debit-champ">
          <span>{t("planche.l5.zero.libelle")}</span>
          {saisie === null ? (
            <button type="button" className="planche-l5-valeur" disabled={lecture || nonLu} title={t("planche.l5.zero.modifier")} onClick={() => setSaisie(reference === null ? "" : String(reference).replace(".", separateur()))} data-planche-zero-valeur>
              {texte}
            </button>
          ) : (
            <input
              autoFocus
              value={saisie}
              inputMode="decimal"
              aria-label={t("planche.l5.zero.libelle")}
              aria-invalid={erreur}
              onChange={(e) => setSaisie(e.target.value)}
              onBlur={() => setSaisie(null)}
              onKeyDown={(e) => {
                arreter(e);
                if (e.key === "Enter") {
                  e.preventDefault();
                  onReference(saisie);
                  // Une valeur lisible (ou vide, pour retirer) ferme la saisie ; sinon elle reste ouverte avec l'erreur.
                  if (saisie.trim() === "" || lireAltitude(saisie) !== null) setSaisie(null);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setSaisie(null);
                }
              }}
              data-planche-zero-saisie
            />
          )}
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.l5.zero.systeme")}</span>
          <input value={systemeSaisi} maxLength={SYSTEME_VERTICAL_MAX} disabled={lecture || nonLu || reference === null} onChange={(e) => setSystemeSaisi(e.target.value)} onBlur={poserSysteme} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") poserSysteme(); }} data-planche-zero-systeme />
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.l5.zero.statut")}</span>
          <ChoixStatut statut={statut} disabled={lecture || nonLu || reference === null} onStatut={(x) => onQualite({ systemeVertical: systemeSaisi.trim(), statut: x })} data-planche-zero-statut="" />
        </label>
      </div>
      {desaccord && <p className="inspecteur-aide" role="alert" data-planche-zero-desaccord>{t("planche.l5.zero.desaccord", desaccord)}</p>}
      {session && <p className="inspecteur-aide" data-planche-zero-session>{session}</p>}
      {nonLu && <p className="inspecteur-aide" data-planche-zero-non-lu>{t("planche.zero.non-lu.aide")}</p>}
      <p className="inspecteur-aide">{t("planche.l5.zero.aide")}{!session && !nonLu && ` ${t("planche.l5.zero.aide.cliquer")}`}</p>
      <p className="inspecteur-aide">{t("planche.l5.zero.qualite-aide")}</p>
      {erreur && <p className="inspecteur-aide" role="alert" data-planche-zero-erreur>{t("planche.l5.zero.erreur")}</p>}
    </SectionPliable>
    </div>
  );
}

/** Système de coordonnées et d'altitudes (n° 92) : liste fermée ; il s'enregistre avec le point de base. */
export function SectionSystemes({ point, vertical, systemes, lecture, onSysteme }: { point: PointDeBase | null; vertical: string; systemes: SystemesConnus | null; lecture: boolean; onSysteme: (horizontal: string) => void }) {
  const horizontaux = systemes?.horizontaux ?? [];
  const courant = point?.systeme ?? "";
  const horsListe = courant !== "" && !horizontaux.some((s) => s.code === courant);
  return (
    <section className="planche-l5-systemes" data-planche-systemes={systemes === null ? "non-lu" : String(horizontaux.length)}>
      <h4>{t("planche.l5.systemes.titre")}</h4>
      <div className="planche-debit-reglages">
        <label className="planche-debit-champ">
          <span>{t("planche.l5.systemes.horizontal")}</span>
          <select value={courant} disabled={lecture || !point || systemes === null} onKeyDown={arreter} onChange={(e) => onSysteme(e.target.value)} data-planche-systeme-horizontal>
            {courant === "" && <option value="">{t("planche.l5.systemes.non-declare")}</option>}
            {horizontaux.map((s) => (
              <option key={s.code} value={s.code} translate="no">{s.code}</option>
            ))}
            {horsListe && <option value={courant} translate="no">{t("planche.l5.systemes.prj", { code: courant })}</option>}
          </select>
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.l5.systemes.vertical")}</span>
          <select value={vertical} disabled data-planche-systeme-vertical>
            <option value="">{t("planche.l5.systemes.non-declare")}</option>
            {(systemes?.verticaux ?? []).map((s) => (
              <option key={s.code} value={s.code} translate="no">{s.code}</option>
            ))}
            {vertical && !(systemes?.verticaux ?? []).some((s) => s.code === vertical) && <option value={vertical} translate="no">{vertical}</option>}
          </select>
        </label>
      </div>
      <p className="inspecteur-aide">{t(systemes === null ? "planche.l5.systemes.non-lu" : !point ? "planche.l5.systemes.sans-point" : "planche.l5.systemes.aide")}</p>
    </section>
  );
}

/** Rappel du système et du ±0,00 dans Info modèle (n° 92). */
export function RappelSysteme({ point, reference, qualite }: { point: PointDeBase | null; reference: number | null; qualite: QualiteAltitude | null }) {
  // Le résumé dit ce qui est déclaré, jamais le nom du système ni l'altitude : ils situeraient la parcelle.
  const vertical = systemeVerticalPlanche(qualite, point);
  const declares = [point?.systeme, vertical, reference !== null].filter(Boolean).length;
  return (
    <div className="planche-l5-rappel" data-planche-rappel-systeme={point?.systeme ?? "non-declare"}>
      <SectionPliable nom="systeme" titre={t("planche.l5.systemes.titre")} alerte={declares < 3} resume={t(declares === 3 ? "planche.section.systeme.declare" : declares > 0 ? "planche.section.systeme.partiel" : "planche.section.systeme.absent")}>
      <dl>
        <dt>{t("planche.l5.systemes.horizontal")}</dt>
        <dd translate="no">{point?.systeme || t("planche.l5.systemes.non-declare")}</dd>
        <dt>{t("planche.l5.systemes.vertical")}</dt>
        <dd translate="no">{vertical || t("planche.l5.systemes.non-declare")}</dd>
        <dt>{t("planche.l5.zero.libelle")}</dt>
        <dd data-planche-rappel-zero>{reference === null ? t("planche.l5.zero.non-declare") : `${altitudeSaisieTexte(reference)}, ${libelleStatut(qualite?.statut ?? null)}`}</dd>
      </dl>
      </SectionPliable>
    </div>
  );
}

/** Altitudes basse et haute et encombrement d'une sélection de la racine (n° 45 ; même panneau sur tablette, n° 18). */
/** Altitudes basse et haute en une ligne ; `null` sans encombrement. */
export function resumeAltitudes(modele: Modele, ids: readonly Id[]): string | null {
  const e = encombrement(modele, ids);
  if (!e) return null;
  const basse = signe(e.basse), haute = signe(e.haute);
  return basse === haute ? t("planche.info.resume.altitude", { basse }) : t("planche.info.resume.altitudes", { basse, haute });
}

export function SectionAltitudes({ modele, ids, reference, systemeVertical }: { modele: Modele; ids: readonly Id[]; reference: number | null; systemeVertical?: string }) {
  const e = encombrement(modele, ids);
  if (!e) return null;
  const ligne = (z: number) => {
    const ngf = versNGF(z, reference);
    return `${signe(z)} · ${ngf === null ? t("planche.l5.ngf-non-evaluee") : texteAltitudeAbsolue(ngf, systemeVertical, separateur())}`;
  };
  const n = (v: number) => v.toFixed(2).replace(".", separateur());
  return (
    <>
      <dt>{t("planche.l5.altitude.basse")}</dt>
      <dd data-planche-altitude-basse={e.basse}>{ligne(e.basse)}</dd>
      <dt>{t("planche.l5.altitude.haute")}</dt>
      <dd data-planche-altitude-haute={e.haute}>{ligne(e.haute)}</dd>
      <dt>{t("planche.l5.encombrement")}</dt>
      <dd data-planche-encombrement>{`${n(e.longueur)} × ${n(e.largeur)} × ${n(e.hauteur)} m`}</dd>
    </>
  );
}

/**
 * Contour du ciel masqué : un polygone par intervalle couvert de chaque tranche (un objet en hauteur laisse le ciel
 * dessous), réunis en retirant les bords communs à deux tranches voisines. Dessinés, ces bords laisseraient de fines
 * lignes claires dans la zone masquée.
 */
export function contourMasques(s: ResultatCourseSolaire["silhouette"], xy: (azimut: number, hauteur: number) => [number, number]): string {
  const pt = (azimut: number, hauteur: number) => xy(azimut, hauteur).map((v) => (Math.round(v * 1e3) / 1e3).toString()).join(",");
  const nb = s.intervalles.length;
  // Sommets d'un bord : les hauteurs des deux tranches voisines, pour que chaque segment commun soit le même des deux côtés.
  const bord = (k: number, lo: number, hi: number) =>
    [...new Set([lo, hi, ...[k - 1, k].flatMap((j) => (s.intervalles[(j + nb) % nb] ?? []).flat())])]
      .filter((h) => h >= lo && h <= hi)
      .sort((a, b) => a - b)
      .map((h) => pt(k * s.pas, h));
  const suites = new Map<string, string[]>();
  const retirer = (de: string, a: string): boolean => {
    const i = suites.get(de)?.indexOf(a) ?? -1;
    if (i >= 0) suites.get(de)!.splice(i, 1);
    return i >= 0;
  };
  s.intervalles.forEach((liste, k) => {
    for (const [lo, hi] of liste) {
      const tour = [...bord(k, lo, hi).reverse(), ...bord(k + 1, lo, hi)];
      tour.forEach((de, i) => {
        const a = tour[(i + 1) % tour.length]!;
        if (de !== a && !retirer(a, de)) suites.set(de, [...(suites.get(de) ?? []), a]);
      });
    }
  });
  let d = "";
  for (const depart of suites.keys())
    while (suites.get(depart)?.length) {
      const trace = [depart];
      for (let p = suites.get(depart)!.pop(); p !== undefined && p !== depart; p = suites.get(p)?.pop()) trace.push(p);
      d += `M${trace.join("L")}Z`;
    }
  return d;
}

/** Diagramme solaire (projection stéréographique, nord en haut) : courses du 21 juin, 21 mars, 21 décembre et masques. */
export function DiagrammeCourseSolaire({ resultat, reference, systemeVertical, onFermer }: { resultat: ResultatCourseSolaire; reference: number | null; systemeVertical?: string; onFermer: () => void }) {
  const R = 150;
  const C = 170;
  const xy = (azimut: number, hauteur: number): [number, number] => {
    const r = R * Math.tan(((90 - Math.max(0, hauteur)) * Math.PI) / 360);
    const a = (azimut * Math.PI) / 180;
    return [C + r * Math.sin(a), C - r * Math.cos(a)];
  };
  const s = resultat.silhouette;
  const masque = contourMasques(s, xy);
  // Couleurs déjà en usage dans la Planche (aucune couleur nouvelle) : juin, mars, décembre ; journée choisie en bleu
  // pointillé (F17, lot 2).
  const p = resultat.point;
  const ngf = versNGF(p.z, reference);
  return (
    <div className="planche-course-solaire" role="dialog" aria-label={t("planche.l5.course.titre")} data-planche-course-solaire onKeyDown={arreter}>
      <div className="planche-course-solaire-tete">
        <b>{t("planche.l5.course.titre")}</b>
        <button type="button" onClick={onFermer} aria-label={t("planche.l5.course.fermer")} data-planche-course-fermer>×</button>
      </div>
      <p className="inspecteur-aide" data-planche-course-point>
        {t("planche.l5.course.point", { x: p.x.toFixed(2).replace(".", separateur()), y: p.y.toFixed(2).replace(".", separateur()), z: signe(p.z), ngf: ngf === null ? t("planche.l5.ngf-non-evaluee") : texteAltitudeAbsolue(ngf, systemeVertical, separateur()) })}
      </p>
      <svg viewBox="0 0 340 340" width="340" height="340" role="img" aria-label={t("planche.l5.course.titre")}>
        {[90, 60, 30].map((h) => (
          <circle key={h} cx={C} cy={C} r={R * Math.tan(((90 - (90 - h)) * Math.PI) / 360) || R} fill="none" stroke="currentColor" strokeOpacity={0.2} />
        ))}
        <circle cx={C} cy={C} r={R} fill="none" stroke="currentColor" strokeOpacity={0.35} />
        <text x={C - 4} y={C - R - 6}>N</text>
        <text x={C + R + 6} y={C + 4}>E</text>
        <text x={C - 4} y={C + R + 16}>S</text>
        <text x={C - R - 18} y={C + 4}>O</text>
        {masque && <path d={masque} fill="currentColor" fillOpacity={0.25} stroke="none" data-planche-course-masque />}
        {resultat.courses.map((c) => (
          <polyline key={`${c.mois}-${c.jour}`} points={c.points.map((q) => xy(q.azimut, q.hauteur).map((v) => v.toFixed(1)).join(",")).join(" ")} fill="none" stroke={couleurCourse(c)} strokeWidth={2.4} {...(c.choisie ? { strokeDasharray: "6 4" } : {})} data-planche-course-jour={`${c.mois}-${c.jour}`} />
        ))}
      </svg>
      <ul className="planche-course-solaire-liste">
        {resultat.courses.map((c) => (
          <li key={`${c.mois}-${c.jour}`} data-planche-course-masquees={c.masquees.length}>
            <span style={{ color: couleurCourse(c) }}>{c.choisie ? t("planche.f17.diagramme.choisie", { date: nomDateF17(c.mois, c.jour) }) : t(`planche.l5.course.date-${c.mois}` as "planche.l5.course.date-6")}</span>
            {" : "}
            {c.points.length === 0 ? t("planche.l5.course.nuit") : c.masquees.length === 0 ? t("planche.l5.course.aucun-masque") : c.masquees.map((m) => t("planche.l5.course.masque", { de: texteHeure(m.de), a: texteHeure(m.a) })).join(" ; ")}
          </li>
        ))}
      </ul>
      <p className="inspecteur-aide">{t(resultat.legale ? "planche.l5.course.heure-legale" : "planche.l5.course.heure-solaire")}</p>
      <p className="inspecteur-aide">{t("planche.l5.course.limites")}</p>
      <p className="inspecteur-aide" data-planche-course-exactitude>{t("planche.l5.course.exactitude")}</p>
    </div>
  );
}

/** Altitude du point visé (n° 18), relative au ±0,00 et absolue, au pied de la vue pendant le dessin. */
export function EtiquetteVise({ z, reference, systemeVertical }: { z: number; reference: number | null; systemeVertical?: string }) {
  const ngf = versNGF(z, reference);
  return (
    <p className="planche-vise" aria-live="off" data-planche-vise={z} data-planche-vise-ngf={ngf ?? "non-evaluee"}>
      {t("planche.l5.vise", { z: signe(z), ngf: ngf === null ? t("planche.l5.ngf-non-evaluee") : texteAltitudeAbsolue(ngf, systemeVertical, separateur()) })}
    </p>
  );
}
