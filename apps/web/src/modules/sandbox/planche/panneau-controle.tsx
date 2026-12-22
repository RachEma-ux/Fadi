/**
 * Panneau « Contrôle et nettoyage » (extension, 25 novembre 2026) : le relevé de la Planche — objets vides, matières et
 * balises inutilisées, arêtes isolées, solides ouverts — et le nettoyage de ce qui est coché. Le relevé ne modifie
 * rien ; le nettoyage est une seule opération (un seul Annuler). Barre du panneau : Nettoyer.
 *
 * Cas 2 du catalogue, lot 3 (maquettes lot3-1 à lot3-4 validées le 27 novembre 2026) : relevé des défauts de dessin avec
 * leurs tolérances, parcours un à un et correction en un geste ; vues « Préparer un fond DAO » (et faces intérieures) et
 * « Pièces du permis » (fichier de règles sourcé, site avant émission). Rien n'est corrigé sans clic.
 */
import { useState } from "react";
import {
  type PointBatiment,
  type RubriqueBatiment,
  RUBRIQUES_BATIMENT,
  graviteBatiment,
  type BilanFondDao,
  type BilanPiece,
  type Defaut,
  type EtatCritere,
  type LigneSite,
  type OptionsFondDao,
  type PointFondDao,
  TOLERANCE_FOND_DAO,
  type ReglagesControle,
  type ReglesPieces,
  type RubriqueControle,
  POINTS_NETTOYAGE,
  RUBRIQUES_CONTROLE,
  type ChoixNettoyage,
  type ClassementLourds,
  type DiagnosticSolide,
  type OrdreLourds,
  type MotifReparation,
  type RapportControle,
  rienANettoyer,
  type EcartExigence,
  type EnsembleExigences,
  type RubriqueExigence,
  RUBRIQUES_EXIGENCES,
  type VerificationExigences,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_CONTROLE, COMMANDES_REDUCTION_MAILLAGE, type Disponibilite, type IdCommandeControle } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { lireNombre } from "./panneau-accrochage";
import { VueImpression, type PropsImpression } from "./vue-impression-3d";
import { motifResteSolide } from "./motif-solide";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
export type VueControle = "impression" | "releve" | "fond-dao" | "pieces" | "solide";

/** Tolérance de chaque rubrique : clé des réglages, unité d'affichage et facteur vers l'unité stockée. */
const SEUILS: Partial<Record<RubriqueControle, { cle: keyof ReglagesControle; unite: "mm" | "°" | "m"; facteur: number }>> = {
  superposition: { cle: "superposition", unite: "mm", facteur: 0.001 },
  confondus: { cle: "confondus", unite: "mm", facteur: 0.001 },
  angleDroit: { cle: "angleDroit", unite: "°", facteur: 1 },
  planeite: { cle: "planeite", unite: "°", facteur: 1 },
  eloignee: { cle: "eloignement", unite: "m", facteur: 1 },
};
const nombre = (v: number, sep: "." | ",") => String(Number(v.toFixed(6))).replace(".", sep);

function Bouton({ c, d, executer, principal, court }: { c: (typeof COMMANDES_CONTROLE)[number]; d: Disponibilite; executer: (id: IdCommandeControle) => void; principal?: boolean; court?: string }) {
  return (
    <button type="button" className={principal ? "planche-controle-principal" : undefined} disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(c.id)} data-planche-commande={c.id}>
      <Pictogramme picto={c.picto} /> {court ?? t(c.court)}
    </button>
  );
}
const commande = (id: IdCommandeControle) => COMMANDES_CONTROLE.find((c) => c.id === id)!;

/** Champ de tolérance : saisi dans l'unité affichée, validé à la sortie ou par Entrée. */
function ChampSeuil({ rubrique, reglages, sep, lecture, onReglages }: { rubrique: RubriqueControle; reglages: ReglagesControle; sep: "." | ","; lecture: boolean; onReglages: (r: Partial<ReglagesControle>) => void }) {
  const s = SEUILS[rubrique];
  const [brouillon, setBrouillon] = useState<string | null>(null);
  if (!s) return null;
  const valeur = nombre(reglages[s.cle] / s.facteur, sep);
  const valider = () => {
    if (brouillon === null) return;
    const n = lireNombre(brouillon);
    setBrouillon(null);
    if (n !== null && n > 0) onReglages({ [s.cle]: n * s.facteur });
  };
  return (
    <span className="planche-controle-seuil">
      <input
        value={brouillon ?? valeur}
        disabled={lecture}
        inputMode="decimal"
        aria-label={t(`planche.controle.seuil.${rubrique}` as "planche.controle.seuil.superposition")}
        onKeyDown={(e) => {
          arreter(e);
          if (e.key === "Enter") valider();
        }}
        onChange={(e) => setBrouillon(e.target.value)}
        onBlur={valider}
        data-planche-controle-seuil={rubrique}
      />
      {s.unite}
    </span>
  );
}

type LignesSite = readonly { readonly ligne: LigneSite; readonly etat: EtatCritere }[];
/** Ce qui manque à un site rattaché, dit sur sa propre ligne : « oui » seul le ferait croire complet. */
function manqueDuSite(l: LignesSite[number], lignes: LignesSite): "nord-altitude" | "nord" | "altitude" | null {
  const manque = (x: LigneSite) => lignes.some((y) => y.ligne === x && y.etat === "absent");
  if (l.ligne !== "rattache" || l.etat !== "present") return null;
  return manque("nord") ? (manque("altitude") ? "nord-altitude" : "nord") : manque("altitude") ? "altitude" : null;
}
const classeEtat = (e: EtatCritere) => (e === "present" ? "planche-accrochage-actif" : e === "absent" ? "planche-info-cote-alerte" : "planche-controle-lim");

export interface ProprietesPanneauControle {
  rapport: RapportControle;
  choix: ChoixNettoyage;
  onChoix: (c: ChoixNettoyage) => void;
  executer: (id: IdCommandeControle) => void;
  disponibilite: (id: IdCommandeControle) => Disponibilite;
  /** Sélectionne les objets de la racine qui ne sont pas des solides fermés ; absent hors de la racine. */
  onSelectionnerOuverts: (() => void) | null;
  lecture: boolean;
  note: string | null;
  // Cas 2, lot 3
  vue?: VueControle;
  impression?: PropsImpression | null;
  separateur?: "." | ",";
  defauts?: readonly Defaut[];
  compte?: Readonly<Record<RubriqueControle, number>>;
  reglages?: ReglagesControle;
  onReglages?: (r: Partial<ReglagesControle>) => void;
  indice?: number;
  /** Libellé de l'objet qui porte un défaut (nom ou « Groupe »). */
  nomObjet?: (id: string) => string;
  onIgnorer?: () => void;
  onSelectionnerDefaut?: () => void;
  optionsFondDao?: OptionsFondDao;
  onOptionsFondDao?: (o: OptionsFondDao) => void;
  apercuFondDao?: BilanFondDao | null;
  /** (F06, lot 1) Arêtes de l'import : choisies (0 = tout l'import) et total ; absent hors d'un import. */
  aretesFondDao?: { readonly choisies: number; readonly total: number } | null;
  /** (F06, lot 2) Ce qui empêche une face dans l'import préparé, et le point parcouru (-1 : aucun). */
  pointsFondDao?: readonly PointFondDao[];
  indiceFondDao?: number;
  volumes?: { readonly selectionnes: number; readonly interieures: number; readonly cloisons: number } | null;
  regles?: ReglesPieces | null;
  pieces?: readonly BilanPiece[] | null;
  site?: readonly { readonly ligne: LigneSite; readonly etat: EtatCritere }[];
  onChargerRegles?: (f: File) => void;
  onRetirerRegles?: () => void;
  onOuvrirEmplacement?: () => void;
  onLocaliserManque?: () => void;
  /** (F06, lot 3) Réparer un solide ouvert : objet visé, diagnostic, cases et résultat annoncé (null : solide fermé). */
  solide?: ProprietesSolide | null;
  /** (F06, lot 4) Objets les plus lourds, classés sans seuil ; absent : section masquée. */
  lourds?: ProprietesLourds | null;
  // Cas 4, suite C1, point 1 (D4-F5-039) : maquette bâtiment ; absente = section masquée.
  batiment?: ProprietesBatiment | null;
  /** (F16, lot 5, point 87) Exigences BIM : ensemble copié dans la Planche, écarts, parcours ; absent : section masquée. */
  exigences?: ProprietesExigences | null;
}

export interface ProprietesExigences {
  readonly verification: VerificationExigences;
  /** Ensembles rangés en base : `undefined` pendant la lecture, `null` si elle a échoué. */
  readonly disponibles: readonly EnsembleExigences[] | null | undefined;
  readonly onChoisir: (e: EnsembleExigences | null) => void;
  /** Écart courant du parcours (−1 : aucun). */
  readonly indice: number;
  readonly onParcourir: (i: number) => void;
  readonly onSelectionnerRubrique: (r: RubriqueExigence) => void;
  readonly onSelectionnerPoint: () => void;
  readonly decrire: (e: EcartExigence) => string;
}

export interface ProprietesSolide {
  /** Libellé de l'objet visé ; absent : aucun groupe ou composant seul sélectionné à la racine. */
  readonly objet?: string;
  readonly diagnostic?: DiagnosticSolide;
  readonly motifs: ReadonlySet<MotifReparation>;
  readonly onMotifs: (m: ReadonlySet<MotifReparation>) => void;
  /** Diagnostic après réparation : `null` si l'objet devient un solide fermé. */
  readonly reste?: DiagnosticSolide | null;
  readonly tolerance: number;
  readonly surligner: boolean;
  readonly onSurligner: (v: boolean) => void;
}

export interface ProprietesLourds {
  readonly classement: ClassementLourds;
  readonly ordre: OrdreLourds;
  readonly onOrdre: (o: OrdreLourds) => void;
  /** Définition choisie (ligne surlignée), ou null. */
  readonly choisi: string | null;
  readonly onChoisir: (definition: string) => void;
  /** Ouvre « Réduire le maillage » (cas 4) sur la ligne choisie ; null : aucune ligne réductible choisie. */
  readonly onReduire: (() => void) | null;
}

export interface ProprietesBatiment {
  readonly points: readonly PointBatiment[];
  readonly compte: Readonly<Record<RubriqueBatiment, number>>;
  /** Point courant du parcours (−1 : aucun). */
  readonly indice: number;
  readonly onParcourir: (i: number) => void;
  readonly onSelectionnerRubrique: (r: RubriqueBatiment) => void;
  readonly onSelectionnerPoint: () => void;
  /** Description du point (motif traduit, objet). */
  readonly decrire: (p: PointBatiment) => string;
}

export function PanneauControle(p: ProprietesPanneauControle) {
  const { rapport, choix, onChoix, executer, disponibilite, onSelectionnerOuverts, lecture, note } = p;
  const vue = p.vue ?? "releve";
  const sep = p.separateur ?? ",";
  if (vue === "impression" && p.impression) return <VueImpression {...p.impression} sep={sep} />;
  if (vue === "fond-dao") return <VueFondDao {...p} sep={sep} />;
  if (vue === "pieces") return <VuePieces {...p} />;
  if (vue === "solide" && p.solide) return <VueSolide {...p} s={p.solide} sep={sep} />;
  const propre = rienANettoyer(rapport, { objetsVides: true, materiauxInutilises: true, balisesInutilisees: true, aretesIsolees: true });
  const defauts = p.defauts ?? [];
  const indice = p.indice ?? -1;
  const courant = indice >= 0 ? defauts[indice] : undefined;
  const inutilises = rapport.objetsVides + rapport.materiauxInutilises + rapport.balisesInutilisees;
  return (
    <div className="planche-controle" data-planche-controle>
      {p.batiment && p.reglages && p.onReglages && <SectionBatiment b={p.batiment} reglages={p.reglages} onReglages={p.onReglages} sep={sep} lecture={lecture} executer={executer} />}
      {p.exigences && <SectionExigences x={p.exigences} lecture={lecture} />}
      {p.compte && p.reglages && p.onReglages && (
        <>
          <h4>{t("planche.controle.releve")}</h4>
          <dl className="planche-controle-releve">
            {RUBRIQUES_CONTROLE.map((r) => (
              <div key={r} className="planche-accrochage-ligne" data-planche-controle-rubrique={r}>
                <dt>
                  {t(`planche.controle.rubrique.${r}` as "planche.controle.rubrique.superposition")}{" "}
                  <ChampSeuil rubrique={r} reglages={p.reglages!} sep={sep} lecture={lecture} onReglages={p.onReglages!} />
                </dt>
                <dd className={p.compte![r] === 0 ? "planche-accrochage-actif" : r === "superposition" || r === "confondus" ? "planche-info-cote-alerte" : "planche-controle-lim"} data-planche-controle-compte={r}>
                  {p.compte![r]}
                </dd>
              </div>
            ))}
            <div className="planche-accrochage-ligne">
              <dt>{t("planche.controle.rubrique.inutilises")}</dt>
              <dd className={inutilises === 0 ? "planche-accrochage-actif" : "planche-controle-lim"} data-planche-controle-compte="inutilises">{inutilises}</dd>
            </div>
          </dl>
          <p className="inspecteur-aide">{t("planche.controle.seuils.aide")}</p>
          <h4>{t("planche.controle.parcourir")}</h4>
          <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.controle.parcourir")}>
            <Bouton c={commande("defaut-precedent")} d={disponibilite("defaut-precedent")} executer={executer} />
            <span className="planche-controle-position" data-planche-controle-position>
              {defauts.length === 0 ? t("planche.controle.aucun-defaut") : t("planche.controle.position", { n: String(indice + 1), total: String(defauts.length) })}
            </span>
            <Bouton c={commande("defaut-suivant")} d={disponibilite("defaut-suivant")} executer={executer} />
          </div>
          {courant && (
            <>
              <dl>
                <div className="planche-accrochage-ligne">
                  <dt>{t("planche.controle.defaut", { n: String(indice + 1) })}</dt>
                  <dd data-planche-controle-defaut={courant.genre}>
                    {t(`planche.controle.genre.${courant.genre}` as "planche.controle.genre.confondus", { valeur: valeurDefaut(courant, sep) })}
                    {courant.objet !== undefined && p.nomObjet ? ` · ${p.nomObjet(courant.objet)}` : ""}
                  </dd>
                </div>
              </dl>
              <div className="planche-debit-barre">
                <Bouton c={commande("corriger-defaut")} d={disponibilite("corriger-defaut")} executer={executer} principal />
                {p.onSelectionnerDefaut && (
                  <button type="button" onClick={p.onSelectionnerDefaut} data-planche-controle-selectionner-defaut>
                    {t("planche.controle.selectionner")}
                  </button>
                )}
                {p.onIgnorer && (
                  <button type="button" onClick={p.onIgnorer} data-planche-controle-ignorer>
                    {t("planche.controle.ignorer")}
                  </button>
                )}
              </div>
              <p className="inspecteur-aide">{t("planche.controle.correction.aide")}</p>
            </>
          )}
        </>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.controle.barre")}>
        {COMMANDES_CONTROLE.filter((c) => c.id === "nettoyer" || c.id === "preparer-fond-dao" || c.id === "fusionner-volumes" || c.id === "pieces-permis" || c.id === "controle-impression-3d").map((c) => (
          <Bouton key={c.id} c={c} d={disponibilite(c.id)} executer={executer} />
        ))}
      </div>
      <p className="inspecteur-aide">{t("planche.controle.aide")}</p>
      <h4>{t("planche.controle.a-nettoyer")}</h4>
      <ul className="planche-controle-points">
        {POINTS_NETTOYAGE.map((pt) => (
          <li key={pt} className="planche-controle-point" data-planche-controle-point={pt}>
            <label>
              <input type="checkbox" checked={choix[pt]} disabled={lecture} onKeyDown={arreter} onChange={(e) => onChoix({ ...choix, [pt]: e.target.checked })} data-planche-controle-choix={pt} />
              <span>{t(`planche.controle.point.${pt}`)}</span>
              <span className="planche-controle-nombre" data-zero={rapport[pt] === 0} data-planche-controle-nombre={pt}>{rapport[pt]}</span>
            </label>
            {pt === "aretesIsolees" && <small>{t("planche.controle.point.aretesIsolees.aide")}</small>}
          </li>
        ))}
      </ul>
      {propre && <p className="inspecteur-aide" data-planche-controle-propre>{t("planche.controle.propre")}</p>}
      <h4>{t("planche.controle.solides")}</h4>
      <p className="inspecteur-aide" data-planche-controle-solides={rapport.objetsNonSolides}>
        {rapport.objets === 0
          ? t("planche.controle.solides.aucun")
          : rapport.objetsNonSolides === 0
            ? t("planche.controle.solides.tous", { objets: String(rapport.objets) })
            : t("planche.controle.solides.ouverts", { ouverts: String(rapport.objetsNonSolides), objets: String(rapport.objets) })}
      </p>
      {rapport.objetsNonSolides > 0 && onSelectionnerOuverts && (
        <div className="planche-debit-barre">
          <button type="button" onClick={onSelectionnerOuverts} data-planche-controle-selectionner>{t("planche.controle.solides.selectionner")}</button>
          <Bouton c={commande("reparer-solide")} d={disponibilite("reparer-solide")} executer={executer} court={t("planche.controle.solides.reparer")} />
        </div>
      )}
      {p.lourds && <SectionLourds l={p.lourds} />}
      {note && <p className="inspecteur-aide" role="status" data-planche-controle-note>{note}</p>}
    </div>
  );
}

const nombreFr = (n: number) => n.toLocaleString("fr-CH").replace(/[\u2019']/g, "\u202f");

/** (F06, lot 4, point 68) Section « Objets les plus lourds » : classement par faces, sans seuil ; un toucher choisit. */
function SectionLourds({ l }: { l: ProprietesLourds }) {
  const c = commande("objets-lourds");
  const reduire = COMMANDES_REDUCTION_MAILLAGE[0]!;
  const { objets, nombre, facesDessin } = l.classement;
  return (
    <section className="planche-controle-lourds" data-planche-lourds={objets.length}>
      <h4>{t("planche.lourds.titre")}</h4>
      <div className="planche-accrochage-ligne">
        <span>{t("planche.lourds.classer")}</span>
        <span className="planche-controle-bascule" role="group" aria-label={t("planche.lourds.classer")}>
          {(["total", "definition"] as const).map((o) => (
            <button key={o} type="button" aria-pressed={l.ordre === o} onClick={() => l.onOrdre(o)} data-planche-lourds-ordre={o}>
              {t(`planche.lourds.${o}`)}
            </button>
          ))}
        </span>
      </div>
      {objets.length === 0 ? (
        <p className="inspecteur-aide">{t("planche.lourds.aucun")}</p>
      ) : (
        <>
          <table className="planche-controle-lourds-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t("planche.lourds.col.objet")}</th>
                <th className="n">{t("planche.lourds.col.faces")}</th>
                <th className="n">{t("planche.lourds.col.total")}</th>
              </tr>
            </thead>
            <tbody>
              {objets.map((o, i) => (
                <tr key={o.definition} className={o.definition === l.choisi ? "choisi" : undefined} onClick={() => l.onChoisir(o.definition)} data-planche-lourds-ligne={o.definition} aria-selected={o.definition === l.choisi}>
                  <td>{i + 1}</td>
                  <td>
                    <button type="button" className="planche-controle-lourds-nom" onClick={(e) => { e.stopPropagation(); l.onChoisir(o.definition); }}>
                      <span translate="no">{o.nom}</span> <span>({t(`planche.lourds.genre.${o.genre}`)})</span>
                    </button>
                  </td>
                  <td className="n">{nombreFr(o.faces)} × {o.occurrences}</td>
                  <td className="n" data-planche-lourds-total>{nombreFr(o.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="inspecteur-aide" data-planche-lourds-resume>{t("planche.lourds.resume", { n: String(objets.length), nombre: String(nombre), faces: nombreFr(facesDessin) })}</p>
          <div className="planche-debit-barre">
            <button type="button" disabled={!l.onReduire} title={`${t(reduire.libelle)} (${afficherRaccourci(reduire.raccourci)})${l.onReduire ? "" : ` — ${t("planche.lourds.reduire.motif")}`}`} onClick={() => l.onReduire?.()} data-planche-lourds-reduire data-planche-commande={reduire.id}>
              <Pictogramme picto={reduire.picto} /> {t(reduire.libelle)}
            </button>
          </div>
        </>
      )}
      <p className="inspecteur-aide">{t("planche.lourds.aide", { raccourci: afficherRaccourci(c.raccourci) })}</p>
    </section>
  );
}

/** (F06, lot 3, point 67) Vue « Réparer le solide » : diagnostic par motif, une case par réparation, résultat annoncé. */
function VueSolide(p: ProprietesPanneauControle & { s: ProprietesSolide; sep: "." | "," }) {
  const { s, rapport, executer, disponibilite, lecture, note, onSelectionnerOuverts } = p;
  const d = s.diagnostic;
  const c = commande("reparer-solide");
  const tol = `${String(Number((s.tolerance * 1000).toFixed(3))).replace(".", p.sep)} mm`;
  const cocher = (m: MotifReparation, v: boolean) => {
    const n = new Set(s.motifs);
    if (v) n.add(m);
    else n.delete(m);
    s.onMotifs(n);
  };
  const ligne = (cle: string, libelle: string, valeur: string | number, motif: MotifReparation, caseLibelle: string) => (
    <div className="planche-controle-solide-motif" data-planche-solide-motif={cle}>
      <div className="planche-accrochage-ligne">
        <dt>{libelle}</dt>
        <dd className={valeur === 0 ? "planche-accrochage-actif" : undefined} data-planche-solide-compte={cle}>{valeur}</dd>
      </div>
      <label className="planche-controle-solide-case">
        <input type="checkbox" checked={s.motifs.has(motif)} disabled={lecture} onKeyDown={arreter} onChange={(e) => cocher(motif, e.target.checked)} data-planche-solide-case={motif} />
        <span>{caseLibelle}</span>
      </label>
    </div>
  );
  const trousAretes = d ? d.trous.reduce((a, x) => a + x.aretes.length, 0) : 0;
  const refus = s.reste !== null && s.reste !== undefined;
  const dispo = disponibilite("reparer-solide");
  return (
    <div className="planche-controle" data-planche-controle data-planche-solide>
      <h4>{t("planche.solide.titre")}</h4>
      <dl>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.solide.objet")}</dt>
          <dd data-planche-solide-objet>{s.objet ?? t("planche.solide.aucun")}</dd>
        </div>
      </dl>
      {d && (
        <section className="planche-controle-solide" data-planche-solide-diagnostic={d.solide ? "solide" : "ouvert"}>
          <h4>{t("planche.solide.pourquoi")}</h4>
          <dl>
            {ligne("trous", t("planche.solide.trous"), d.trous.length ? t("planche.solide.trous.valeur", { trous: String(d.trous.length), aretes: String(trousAretes) }) : 0, "trous", t("planche.solide.case.trous", { plans: String(d.trous.filter((x) => x.plan).length), total: String(d.trous.length) }))}
            {ligne("souder", t("planche.solide.souder", { tol }), d.bordsProches.length ? t("planche.solide.paires", { n: String(d.bordsProches.length) }) : 0, "souder", t("planche.solide.case.souder"))}
            {ligne("multiples", t("planche.solide.multiples"), d.multiples.length, "interieures", t("planche.solide.case.interieures", { n: String(d.interieures.length) }))}
            {ligne("isolees", t("planche.solide.isolees"), d.isolees.length, "isolees", t("planche.solide.case.isolees"))}
            {ligne("retournees", t("planche.solide.retournees"), d.retournees.length, "orienter", t("planche.solide.case.orienter"))}
            <div className="planche-accrochage-ligne">
              <dt>{t("planche.solide.apres")}</dt>
              <dd className={refus ? "planche-info-cote-alerte" : "planche-accrochage-actif"} data-planche-solide-apres={refus ? "ouvert" : "ferme"}>
                {refus ? t("planche.solide.reste", { motif: motifResteSolide(s.reste!) }) : t("planche.solide.ferme")}
              </dd>
            </div>
          </dl>
        </section>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.controle.barre")}>
        <button type="button" aria-pressed={s.surligner} onClick={() => s.onSurligner(!s.surligner)} data-planche-solide-apercu>
          {t("planche.solide.apercu")}
        </button>
        <Bouton c={c} d={refus && dispo.disponible ? { disponible: false, motif: "planche.solide.motif.refus" } : dispo} executer={executer} principal court={t("planche.solide.reparer")} />
      </div>
      <p className="inspecteur-aide" data-planche-solide-aide>
        {refus ? `${t("planche.solide.refus", { motif: motifResteSolide(s.reste!) })}${s.reste!.trous.some((x) => !x.plan) ? ` ${t("planche.solide.aide.refus")}` : ""}` : `${afficherRaccourci(c.raccourci)}. ${t("planche.solide.aide")}`}
      </p>
      <h4>{t("planche.controle.releve")}</h4>
      <dl>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.solide.non-solides")}</dt>
          <dd data-planche-controle-solides={rapport.objetsNonSolides}>{rapport.objetsNonSolides}</dd>
        </div>
      </dl>
      {rapport.objetsNonSolides > 0 && onSelectionnerOuverts && (
        <div className="planche-debit-barre">
          <button type="button" onClick={onSelectionnerOuverts} data-planche-controle-selectionner>{t("planche.controle.solides.selectionner")}</button>
          <Bouton c={c} d={dispo} executer={executer} court={t("planche.controle.solides.reparer")} />
        </div>
      )}
      {note && <p className="inspecteur-aide" role="status" data-planche-controle-note>{note}</p>}
    </div>
  );
}

/** Tolérance d'une rubrique du bâtiment, en mètres, saisie dans le texte de la rubrique. */
function ChampTolerance({ cle, reglages, sep, lecture, onReglages }: { cle: "raccord" | "escalier"; reglages: ReglagesControle; sep: "." | ","; lecture: boolean; onReglages: (r: Partial<ReglagesControle>) => void }) {
  const [brouillon, setBrouillon] = useState<string | null>(null);
  const valeur = reglages[cle].toFixed(2).replace(".", sep);
  const valider = () => {
    if (brouillon === null) return;
    const n = lireNombre(brouillon);
    setBrouillon(null);
    if (n !== null && n > 0) onReglages({ [cle]: n });
  };
  return (
    <span className="planche-controle-seuil">
      <input
        value={brouillon ?? valeur}
        disabled={lecture}
        inputMode="decimal"
        aria-label={t(`planche.controle.batiment.seuil.${cle}`)}
        onKeyDown={(e) => {
          arreter(e);
          if (e.key === "Enter") valider();
        }}
        onChange={(e) => setBrouillon(e.target.value)}
        onBlur={valider}
        data-planche-controle-batiment-seuil={cle}
      />
    </span>
  );
}

/** (D4-F5-039) Section « Maquette bâtiment » : cinq rubriques comptées, sélection par rubrique, parcours un à un. */
function SectionBatiment({ b, reglages, onReglages, sep, lecture, executer }: { b: ProprietesBatiment; reglages: ReglagesControle; onReglages: (r: Partial<ReglagesControle>) => void; sep: "." | ","; lecture: boolean; executer: (id: IdCommandeControle) => void }) {
  const total = b.points.length;
  const courant = b.indice >= 0 ? b.points[b.indice] : undefined;
  const precedent = commande("defaut-precedent");
  const suivant = commande("defaut-suivant");
  const aller = (sens: 1 | -1) => b.onParcourir(total === 0 ? -1 : b.indice < 0 ? (sens === 1 ? 0 : total - 1) : (b.indice + sens + total) % total);
  const aide = (r: RubriqueBatiment) => {
    if (r === "mursNonRaccordes" || r === "escaliersHorsNiveau") {
      const cle = r === "mursNonRaccordes" ? "raccord" : "escalier";
      return (
        <>
          {t(`planche.controle.batiment.aide.${r}.avant`)} <ChampTolerance cle={cle} reglages={reglages} sep={sep} lecture={lecture} onReglages={onReglages} /> {t(`planche.controle.batiment.aide.${r}.apres`)}
        </>
      );
    }
    return t(`planche.controle.batiment.aide.${r}`);
  };
  return (
    <section className="planche-controle-batiment" data-planche-controle-batiment={total}>
      <h4>{t("planche.controle.batiment")}</h4>
      <ul className="planche-controle-batiment-rubriques">
        {RUBRIQUES_BATIMENT.map((r) => (
          <li key={r} data-planche-controle-batiment-rubrique={r}>
            <span>
              {t(`planche.controle.batiment.rubrique.${r}`)}
              <small>{aide(r)}</small>
            </span>
            <span className={b.compte[r] === 0 ? "planche-accrochage-actif" : graviteBatiment(r) === "maquette" ? "planche-info-cote-alerte" : "planche-controle-lim"} data-planche-controle-batiment-compte={r}>
              {b.compte[r]}
            </span>
            <button type="button" disabled={b.compte[r] === 0} onClick={() => b.onSelectionnerRubrique(r)} data-planche-controle-batiment-selectionner={r}>
              {t("planche.controle.batiment.selectionner")}
            </button>
          </li>
        ))}
      </ul>
      {courant ? (
        <div className="planche-controle-batiment-point" data-planche-controle-batiment-point={courant.rubrique} data-motif={courant.motif}>
          <p>
            <b data-planche-controle-batiment-position>{t("planche.controle.batiment.position", { n: String(b.indice + 1), total: String(total), rubrique: t(`planche.controle.batiment.point.${courant.rubrique}`) })}</b>
            <br />
            {b.decrire(courant)}
          </p>
          <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.controle.batiment.parcourir")}>
            <button type="button" onClick={() => aller(-1)} data-planche-controle-batiment-precedent>
              <Pictogramme picto={precedent.picto} /> {t("planche.controle.batiment.precedent")}
            </button>
            <button type="button" onClick={() => aller(1)} data-planche-controle-batiment-suivant>
              {t("planche.controle.batiment.suivant")} <Pictogramme picto={suivant.picto} />
            </button>
            <button type="button" onClick={b.onSelectionnerPoint} data-planche-controle-batiment-selectionner-point>
              {t("planche.controle.batiment.selectionner")}
            </button>
            <Bouton c={commande("corriger-defaut")} d={{ disponible: false, motif: "planche.controle.batiment.corriger.motif" }} executer={executer} />
          </div>
          <p className="inspecteur-aide">{t("planche.controle.batiment.corriger.aide")}</p>
        </div>
      ) : (
        <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.controle.batiment.parcourir")}>
          <span className="planche-controle-position" data-planche-controle-batiment-position>
            {total === 0 ? t("planche.controle.batiment.aucun") : t("planche.controle.batiment.points", { n: String(total) })}
          </span>
          <button type="button" disabled={total === 0} onClick={() => aller(-1)} data-planche-controle-batiment-precedent>
            <Pictogramme picto={precedent.picto} /> {t("planche.controle.batiment.precedent")}
          </button>
          <button type="button" disabled={total === 0} onClick={() => aller(1)} data-planche-controle-batiment-suivant>
            {t("planche.controle.batiment.suivant")} <Pictogramme picto={suivant.picto} />
          </button>
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.controle.batiment.note")}</p>
    </section>
  );
}

const cleEnsemble = (e: { readonly nom: string; readonly edition: string }) => `${e.nom}\u0000${e.edition}`;

/**
 * (F16, lot 5, point 87) Section « Exigences BIM » : l'ensemble choisi est copié dans la Planche ; quatre rubriques
 * comptées avec Sélectionner, parcours Précédent / Suivant comme le contrôle bâtiment. Rien n'est corrigé.
 */
function SectionExigences({ x, lecture }: { x: ProprietesExigences; lecture: boolean }) {
  const c = commande("verifier-exigences-bim");
  const v = x.verification;
  const total = v.ecarts.length;
  const courant = x.indice >= 0 ? v.ecarts[x.indice] : undefined;
  const precedent = commande("defaut-precedent");
  const suivant = commande("defaut-suivant");
  const aller = (sens: 1 | -1) => x.onParcourir(total === 0 ? -1 : x.indice < 0 ? (sens === 1 ? 0 : total - 1) : (x.indice + sens + total) % total);
  // L'ensemble copié reste proposé même s'il n'est plus (ou pas encore) lu dans la base.
  const options = [...(v.ensemble ? [v.ensemble] : []), ...(x.disponibles ?? []).filter((e) => !v.ensemble || cleEnsemble(e) !== cleEnsemble(v.ensemble))];
  const choisir = (cle: string) => x.onChoisir(options.find((e) => cleEnsemble(e) === cle) ?? null);
  return (
    <section className="planche-controle-batiment planche-controle-exigences" data-planche-exigences={total}>
      <h4>
        <Pictogramme picto={c.picto} /> {t("planche.exigences.titre")} <kbd>{afficherRaccourci(c.raccourci)}</kbd>
      </h4>
      <label className="planche-controle-exigences-ensemble">
        <span>{t("planche.exigences.ensemble")}</span>
        <select value={v.ensemble ? cleEnsemble(v.ensemble) : ""} disabled={lecture} onChange={(e) => choisir(e.target.value)} data-planche-exigences-ensemble>
          <option value="">{t("planche.exigences.aucune")}</option>
          {options.map((e) => (
            <option key={cleEnsemble(e)} value={cleEnsemble(e)}>
              {t("planche.exigences.option", { nom: e.nom, edition: e.edition, n: String(e.exigences.length) })}
            </option>
          ))}
        </select>
      </label>
      {x.disponibles === undefined && <p className="inspecteur-aide">{t("planche.exigences.chargement")}</p>}
      {x.disponibles === null && <p className="inspecteur-aide" role="status" data-planche-exigences-erreur>{t("planche.exigences.erreur")}</p>}
      <div className="planche-controle-exigences-entete" aria-hidden="true">
        <span>{t("planche.exigences.col.rubrique")}</span>
        <span>{t("planche.exigences.col.objets")}</span>
        <span className="reserve">{t("planche.exigences.selectionner")}</span>
      </div>
      <ul className="planche-controle-batiment-rubriques">
        {RUBRIQUES_EXIGENCES.map((r) => (
          <li key={r} data-planche-exigences-rubrique={r}>
            <span>{t(`planche.exigences.rubrique.${r}`)}</span>
            <span className={v.compte[r] === 0 ? "planche-accrochage-actif" : "planche-info-cote-alerte"} data-planche-exigences-compte={r}>
              {v.compte[r]}
            </span>
            <button type="button" disabled={v.compte[r] === 0} onClick={() => x.onSelectionnerRubrique(r)} data-planche-exigences-selectionner={r}>
              {t("planche.exigences.selectionner")}
            </button>
          </li>
        ))}
      </ul>
      {courant ? (
        <div className="planche-controle-batiment-point" data-planche-exigences-point={courant.rubrique}>
          <p>
            <b data-planche-exigences-position>{t("planche.exigences.position", { n: String(x.indice + 1), total: String(total) })}</b> · {x.decrire(courant)}
          </p>
          <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.exigences.parcourir")}>
            <button type="button" onClick={() => aller(-1)} data-planche-exigences-precedent>
              <Pictogramme picto={precedent.picto} /> {t("planche.exigences.precedent")}
            </button>
            <button type="button" onClick={() => aller(1)} data-planche-exigences-suivant>
              {t("planche.exigences.suivant")} <Pictogramme picto={suivant.picto} />
            </button>
            <button type="button" onClick={x.onSelectionnerPoint} data-planche-exigences-selectionner-point>
              {t("planche.exigences.selectionner")}
            </button>
          </div>
        </div>
      ) : (
        <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.exigences.parcourir")}>
          <span className="planche-controle-position" data-planche-exigences-position>
            {total === 0 ? t("planche.exigences.aucun-ecart") : t("planche.exigences.ecarts", { n: String(total), objets: String(v.objets) })}
          </span>
          <button type="button" disabled={total === 0} onClick={() => aller(-1)} data-planche-exigences-precedent>
            <Pictogramme picto={precedent.picto} /> {t("planche.exigences.precedent")}
          </button>
          <button type="button" disabled={total === 0} onClick={() => aller(1)} data-planche-exigences-suivant>
            {t("planche.exigences.suivant")} <Pictogramme picto={suivant.picto} />
          </button>
        </div>
      )}
      <p className="inspecteur-aide">{t("planche.exigences.note")}</p>
    </section>
  );
}

/** Mesure d'un défaut, dans l'unité de son genre. */
export function valeurDefaut(d: Defaut, sep: "." | ","): string {
  if (d.genre === "confondus" || d.genre === "face-double" || d.genre === "objet-double") return `${nombre(Math.round(d.valeur * 10000) / 10, sep)} mm`;
  if (d.genre === "angle-droit" || d.genre === "presque-horizontale" || d.genre === "presque-verticale") return `${nombre(Math.round(d.valeur * 100) / 100, sep)}°`;
  if (d.genre === "eloignee") return `${nombre(Math.round(d.valeur), sep)} m`;
  return String(d.valeur);
}

/** Longueur courte affichée en mm (moins de 5 cm), cm (moins de 1 m) ou m. */
const longueur = (v: number, sep: "." | ",") => (v < 0.05 ? `${nombre(Math.round(v * 1e4) / 10, sep)} mm` : v < 1 ? `${nombre(Math.round(v * 1e3) / 10, sep)} cm` : `${nombre(Math.round(v * 1e3) / 1e3, sep)} m`);

/** Texte d'un point du fond DAO (F06, lot 2) : « Écart 2 / 13 · 12 mm entre deux extrémités » ou « Bout ouvert 1 / 13 ». */
export function decrirePointFondDao(q: PointFondDao, i: number, total: number, sep: "." | ","): string {
  return q.genre === "ecart" ? t("planche.fond-dao.point.ecart", { n: String(i + 1), total: String(total), valeur: longueur(q.valeur, sep) }) : t("planche.fond-dao.point.bout-ouvert", { n: String(i + 1), total: String(total) });
}

/** F06, lot 2 (point 65) : bouts ouverts et écarts de l'import préparé, parcourus avec les commandes de défaut existantes. */
function ObstaclesFondDao(p: ProprietesPanneauControle & { sep: "." | ","; points: readonly PointFondDao[] }) {
  const o = p.optionsFondDao ?? { aplatir: true, souder: TOLERANCE_FOND_DAO, faces: true };
  const total = p.points.length;
  const i = p.indiceFondDao ?? -1;
  const courant = i >= 0 ? p.points[i] : undefined;
  const bouts = p.points.filter((q) => q.genre === "bout-ouvert").length;
  const min = o.souder ?? 0;
  const max = 10 * (o.souder ?? TOLERANCE_FOND_DAO);
  return (
    <div data-planche-fond-dao-obstacles>
      <h4>{t("planche.fond-dao.obstacles")}</h4>
      <dl>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.fond-dao.bouts")}</dt>
          <dd data-planche-fond-dao-bouts>{bouts}</dd>
        </div>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.fond-dao.ecarts", { min: longueur(min, p.sep), max: longueur(max, p.sep) })}</dt>
          <dd data-planche-fond-dao-ecarts>{total - bouts}</dd>
        </div>
      </dl>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.fond-dao.obstacles")}>
        <Bouton c={commande("defaut-precedent")} d={p.disponibilite("defaut-precedent")} executer={p.executer} />
        <span className="planche-controle-position" data-planche-fond-dao-position>
          {total === 0 ? t("planche.fond-dao.aucun-point") : courant ? decrirePointFondDao(courant, i, total, p.sep) : t("planche.fond-dao.parcourir", { n: String(total) })}
        </span>
        <Bouton c={commande("defaut-suivant")} d={p.disponibilite("defaut-suivant")} executer={p.executer} />
      </div>
      {courant?.genre === "ecart" && (
        <div className="planche-debit-barre">
          <Bouton c={commande("corriger-defaut")} d={p.disponibilite("corriger-defaut")} executer={p.executer} court={t("planche.fond-dao.souder-ecart")} />
        </div>
      )}
      <p className="inspecteur-aide" data-planche-fond-dao-aide-obstacles>
        {t("planche.fond-dao.aide.obstacles")}
      </p>
    </div>
  );
}

function VueFondDao(p: ProprietesPanneauControle & { sep: "." | "," }) {
  const o = p.optionsFondDao ?? { aplatir: true, souder: 0.005, faces: true };
  const [tolerance, setTolerance] = useState<string | null>(null);
  const [cote, setCote] = useState<string | null>(null);
  const choisies = p.aretesFondDao?.choisies ?? 0;
  const changer = (x: Partial<OptionsFondDao>) => p.onOptionsFondDao?.({ ...o, ...x });
  const a = p.apercuFondDao;
  const v = p.volumes;
  const ligne = (cle: string, valeur: string | number, attr: string) => (
    <div className="planche-accrochage-ligne">
      <dt>{t(cle as "planche.fond-dao.aplatir.nombre")}</dt>
      <dd {...{ [attr]: "" }}>{valeur}</dd>
    </div>
  );
  return (
    <div className="planche-controle" data-planche-controle-vue="fond-dao">
      <h4>{t("planche.fond-dao.titre")}</h4>
      {p.aretesFondDao && (
        <dl>
          {ligne(
            "planche.fond-dao.agit",
            choisies > 0 ? t("planche.fond-dao.agit.choisies", { n: String(choisies), total: String(p.aretesFondDao.total) }) : t("planche.fond-dao.agit.tout", { total: String(p.aretesFondDao.total) }),
            "data-planche-fond-dao-agit",
          )}
        </dl>
      )}
      {a ? (
        <dl>
          {ligne("planche.fond-dao.aplatir.nombre", a.aplatis, "data-planche-fond-dao-aplatis")}
          {ligne("planche.fond-dao.souder.nombre", t("planche.fond-dao.paires", { n: String(a.soudures) }), "data-planche-fond-dao-soudures")}
        </dl>
      ) : (
        <p className="inspecteur-aide" data-planche-fond-dao-sans-import>{t("planche.controle.motif.import")}</p>
      )}
      <label className="planche-controle-champ">
        {t("planche.fond-dao.cote")}
        <input
          value={cote ?? `${nombre(o.cote ?? 0, p.sep)} m`}
          disabled={p.lecture}
          onKeyDown={arreter}
          onChange={(e) => setCote(e.target.value)}
          onBlur={() => {
            if (cote === null) return;
            const n = lireNombre(cote.replace(/\s*m$/, ""));
            setCote(null);
            if (n !== null) changer({ cote: n });
          }}
          data-planche-fond-dao-cote
        />
      </label>
      <div className="planche-debit-barre">
        <Bouton c={commande("designer-cote-fond-dao")} d={p.disponibilite("designer-cote-fond-dao")} executer={p.executer} />
      </div>
      <label className="planche-controle-champ">
        {t("planche.fond-dao.tolerance")}
        <input
          value={tolerance ?? (o.souder === null ? "" : `${nombre(o.souder * 1000, p.sep)} mm`)}
          disabled={p.lecture}
          onKeyDown={arreter}
          onChange={(e) => setTolerance(e.target.value)}
          onBlur={() => {
            if (tolerance === null) return;
            const n = lireNombre(tolerance.replace(/\s*mm$/, ""));
            setTolerance(null);
            if (n !== null && n > 0) changer({ souder: n / 1000 });
          }}
          data-planche-fond-dao-tolerance
        />
      </label>
      {a && <dl>{ligne("planche.fond-dao.faces.nombre", a.faces, "data-planche-fond-dao-faces")}</dl>}
      {a && p.pointsFondDao && <ObstaclesFondDao {...p} points={p.pointsFondDao} />}
      <div className="planche-debit-barre">
        {(["aplatir", "souder", "faces"] as const).map((k) => (
          <label key={k} className="planche-controle-case">
            <input
              type="checkbox"
              checked={k === "souder" ? o.souder !== null : o[k]}
              disabled={p.lecture}
              onKeyDown={arreter}
              onChange={(e) => changer(k === "souder" ? { souder: e.target.checked ? 0.005 : null } : { [k]: e.target.checked })}
              data-planche-fond-dao-option={k}
            />
            {t(`planche.fond-dao.option.${k}`)}
          </label>
        ))}
      </div>
      <div className="planche-debit-barre">
        <Bouton c={commande("preparer-fond-dao")} d={p.disponibilite("preparer-fond-dao")} executer={p.executer} principal />
      </div>
      <p className="inspecteur-aide" data-planche-fond-dao-aide>
        {t(choisies > 0 ? "planche.fond-dao.aide.choisies" : "planche.fond-dao.aide.cote")} {t("planche.fond-dao.aide")}
      </p>
      <h4>{t("planche.volumes.titre")}</h4>
      <dl>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.volumes.selectionnes")}</dt>
          <dd data-planche-volumes-selectionnes>{v?.selectionnes ?? 0}</dd>
        </div>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.volumes.interieures")}</dt>
          <dd data-planche-volumes-interieures>{v ? v.interieures : "—"}</dd>
        </div>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.volumes.cloisons")}</dt>
          <dd>{v ? v.cloisons : "—"}</dd>
        </div>
      </dl>
      <div className="planche-debit-barre">
        <Bouton c={commande("fusionner-volumes")} d={p.disponibilite("fusionner-volumes")} executer={p.executer} principal />
      </div>
      <p className="inspecteur-aide">{t("planche.volumes.aide")}</p>
      {p.note && <p className="inspecteur-aide" role="status" data-planche-controle-note>{p.note}</p>}
    </div>
  );
}

function VuePieces(p: ProprietesPanneauControle) {
  const [fichier, setFichier] = useState(0);
  return (
    <div className="planche-controle" data-planche-controle-vue="pieces">
      <h4>{t("planche.pieces.fichier")}</h4>
      <dl>
        <div className="planche-accrochage-ligne">
          <dt>{t("planche.pieces.source")}</dt>
          <dd className={p.regles ? "planche-accrochage-actif" : "planche-controle-lim"} data-planche-pieces-source>{p.regles ? p.regles.source : t("planche.pieces.aucun")}</dd>
        </div>
        {p.regles && (
          <div className="planche-accrochage-ligne">
            <dt>{t("planche.pieces.base")}</dt>
            <dd className={p.regles.archive ? "planche-accrochage-actif" : "planche-controle-lim"} data-planche-pieces-archive={p.regles.archive ? "oui" : "non"}>
              {p.regles.archive ? t("planche.pieces.base.archive", { empreinte: p.regles.archive.empreinte.slice(0, 12) }) : t("planche.pieces.base.refus", { motif: t(`planche.pieces.motif.${p.regles.refusArchive ?? "impossible"}` as "planche.pieces.motif.impossible") })}
            </dd>
          </div>
        )}
      </dl>
      <div className="planche-debit-barre">
        <label className="planche-controle-fichier">
          {t("planche.pieces.charger")}
          <input
            key={fichier}
            type="file"
            accept=".json,application/json"
            disabled={p.lecture}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) p.onChargerRegles?.(f);
              setFichier((n) => n + 1);
            }}
            data-planche-pieces-charger
          />
        </label>
        {p.regles && p.onRetirerRegles && (
          <button type="button" disabled={p.lecture} onClick={p.onRetirerRegles} data-planche-pieces-retirer>
            {t("planche.pieces.retirer")}
          </button>
        )}
      </div>
      <p className="inspecteur-aide">{t("planche.pieces.aide")}</p>
      {p.pieces ? (
        <dl data-planche-pieces>
          {p.pieces.map((x) => (
            <div key={x.code} className="planche-accrochage-ligne" title={x.attendus.map((a) => `${a.libelle} : ${t(`planche.pieces.etat.${a.etat}`)}`).join("\n")}>
              <dt>{`${x.code} · ${x.libelle}`}</dt>
              <dd className={x.presents === x.evaluables ? "planche-accrochage-actif" : "planche-info-cote-alerte"} data-planche-piece={x.code}>
                {x.evaluables === 0 ? t("planche.pieces.etat.non-evaluable") : `${x.presents} / ${x.evaluables}`}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="inspecteur-aide" data-planche-pieces-non-evaluee>{t("planche.pieces.non-evaluee")}</p>
      )}
      <h4>{t("planche.pieces.site")}</h4>
      <dl>
        {(p.site ?? []).map((l, _i, lignes) => {
          const manque = manqueDuSite(l, lignes);
          return (
            <div key={l.ligne} className="planche-accrochage-ligne">
              <dt>{t(`planche.pieces.site.${l.ligne}`)}</dt>
              <dd className={manque ? "planche-info-cote-alerte" : classeEtat(l.etat)} data-planche-site={l.ligne}>
                {manque ? t(`planche.pieces.site-etat.rattache.sans-${manque}`) : t(`planche.pieces.site-etat.${l.ligne}.${l.etat}` as "planche.pieces.site-etat.nord.present")}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="planche-debit-barre">
        {p.onLocaliserManque && (
          <button type="button" className="planche-controle-principal" onClick={p.onLocaliserManque} data-planche-pieces-localiser>
            {t("planche.pieces.localiser")}
          </button>
        )}
        {p.onOuvrirEmplacement && (
          <button type="button" onClick={p.onOuvrirEmplacement} data-planche-pieces-emplacement>
            {t("planche.pieces.emplacement")}
          </button>
        )}
      </div>
      {p.note && <p className="inspecteur-aide" role="status" data-planche-controle-note>{p.note}</p>}
    </div>
  );
}
