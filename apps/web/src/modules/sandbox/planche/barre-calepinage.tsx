/**
 * Barre « Calepiner » (famille F12, lot 4, validation 100 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot4a-apercu.png` à `f12-lot4e-telephone.png`) : motif, élément
 * longueur × largeur (côté pour l'hexagone), joint, décalage ou angle du motif, angle, départ, épaisseur facultative,
 * matières et leur répartition (une seule, alternance, hasard reproductible à graine affichée), décompte en direct,
 * Calepiner et Annuler. Longueurs en millimètres, angles en degrés.
 *
 * Aucune dimension n'est proposée : tant que l'élément n'est pas saisi, rien n'est calculé (« Interface ≠ base de
 * données »). La conversion saisie → réglages est pure (`lireSaisieCalepinage`) et testée.
 */
import { TeteOptions } from "./tete-options";
import { ChampNombre } from "./champ-nombre";
import { entreeCommande, lireNombreSaisi, MOTIFS_CALEPINAGE, REPARTITIONS_CALEPINAGE, type MetadonneesCalepinage, type MotifCalepinage, type ReglagesCalepinage, type RepartitionCalepinage, type Vec3 } from "@parcours/sandbox-planche-model";
import { t, tn } from "../messages";
import { PliableInfo } from "./section-info";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./barre-calepinage.css";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

/** Ce que l'utilisateur a tapé (textes), tel que la barre le montre. */
export interface SaisieCalepinage {
  readonly motif: MotifCalepinage;
  /** mm */
  readonly longueur: string;
  /** mm */
  readonly largeur: string;
  /** mm */
  readonly joint: string;
  /** Fraction « 1/2 » ou décimale « 0,5 » (décalé). */
  readonly decalage: string;
  /** Degrés (point de Hongrie). */
  readonly angleMotif: string;
  /** Degrés. */
  readonly angle: string;
  /** mm, vide = éléments plats. */
  readonly epaisseur: string;
  readonly matieres: readonly string[];
  readonly repartition: RepartitionCalepinage;
  readonly graine: number;
  /** « 50/30/20 », vide = parts égales (hasard). */
  readonly proportions: string;
  /** Point de départ choisi d'un clic (repère du contexte) ; absent = premier coin de la face. */
  readonly depart?: Vec3;
}

/** Barre ouverte sur une face : rien n'est saisi, l'angle part de la première arête. */
export const saisieCalepinageVide = (graine: number): SaisieCalepinage => ({
  motif: "droit",
  longueur: "",
  largeur: "",
  joint: "",
  decalage: "",
  angleMotif: "",
  angle: "0",
  epaisseur: "",
  matieres: [],
  repartition: "une",
  graine,
  proportions: "",
});

const mm = (x: number) => String(Math.round(x * 1e4) / 10).replace(".", ",");
const nombre = (x: number) => String(Math.round(x * 1e4) / 1e4).replace(".", ",");

/** Saisie relue depuis les réglages gardés sur un groupe (« Modifier le calepinage »). */
export function saisieDeReglages(r: ReglagesCalepinage): SaisieCalepinage {
  return {
    motif: r.motif,
    longueur: mm(r.longueur),
    largeur: r.motif === "hexagone" ? "" : mm(r.largeur),
    joint: mm(r.joint),
    decalage: r.decalage !== undefined ? nombre(r.decalage) : "",
    angleMotif: r.angleMotif !== undefined ? nombre(r.angleMotif) : "",
    angle: nombre(r.angle),
    epaisseur: r.epaisseur !== undefined ? mm(r.epaisseur) : "",
    matieres: r.matieres,
    repartition: r.repartition,
    graine: r.graine,
    proportions: r.proportions ? r.proportions.map(nombre).join("/") : "",
    ...(r.depart ? { depart: r.depart } : {}),
  };
}

export type ChampCalepinage = "longueur" | "largeur" | "joint" | "decalage" | "angleMotif" | "angle" | "epaisseur" | "proportions";

/**
 * Réglages lus dans la saisie, ou ce qui manque : `vide` tant que l'élément (longueur, largeur, joint) n'est pas saisi,
 * sinon le premier champ illisible. Les valeurs hors domaine sont jugées par le modèle (`controlerReglages`).
 */
export function lireSaisieCalepinage(s: SaisieCalepinage): { readonly ok: true; readonly reglages: ReglagesCalepinage } | { readonly ok: false; readonly manque: "vide" | ChampCalepinage } {
  const hexa = s.motif === "hexagone";
  if (!s.longueur.trim() || (!hexa && !s.largeur.trim()) || !s.joint.trim()) return { ok: false, manque: "vide" };
  const L = lireNombreSaisi(s.longueur);
  if (L === null) return { ok: false, manque: "longueur" };
  const l = hexa ? L : lireNombreSaisi(s.largeur);
  if (l === null) return { ok: false, manque: "largeur" };
  const j = lireNombreSaisi(s.joint);
  if (j === null) return { ok: false, manque: "joint" };
  const a = lireNombreSaisi(s.angle || "0");
  if (a === null) return { ok: false, manque: "angle" };
  let decalage: number | undefined;
  if (s.motif === "decale") {
    const f = s.decalage.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
    decalage = f ? Number(f[1]) / Number(f[2]) : (lireNombreSaisi(s.decalage) ?? undefined);
    if (decalage === undefined || !Number.isFinite(decalage)) return { ok: false, manque: "decalage" };
  }
  let angleMotif: number | undefined;
  if (s.motif === "hongrie") {
    angleMotif = lireNombreSaisi(s.angleMotif) ?? undefined;
    if (angleMotif === undefined) return { ok: false, manque: "angleMotif" };
  }
  let epaisseur: number | undefined;
  if (s.epaisseur.trim()) {
    const e = lireNombreSaisi(s.epaisseur);
    if (e === null) return { ok: false, manque: "epaisseur" };
    epaisseur = e / 1000;
  }
  let proportions: number[] | undefined;
  if (s.repartition === "hasard" && s.proportions.trim()) {
    const p = s.proportions.split(/[/;]/).map((x) => lireNombreSaisi(x.replace("%", "")));
    if (p.some((x) => x === null)) return { ok: false, manque: "proportions" };
    proportions = p as number[];
  }
  return {
    ok: true,
    reglages: {
      motif: s.motif,
      longueur: L / 1000,
      largeur: l / 1000,
      joint: j / 1000,
      angle: a,
      matieres: s.matieres,
      repartition: s.repartition,
      graine: s.graine,
      ...(decalage !== undefined ? { decalage } : {}),
      ...(angleMotif !== undefined ? { angleMotif } : {}),
      ...(epaisseur !== undefined ? { epaisseur } : {}),
      ...(proportions ? { proportions } : {}),
      ...(s.depart ? { depart: s.depart } : {}),
    },
  };
}

/** Mesures : « longueur;largeur;joint » (mm) ; pour l'hexagone « côté;joint ». `null` si illisible. */
export function lireMesuresCalepinage(s: SaisieCalepinage, texte: string): SaisieCalepinage | null {
  const p = texte.split(";").map((x) => x.trim());
  const hexa = s.motif === "hexagone";
  if (p.length !== (hexa ? 2 : 3) || p.some((x) => lireNombreSaisi(x) === null)) return null;
  return hexa ? { ...s, longueur: p[0]!, joint: p[1]! } : { ...s, longueur: p[0]!, largeur: p[1]!, joint: p[2]! };
}

export interface MatiereBarre {
  readonly id: string;
  readonly nom: string;
  readonly couleur: string;
}

/** État de la ligne du bas : invitation, refus motivé, ou décompte en direct. */
export type EtatBarreCalepinage =
  | { readonly genre: "invite"; readonly texte: string }
  | { readonly genre: "refus"; readonly texte: string }
  | { readonly genre: "decompte"; readonly entiers: number; readonly coupes: number };

export function BarreCalepinage({
  saisie,
  onSaisie,
  nomFace,
  matieres,
  etat,
  possible,
  onCalepiner,
  onAnnuler,
  lecture,
}: {
  saisie: SaisieCalepinage;
  onSaisie: (s: SaisieCalepinage) => void;
  nomFace: string;
  matieres: readonly MatiereBarre[];
  etat: EtatBarreCalepinage;
  possible: boolean;
  onCalepiner: () => void;
  onAnnuler: () => void;
  lecture: boolean;
}) {
  const commande = entreeCommande("calepiner");
  const hexa = saisie.motif === "hexagone";
  const lu = lireSaisieCalepinage(saisie);
  const invalide = (c: ChampCalepinage) => !lu.ok && lu.manque === c;
  const champ = (c: ChampCalepinage, unite: string | null, attributs: { readonly libelle?: string; readonly mode?: "decimal" | "text" } = {}) => (
    <label className="planche-mur-champ">
      {attributs.libelle !== undefined && <span>{attributs.libelle}</span>}
      <ChampNombre
        value={saisie[c]}
        inputMode={attributs.mode ?? "decimal"}
        disabled={lecture}
        aria-invalid={invalide(c)}
        aria-label={t(`planche.calepinage.champ.${c}`)}
        onKeyDown={arreter}
        onChange={(e) => onSaisie({ ...saisie, [c]: e.target.value })}
        data-planche-calepinage-champ={c}
      />
      {unite && <span aria-hidden="true">{unite}</span>}
    </label>
  );
  const nomMatiere = (id: string) => matieres.find((m) => m.id === id);
  const restantes = matieres.filter((m) => !saisie.matieres.includes(m.id));
  return (
    <div className="planche-options-outil planche-mur-barre planche-calepinage-barre" role="toolbar" aria-label={t("planche.calepinage.barre")} data-planche-options data-planche-calepinage-barre>
      <div className="planche-calepinage-ligne">
        <TeteOptions outil="calepinage" nom={t("planche.calepinage.titre")} picto={commande.pictogramme} raccourci={commande.raccourci ?? ""} />
        <span data-planche-calepinage-face>{t("planche.calepinage.face", { nom: nomFace })}</span>
        <span className="planche-option planche-calepinage-motifs" role="group" aria-label={t("planche.calepinage.motif")}>
          {MOTIFS_CALEPINAGE.map((m) => (
            <button key={m} type="button" aria-pressed={saisie.motif === m} disabled={lecture} onClick={() => onSaisie({ ...saisie, motif: m })} data-planche-calepinage-motif={m}>
              {t(`planche.calepinage.motif.${m}`)}
            </button>
          ))}
        </span>
        <label className="planche-mur-champ planche-calepinage-motif-liste">
          <span>{t("planche.calepinage.motif")}</span>
          <select value={saisie.motif} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, motif: e.target.value as MotifCalepinage })} data-planche-calepinage-motif-liste>
            {MOTIFS_CALEPINAGE.map((m) => (
              <option key={m} value={m}>{t(`planche.calepinage.motif.${m}`)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="planche-calepinage-ligne">
        {hexa ? champ("longueur", "mm", { libelle: t("planche.calepinage.cote") }) : (
          <>
            {champ("longueur", null, { libelle: t("planche.calepinage.element") })}
            <span aria-hidden="true">×</span>
            {champ("largeur", "mm")}
          </>
        )}
        {champ("joint", "mm", { libelle: t("planche.calepinage.joint") })}
        {saisie.motif === "decale" && champ("decalage", null, { libelle: t("planche.calepinage.decalage"), mode: "text" })}
        {saisie.motif === "hongrie" && champ("angleMotif", "°", { libelle: t("planche.calepinage.angle-motif") })}
        {champ("angle", "°", { libelle: t("planche.calepinage.angle") })}
        <span className="planche-mur-champ">
          <span>{t("planche.calepinage.depart")}</span>
          <button type="button" className="planche-mur-commande" disabled={lecture || !saisie.depart} title={t("planche.calepinage.depart.aide")} onClick={() => { const { depart: _, ...reste } = saisie; onSaisie(reste); }} data-planche-calepinage-depart={saisie.depart ? "point" : "coin"}>
            {t(saisie.depart ? "planche.calepinage.depart.point" : "planche.calepinage.depart.coin")}
          </button>
        </span>
        {champ("epaisseur", "mm", { libelle: t("planche.calepinage.epaisseur") })}
      </div>
      <div className="planche-calepinage-ligne">
        <span className="planche-calepinage-nom-ligne">{t("planche.calepinage.matieres")}</span>
        {saisie.matieres.map((id) => {
          const m = nomMatiere(id);
          return (
            <span key={id} className="planche-calepinage-matiere" data-planche-calepinage-matiere={id}>
              <span className="planche-calepinage-pastille" style={{ background: m?.couleur }} aria-hidden="true" />
              <span>{m?.nom ?? id}</span>
              <button type="button" className="planche-calepinage-retirer" disabled={lecture} aria-label={t("planche.calepinage.matiere.retirer", { nom: m?.nom ?? id })} onClick={() => onSaisie({ ...saisie, matieres: saisie.matieres.filter((x) => x !== id) })} data-planche-calepinage-retirer={id}>
                <IconeSandbox nom="fermer" />
              </button>
            </span>
          );
        })}
        <label className="planche-calepinage-ajouter">
          <span className="sr-only">{t("planche.calepinage.matiere.ajouter")}</span>
          <select value="" disabled={lecture || !restantes.length} onKeyDown={arreter} onChange={(e) => e.target.value && onSaisie({ ...saisie, matieres: [...saisie.matieres, e.target.value] })} data-planche-calepinage-ajouter>
            <option value="">{t("planche.calepinage.matiere.ajouter")}</option>
            {restantes.map((m) => (
              <option key={m.id} value={m.id} translate="no">{m.nom}</option>
            ))}
          </select>
        </label>
        <label className="planche-mur-champ">
          <span>{t("planche.calepinage.repartition")}</span>
          <select value={saisie.repartition} disabled={lecture} onKeyDown={arreter} onChange={(e) => onSaisie({ ...saisie, repartition: e.target.value as RepartitionCalepinage })} data-planche-calepinage-repartition>
            {REPARTITIONS_CALEPINAGE.map((r) => (
              <option key={r} value={r}>{t(`planche.calepinage.repartition.${r}`)}</option>
            ))}
          </select>
        </label>
        {saisie.repartition === "hasard" && (
          <>
            <span className="planche-mur-champ">
              <span>{t("planche.calepinage.graine")}</span>
              <b data-planche-calepinage-graine>{saisie.graine}</b>
            </span>
            <button type="button" className="planche-mur-commande" disabled={lecture} onClick={() => onSaisie({ ...saisie, graine: 1 + ((saisie.graine * 48271 + 12345) % 9999) })} data-planche-calepinage-tirer>
              {t("planche.calepinage.tirer")}
            </button>
            {champ("proportions", "%", { libelle: t("planche.calepinage.proportions"), mode: "text" })}
          </>
        )}
      </div>
      <div className="planche-calepinage-ligne">
        {etat.genre === "decompte" ? (
          <span className="planche-calepinage-decompte" data-planche-calepinage-decompte>
            {t("planche.calepinage.decompte", { entiers: String(etat.entiers), coupes: String(etat.coupes), total: String(etat.entiers + etat.coupes) })}
          </span>
        ) : (
          <span className={etat.genre === "refus" ? "planche-calepinage-refus" : "planche-calepinage-invite"} role={etat.genre === "refus" ? "alert" : undefined} data-options-refus={etat.genre === "refus" ? "" : undefined} data-planche-calepinage-etat={etat.genre}>
            {etat.texte}
          </span>
        )}
        <button type="button" className="planche-mur-commande est-principal" disabled={lecture || !possible} onClick={onCalepiner} data-options-action="oui" data-planche-calepinage-poser>
          {t("planche.calepinage.poser")}
        </button>
        <button type="button" className="planche-mur-commande" onClick={onAnnuler} data-options-action="annuler" data-planche-calepinage-annuler>
          {t("planche.calepinage.annuler")}
        </button>
      </div>
    </div>
  );
}

const fixe = (x: number, d: number, sep: string) => x.toFixed(d).replace(".", sep);

/** Texte du motif : « Décalé 1/2 · 600 × 300 mm · joint 3 mm · angle 0 ° » (longueurs en mm). */
export function texteMotifCalepinage(r: ReglagesCalepinage, sep: string): string {
  const n = (x: number) => String(Math.round(x * 1e4) / 10).replace(".", sep);
  const motif = t(`planche.calepinage.motif.${r.motif}`) + (r.motif === "decale" && r.decalage !== undefined ? ` ${fixe(r.decalage, 2, sep)}` : "") + (r.motif === "hongrie" && r.angleMotif !== undefined ? ` ${String(Math.round(r.angleMotif * 100) / 100).replace(".", sep)} °` : "");
  const element = r.motif === "hexagone" ? t("planche.calepinage.info.cote", { cote: n(r.longueur) }) : `${n(r.longueur)} × ${n(r.largeur)} mm`;
  const epaisseur = r.epaisseur !== undefined ? ` · ${t("planche.calepinage.info.epaisseur", { e: n(r.epaisseur) })}` : "";
  return `${motif} · ${element} · ${t("planche.calepinage.info.joint", { j: n(r.joint) })} · ${t("planche.calepinage.info.angle", { a: String(Math.round(r.angle * 100) / 100).replace(".", sep) })}${epaisseur}`;
}

/**
 * Section d'Info entité d'un groupe de calepinage (maquette `f12-lot4c-resultat-decompte.png`) : motif, matières,
 * décompte (entiers, coupés, par matière), surfaces ; « Modifier le calepinage », « Copier le décompte », « Exporter en CSV ».
 */
export function SectionCalepinage({
  meta,
  matieres,
  separateur,
  lecture,
  note,
  onModifier,
  onCopier,
  onExporter,
}: {
  meta: MetadonneesCalepinage;
  matieres: readonly MatiereBarre[];
  separateur: string;
  lecture: boolean;
  note: string | null;
  onModifier: () => void;
  onCopier: () => void;
  onExporter: () => void;
}) {
  const r = meta.reglages, d = meta.decompte;
  const mat = (id: string) => matieres.find((m) => m.id === id);
  const nom = (id: string) => (id ? (mat(id)?.nom ?? id) : t("planche.calepinage.info.sans-matiere"));
  const m2 = (x: number) => fixe(x, 2, separateur);
  return (
    <section className="planche-calepinage-info" aria-label={t("planche.calepinage.info.titre")} data-planche-calepinage-info>
      <PliableInfo nom="calepinage" titre={t("planche.calepinage.info.titre")} resume={<><span>{`${tn("planche.calepinage.info.resume", d.entiers + d.coupes)} · `}</span><span className="est-abregeable">{texteMotifCalepinage(r, separateur)}</span></>}>
      <dl>
        <dt>{t("planche.calepinage.info.motif")}</dt>
        <dd data-planche-calepinage-info-motif>{texteMotifCalepinage(r, separateur)}</dd>
        <dt>{t("planche.calepinage.matieres")}</dt>
        <dd>
          {r.matieres.length ? r.matieres.map((id, i) => (
            <span key={id} className="planche-calepinage-matiere">
              {i > 0 && " · "}
              <span className="planche-calepinage-pastille" style={{ background: mat(id)?.couleur }} aria-hidden="true" />
              {nom(id)}
            </span>
          )) : t("planche.calepinage.info.sans-matiere")}
          {r.matieres.length > 1 && ` (${t(`planche.calepinage.repartition.${r.repartition}`)}${r.repartition === "hasard" ? ` · ${t("planche.calepinage.graine")} ${r.graine}` : ""})`}
        </dd>
        <dt>{t("planche.calepinage.info.elements")}</dt>
        <dd data-planche-calepinage-info-elements>{t("planche.calepinage.info.compte", { entiers: String(d.entiers), coupes: String(d.coupes), total: String(d.entiers + d.coupes) })}</dd>
        <dt>{t("planche.calepinage.info.par-matiere")}</dt>
        <dd data-planche-calepinage-info-par-matiere>{Object.entries(d.parMatiere).map(([id, x]) => `${nom(id)} ${x.entiers + x.coupes}`).join(" · ")}</dd>
        <dt>{t("planche.calepinage.info.surfaces")}</dt>
        <dd data-planche-calepinage-info-surfaces>{t("planche.calepinage.info.surfaces.texte", { posee: m2(d.surfacePosee), joints: m2(d.surfaceJoints), face: m2(d.surfaceFace) })}</dd>
        <dt>{t("planche.calepinage.info.face")}</dt>
        <dd>{t("planche.calepinage.info.face.conservee")}</dd>
      </dl>
      <div className="planche-calepinage-ligne">
        <button type="button" className="planche-mur-commande est-principal" disabled={lecture} onClick={onModifier} data-options-action="oui" data-planche-calepinage-modifier>{t("planche.calepinage.modifier")}</button>
        <button type="button" className="planche-mur-commande" onClick={onCopier} data-options-action="oui" data-planche-calepinage-copier>{t("planche.calepinage.copier")}</button>
        <button type="button" className="planche-mur-commande" onClick={onExporter} data-options-action="oui" data-planche-calepinage-csv>{t("planche.calepinage.csv")}</button>
      </div>
      {note && <p role="status" data-options-refus="" data-planche-calepinage-note>{note}</p>}
      <p className="planche-calepinage-aide">{t("planche.calepinage.info.aide")}</p>
      </PliableInfo>
    </section>
  );
}
