/**
 * Panneaux de l'étape 6 du lot C4 (cas 4 du catalogue des extensions : D10-S-001, D10-F14-012, N-D10-1, D10-R-002,
 * D10-R-006, N-D10-2, D10-F14-124 ; maquette `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-6-ifc.png`) :
 * - « IFC structuré » : schéma, classes écrites, géoréférencement, .ifc ou .ifczip, contrôle avant émission, export relu ;
 * - « Import IFC structuré » : fichier lu, étages en niveaux, trame en repères, géoréférencement en point de base.
 */
import type { BilanLocauxIfc, BilanReprise, CouleursIfc, RepriseIfc, ConstatIfc, DecoupeNonFaiteIfc, EtageAmbiguIfc, EtageNonEvalueIfc, ObjetEcarteIfc, MotifGeorefNonEvalue, SchemaIfc, UniteNonLueIfc } from "@parcours/sandbox-planche-model";
import { MATIERES_IFC_MAX, SCHEMAS_IFC } from "@parcours/sandbox-planche-model";
import type { ReactNode } from "react";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { LANGUE_INTERFACE, t, type CleMessage } from "../messages";
import { UNITES_FABRICANT } from "./panneau-fabricant";
import { SectionPliable } from "./section-pliable";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_IFC, type Disponibilite, type IdCommandeIfc } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
export type FormatFichierIfc = "ifc" | "ifczip";

type Quoi<C> = C extends `planche.ifc.compte.${infer Q}.un` ? Q : never;
type Compte = Quoi<CleMessage>;
/** Nombre accordé avec son nom : en français zéro est au singulier, en anglais au pluriel. */
export function compteIfc(quoi: Compte, n: number, params: Record<string, string> = {}): string {
  const un = LANGUE_INTERFACE === "en" ? n === 1 : n < 2;
  return t(`planche.ifc.compte.${quoi}.${un ? "un" : "plusieurs"}`, { nombre: n.toLocaleString(NOMBRES), ...params });
}
const NOMMEES = "IfcWall IfcSlab IfcBeam IfcColumn IfcDoor IfcWindow IfcRoof IfcStair IfcStairFlight IfcRamp IfcRampFlight IfcRailing IfcCovering IfcCurtainWall IfcPlate IfcMember IfcFooting IfcPile IfcBuildingElementProxy IfcBuildingElementPart IfcFurnishingElement IfcFurniture IfcFlowTerminal IfcFlowSegment IfcFlowFitting IfcDistributionElement IfcChimney IfcShadingDevice IfcGeographicElement IfcCivilElement IfcElementAssembly IfcTransportElement IfcBuildingStorey IfcSpace IfcOpeningElement".split(" ");
/** Nom lisible d'une classe reçue ; une classe sans nom garde le sien. */
export const nomClasseIfc = (classe: string): string => (NOMMEES.includes(classe) ? t(`planche.ifc.nom.${classe}` as CleMessage) : classe);

/** `discret` : le raccourci n'est dit que dans l'infobulle. */
function Bouton({ id, executer, disponibilite, principal = false, discret = false }: { id: IdCommandeIfc; executer: (id: IdCommandeIfc) => void; disponibilite: (id: IdCommandeIfc) => Disponibilite; principal?: boolean; discret?: boolean }) {
  const c = COMMANDES_IFC.find((x) => x.id === id)!;
  const d = disponibilite(id);
  return (
    <button type="button" className={principal ? "est-principal" : undefined} disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(id)} data-planche-commande={id}>
      <Pictogramme picto={c.picto} /> {t(c.court)}{discret ? "" : ` (${afficherRaccourci(c.raccourci)})`}
    </button>
  );
}

export function PanneauIfcStructure({
  schema,
  onSchema,
  format,
  onFormat,
  georef,
  onGeoref,
  georefTexte,
  classes,
  constats,
  executer,
  disponibilite,
  erreur,
  note,
}: {
  schema: SchemaIfc;
  onSchema: (s: SchemaIfc) => void;
  format: FormatFichierIfc;
  onFormat: (f: FormatFichierIfc) => void;
  georef: boolean;
  onGeoref: (g: boolean) => void;
  /** Valeurs du géoréférencement, ou motif s'il est impossible. */
  georefTexte: { readonly possible: boolean; readonly texte: string };
  classes: { readonly classes: Readonly<Record<string, number>>; readonly importes: number; readonly etages: number; readonly locaux: number; readonly total: number; readonly generiques: number; readonly typesMurs: number; readonly choisies: Readonly<Record<string, number>>; readonly proprietes: { readonly jeux: number; readonly objets: number; readonly proprietes: number; readonly nonEvaluees: number }; readonly quantites: { readonly objets: number; readonly nonEvalues: number }; readonly electricite: { readonly appareils: number; readonly cables: number; readonly ecartes: number }; readonly classifications: { readonly tables: number; readonly objets: number }; readonly escaliersSansVolees?: number; readonly escaliersDecomposables?: number; readonly voleesDeclarees?: number; readonly escaliersDecomposes?: number; readonly voleesDecomposees?: number };
  constats: readonly ConstatIfc[] | null;
  executer: (id: IdCommandeIfc) => void;
  disponibilite: (id: IdCommandeIfc) => Disponibilite;
  erreur: string | null;
  note: string | null;
}) {
  const lignes: [string, string][] = [
    ["IfcBuildingStorey", t("planche.ifc.classe.etages", { nombre: String(classes.etages) })],
    // (F16, lot 0) Portes et portes-fenêtres nommées ; les génériques comptés sur le total écrit.
    // (F16, lot 1) Objets classés à la main et types de murs (IfcWallType), rangés avec les classes.
    ...[
      ...Object.entries(classes.classes).map(([c, n]) => [
        c,
        c === "IfcBuildingElementProxy"
          ? t("planche.ifc.classe.generiques", { nombre: String(n), total: String(classes.total), pourcent: String(Math.round((100 * n) / Math.max(1, classes.total))) })
          : c === "IfcDoor"
            ? t("planche.ifc.classe.portes", { nombre: String(n) })
            : classes.choisies[c] === n
              ? t("planche.ifc.classe.choisies", { nombre: String(n) })
              : t("planche.ifc.classe.objets", { nombre: String(n) }),
      ] as [string, string]),
      ...(classes.typesMurs > 0 ? [["IfcWallType", t("planche.ifc.classe.types", { nombre: String(classes.typesMurs) })] as [string, string]] : []),
      // (F16, lot 2) Jeux de propriétés écrits, données d'extension comprises.
      ...(classes.proprietes.jeux > 0
        ? [["IfcPropertySet", t(classes.proprietes.nonEvaluees > 0 ? "planche.ifc.classe.proprietes-non-evaluees" : "planche.ifc.classe.proprietes", { jeux: String(classes.proprietes.jeux), objets: String(classes.proprietes.objets), proprietes: String(classes.proprietes.proprietes), nonEvaluees: String(classes.proprietes.nonEvaluees) })] as [string, string]]
        : []),
      // (FAA-512) Quantités du métré écrites, et objets dont le volume n'est pas évalué (rien n'est écrit pour lui).
      ...(classes.quantites.objets + classes.quantites.nonEvalues > 0
        ? [["IfcElementQuantity", t("planche.ifc.classe.quantites", { objets: String(classes.quantites.objets), nonEvalues: String(classes.quantites.nonEvalues) })] as [string, string]]
        : []),
      // (FAB-466) Appareils et câbles électriques, écrits sans volume ; ceux dont la place est perdue ne le sont pas.
      ...(classes.electricite.appareils + classes.electricite.cables + classes.electricite.ecartes > 0
        ? [["IfcDistributionElement", t(classes.electricite.ecartes > 0 ? "planche.ifc.classe.electricite-ecartes" : "planche.ifc.classe.electricite", { appareils: String(classes.electricite.appareils), cables: String(classes.electricite.cables), ecartes: String(classes.electricite.ecartes) })] as [string, string]]
        : []),
      // (F16, lot 4) Tables de classification et objets codés.
      ...(classes.classifications.tables > 0 ? [["IfcClassification", t("planche.ifc.classe.classifications", { tables: String(classes.classifications.tables), objets: String(classes.classifications.objets) })] as [string, string]] : []),
    ].sort((a, b) => a[0].localeCompare(b[0])),
    ["IfcSpace", t("planche.ifc.classe.locaux", { nombre: String(classes.locaux) })],
    ...(classes.importes > 0 ? [[t("planche.ifc.classe.importes"), t("planche.ifc.classe.importes-valeur", { nombre: String(classes.importes) })] as [string, string]] : []),
  ];
  return (
    <div className="planche-controle planche-fonds planche-ifc" data-planche-ifc={schema}>
      <p className="inspecteur-aide">{t("planche.ifc.intro")}</p>
      <fieldset className="planche-dxf-contenu planche-ifc-choix">
        <legend>{t("planche.ifc.schema")}</legend>
        {SCHEMAS_IFC.map((s) => (
          <label key={s}>
            <input type="radio" name="planche-ifc-schema" checked={schema === s} onKeyDown={arreter} onChange={() => onSchema(s)} data-planche-ifc-schema={s} /> {s === "IFC4X3_ADD2" ? "IFC4X3 ADD2" : s}
          </label>
        ))}
      </fieldset>
      <dl className="planche-dxf-calques" data-planche-ifc-classes={lignes.length}>
        {lignes.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {classes.typesMurs > 0 && <p className="inspecteur-aide" data-planche-ifc-types-note="">{t("planche.ifc.types.note")}</p>}
      {/* Revue de A sur #890 : les escaliers à volées déclarées sont écrits avec leurs volées, comme l'export dédié. */}
      {(classes.escaliersDecomposes ?? 0) > 0 && <p className="inspecteur-aide" data-planche-ifc-escaliers-decomposes="">{t("planche.ifc.escaliers.decomposes", { escaliers: String(classes.escaliersDecomposes), nombre: String(classes.voleesDecomposees ?? 0) })}</p>}
      {(classes.escaliersSansVolees ?? 0) > 0 && <p className="inspecteur-aide" data-planche-ifc-escaliers-note="">{t("planche.ifc.escaliers.note", { nombre: String(classes.escaliersSansVolees) })}
        {/* Déclarés mais décomposition refusée : dits non vérifiés ; sans déclaration : non évalués. */}
        {(classes.escaliersDecomposables ?? 0) > 0 && <> {t("planche.ifc.escaliers.decomposables", { nombre: String(classes.voleesDeclarees ?? 0), escaliers: String(classes.escaliersDecomposables) })}</>}
        {(classes.escaliersSansVolees ?? 0) > (classes.escaliersDecomposables ?? 0) && <> {t("planche.ifc.escaliers.non-evalues", { nombre: String((classes.escaliersSansVolees ?? 0) - (classes.escaliersDecomposables ?? 0)) })}</>}</p>}
      <label className="planche-ifc-georef">
        <input type="checkbox" checked={georef && georefTexte.possible} disabled={!georefTexte.possible} onKeyDown={arreter} onChange={(e) => onGeoref(e.target.checked)} data-planche-ifc-georef /> {t("planche.ifc.georef")}
      </label>
      <p className="inspecteur-aide planche-ifc-retrait" data-planche-ifc-georef-texte>{georefTexte.texte}</p>
      <fieldset className="planche-dxf-contenu planche-ifc-choix">
        <legend>{t("planche.ifc.fichier")}</legend>
        {(["ifc", "ifczip"] as const).map((f) => (
          <label key={f}>
            <input type="radio" name="planche-ifc-format" checked={format === f} onKeyDown={arreter} onChange={() => onFormat(f)} data-planche-ifc-format={f} /> {t(`planche.ifc.fichier.${f}` as CleMessage)}
          </label>
        ))}
      </fieldset>
      <p className="planche-statut-titre"><b>{t("planche.ifc.controle")}</b></p>
      {constats === null ? (
        <p className="inspecteur-aide" data-planche-ifc-constats="">{t("planche.ifc.controle.attente")}</p>
      ) : (
        <ul className="planche-ifc-constats" data-planche-ifc-constats={constats.map((c) => c.cle).join(" ")}>
          {constats.map((c) => (
            <li key={c.cle} className={`est-${c.niveau}`} data-planche-ifc-constat={c.cle}>
              {c.motifs ? (
                <SectionPliable nom="baies-modifiees" titre={t("planche.ifc.controle.baies-modifiees")} resume={<span data-planche-ifc-baies-modifiees={c.nombre}>{c.nombre}</span>} alerte>
                  <p>{t("planche.ifc.controle.baies-modifiees.texte")}</p>
                  <ul>{c.motifs.map(({ motif, nombre }) => <li key={motif} data-planche-ifc-baie-motif={motif}>{t(`planche.ifc.baie-modifiee.${motif}`, { nombre: String(nombre) })}</li>)}</ul>
                </SectionPliable>
              ) : c.pieces ? (
                <SectionPliable nom="escaliers-modifies" titre={t("planche.ifc.controle.escaliers-modifies")} resume={<span data-planche-ifc-escaliers-modifies={c.nombre}>{[
                  ...(c.nombre ? [t(c.nombre === 1 ? "planche.ifc.controle.escaliers-modifies.un" : "planche.ifc.controle.escaliers-modifies.plusieurs", { nombre: String(c.nombre) })] : []),
                  ...(c.isolees ? [t(c.isolees === 1 ? "planche.ifc.controle.escaliers-modifies.piece" : "planche.ifc.controle.escaliers-modifies.pieces", { nombre: String(c.isolees) })] : []),
                ].join(", ")}</span>} alerte>
                  <p>{t("planche.ifc.controle.escaliers-modifies.texte")}</p>
                  <ul>{c.pieces.map(({ motif, nom }, i) => <li key={i} data-planche-ifc-escalier-motif={motif}>{t(`planche.ifc.escalier-modifie.${motif}`, { nom })}</li>)}</ul>
                </SectionPliable>
              ) : (<>
              <IconeSandbox nom={c.niveau === "ok" ? "constatOk" : "constatAttention"} /> {t(`planche.ifc.controle.${c.cle === "exigences" && c.niveau === "ok" ? "exigences-ok" : c.cle}` as CleMessage, { nombre: String(c.nombre ?? 0), noms: c.noms ?? c.champs?.map((x) => t(`planche.ifc.controle.champ.${x}`)).join(", ") ?? "", objets: String(c.objets ?? 0) })}
              </>)}
            </li>
          ))}
        </ul>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.ifc.barre")}>
        <Bouton id="controler-ifc" executer={executer} disponibilite={disponibilite} />
        <Bouton id="exporter-ifc" executer={executer} disponibilite={disponibilite} principal />
      </div>
      {erreur && <p className="planche-message" role="alert" data-planche-ifc-erreur>{erreur}</p>}
      {note && <p className="planche-ifc-relu" data-planche-ifc-note>{note}</p>}
    </div>
  );
}

export interface ChoixPanneauImportIfc {
  readonly niveaux: boolean;
  readonly trame: boolean;
  readonly couleurs: boolean;
  readonly georef: boolean;
}

export interface ResumeImportIfc {
  readonly nom: string;
  readonly schema: string;
  readonly objets: number;
  readonly etages: readonly { readonly nom: string; readonly altitude: string }[];
  /** Étages dont l'altitude ne se lit pas : leurs objets arrivent sans niveau. */
  readonly etagesNonEvalues: readonly EtageNonEvalueIfc[];
  /** Objets rattachés à plusieurs étages : importés sans étage. */
  readonly etagesAmbigus: readonly EtageAmbiguIfc[];
  readonly ecartes: readonly ObjetEcarteIfc[];
  readonly axes: readonly string[];
  /** Couleurs lues dans le fichier ; `null` = aucune. */
  readonly couleurs: CouleursIfc | null;
  /** Texte du géoréférencement lu ; `null` = absent. */
  readonly georef: string | null;
  readonly georefNonEvalue: MotifGeorefNonEvalue | null;
  readonly nonLus: Readonly<Record<string, number>>;
  /** Objets importés en partie (une partie de leur géométrie non lue). */
  readonly partiels: Readonly<Record<string, number>>;
  /** (LOD-V) Objets dont un vide déclaré n'a pas été percé, un par ligne. */
  readonly vides: readonly DecoupeNonFaiteIfc[];
  readonly classes: Readonly<Record<string, number>>;
  /** Objets du fichier sans forme propre (assemblages, éléments vides), par classe : non importés. */
  readonly sansForme: Readonly<Record<string, number>>;
  /** Locaux du fichier, et leur sort ; `bilan` `null` = non évalué. `importes` : le bilan est celui de l'import fait. */
  /** Toitures et escaliers du fichier qui n'ont pas été réunis ; vide : rien à dire. */
  readonly reprise: RepriseIfc;
  readonly locaux: { readonly nombre: number; readonly bilan: BilanLocauxIfc | null; readonly importes: boolean };
}

const total = (c: Readonly<Record<string, number>>) => Object.values(c).reduce((a, b) => a + b, 0);
const noms = (c: Readonly<Record<string, number>>) => Object.keys(c).map((k) => nomClasseIfc(k).toLocaleLowerCase(LOCALE)).join(", ");

/** Chevron d'un détail plié ; la feuille de style le tourne quand il est ouvert. */
export const ChevronRepli = () => (
  <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
);

/** Lignes affichées au plus dans une liste d'avertissements : au-delà, le reste est compté. Le titre donne le total. */
export const LIGNES_AVERTISSEMENT_MAX = 100;
function EnPlus({ total: n }: { total: number }) {
  if (n <= LIGNES_AVERTISSEMENT_MAX) return null;
  return <li data-planche-import-ifc-en-plus={n - LIGNES_AVERTISSEMENT_MAX}><small>{t("planche.ifc.import.en-plus", { nombre: (n - LIGNES_AVERTISSEMENT_MAX).toLocaleString(NOMBRES) })}</small></li>;
}

/** Détail plié sous une ligne d'avertissement ; le titre replié reste aligné après ses icônes. */
function Repli({ titre, alerte = true, children }: { titre: string; alerte?: boolean; children: ReactNode }) {
  return (
    <details className="planche-ifc-vides">
      <summary>
        <ChevronRepli />
        {alerte && <IconeSandbox nom="constatAttention" />}
        <span>{titre}</span>
      </summary>
      <ul>{children}</ul>
    </details>
  );
}

/** (LOD-V) Objets reçus dont un trou ou une ouverture n'est pas percé, un par ligne avec ses motifs ; rien s'il n'y en a pas. */
export function VidesNonPerces({ liste }: { liste: readonly DecoupeNonFaiteIfc[] }) {
  const objets = new Map<string, DecoupeNonFaiteIfc[]>();
  for (const x of liste) objets.set(x.globalId, [...(objets.get(x.globalId) ?? []), x]);
  if (objets.size === 0) return null;
  return (
    <div data-planche-import-ifc-vides={objets.size}>
      <Repli titre={t("planche.ifc.import.vides", { nombre: String(objets.size) })}>
        {[...objets].slice(0, LIGNES_AVERTISSEMENT_MAX).map(([cle, vides]) => (
          <li key={cle}>
            <b translate="no">{vides[0]!.nom}</b> <span title={vides[0]!.classe}>{nomClasseIfc(vides[0]!.classe)}</span>
            <small>{vides.map((x) => compteIfc("vides", x.nombre, { motif: t(`planche.ifc.import.vides.${x.motif}`) })).join(" ; ")}</small>
          </li>
        ))}
        <EnPlus total={objets.size} />
      </Repli>
    </div>
  );
}

/** Objets que le fichier rattache à plusieurs étages : aucun n'est choisi, les étages possibles sont dits. */
export function EtagesAmbigus({ liste }: { liste: readonly EtageAmbiguIfc[] }) {
  if (liste.length === 0) return null;
  return (
    <div data-planche-import-ifc-etages-ambigus={liste.length}>
      <Repli titre={t("planche.ifc.import.etages-ambigus", { nombre: String(liste.length) })}>
        {liste.slice(0, LIGNES_AVERTISSEMENT_MAX).map((o, i) => (
          <li key={i}>
            <b translate="no">{o.nom}</b> <span title={o.classe}>{nomClasseIfc(o.classe)}</span>
            <small translate="no">{o.etages.join(" ; ")}</small>
          </li>
        ))}
        <EnPlus total={liste.length} />
      </Repli>
    </div>
  );
}

/** Au-delà, la liste des matières pousserait les autres choix hors de l'écran. */
const MATIERES_MONTREES = 8;

/** Matières tirées des couleurs du fichier, et ce qui n'en est pas repris. */
function CouleursLues({ couleurs, objets }: { couleurs: CouleursIfc | null; objets: number }) {
  if (!couleurs) return <small data-planche-import-ifc-couleurs="0">{t("planche.ifc.import.couleurs-aucune")}</small>;
  const { matieres, perdues, enTrop, textures } = couleurs;
  const enPlus = matieres.length - MATIERES_MONTREES;
  return (
    <small data-planche-import-ifc-couleurs={matieres.length}>
      {matieres.length > 0 && <span>{compteIfc("matieres", matieres.length, { peints: couleurs.objets.toLocaleString(NOMBRES), objets: compteIfc("objets", objets) })}</span>}
      {matieres.length > 0 && (
        <span className="planche-ifc-matieres">
          {matieres.slice(0, MATIERES_MONTREES).map((x, i) => (
            <span key={i}><span className="planche-pastille" style={{ background: x.couleur, opacity: x.opacite ?? 1 }} aria-hidden="true" /> <span translate="no">{x.nom}</span></span>
          ))}
          {enPlus > 0 && <>{" "}<span>{t("planche.ifc.import.couleurs-en-plus", { nombre: enPlus.toLocaleString(NOMBRES) })}</span></>}
        </span>
      )}
      {perdues > 0 && <span data-planche-import-ifc-couleurs-perdues={perdues}>{compteIfc("couleurs-perdues", perdues)}</span>}
      {enTrop > 0 && <span>{compteIfc("couleurs-en-trop", enTrop, { limite: MATIERES_IFC_MAX.toLocaleString(NOMBRES) })}</span>}
      {textures && <span>{t("planche.ifc.import.textures")}</span>}
    </small>
  );
}

/** Objets du fichier qui n'arrivent pas dans la Planche, un par ligne avec la raison. */
export function ObjetsEcartes({ liste }: { liste: readonly ObjetEcarteIfc[] }) {
  if (liste.length === 0) return null;
  return (
    <div data-planche-import-ifc-ecartes={liste.length}>
      <Repli titre={t("planche.ifc.import.ecartes", { nombre: String(liste.length) })}>
        {liste.slice(0, LIGNES_AVERTISSEMENT_MAX).map((o, i) => (
          <li key={i}>
            <b translate="no">{o.nom}</b> <span title={o.classe}>{nomClasseIfc(o.classe)}</span>
            <small>{t(`planche.ifc.import.ecartes.${o.motif}`)}</small>
          </li>
        ))}
        <EnPlus total={liste.length} />
      </Repli>
    </div>
  );
}

function EtagesNonEvalues({ liste }: { liste: readonly EtageNonEvalueIfc[] }) {
  if (liste.length === 0) return null;
  return (
    <div data-planche-import-ifc-etages-non-evalues={liste.length}>
      <Repli titre={t("planche.ifc.import.etages-sans-altitude", { nombre: String(liste.length) })}>
        {liste.map((e, i) => (
          <li key={i}>
            <b translate="no" title="IfcBuildingStorey">{e.nom}</b>
            <small>{t(`planche.ifc.import.etage-motif.${e.motif}`)} ; {compteIfc("sans-niveau", e.objets)}</small>
          </li>
        ))}
      </Repli>
    </div>
  );
}

/** Motif technique d'un local refusé → raison lisible ; un motif inconnu reste « contour non lu ». */
const REFUS_LOCAUX = {
  trou: ["trou-degenere", "trou-absent"],
  degenere: ["contour-degenere", "aire-nulle"],
  ouvert: ["contour-ouvert"],
  croise: ["auto-intersection", "sommet-repete"],
  proches: ["sommets-sous-tolerance"],
  "trou-place": ["trou-en-contact", "trou-hors-surface"],
  contradiction: ["profil-contradictoire", "surface-ambigue", "representations-ambigues", "contours-multiples-ou-absents", "emprise-absente-ou-multiple", "corps-ifc-non-concordant"],
  oriente: ["extrusion-oblique", "rotation-non-prise-en-charge"],
  altitude: ["sol-decale", "altitude-contradictoire", "altitude-importee-incoherente"],
  etage: ["niveau-non-cree", "niveau-non-resolu", "etage-absent", "lien-ifc-non-concordant"],
  unite: ["unite-longueur-incompatible", "unite-ifc-non-concordante"],
  identite: ["globalid-invalide", "globalid-duplique"],
  repetee: ["definition-step-dupliquee"],
  numero: ["numero-pris", "numero-ambigu"],
  libelle: ["libelle-trop-long"],
} as const;
export function motifRefusLocal(motif: string): string {
  const raison = (Object.keys(REFUS_LOCAUX) as (keyof typeof REFUS_LOCAUX)[]).find((k) => (REFUS_LOCAUX[k] as readonly string[]).includes(motif));
  return t(`planche.ifc.import.local-refus.${raison ?? "illisible"}`);
}

const texteAire = (m2: number) => m2.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Toitures ou escaliers que le fichier décrit et qui n'ont pas été réunis, un par ligne avec la raison ; rien s'il n'y en a pas. */
export function ElementsNonRepris({ quoi, bilan: { nonRepris, enPartie } }: { quoi: "toitures" | "escaliers"; bilan: BilanReprise }) {
  if (nonRepris.length + enPartie.length === 0) return null;
  const liste = [
    ...(nonRepris.length ? [compteIfc(`${quoi}.non-repris`, nonRepris.length)] : []),
    ...(enPartie.length ? [compteIfc(`${quoi}.en-partie`, enPartie.length)] : []),
  ].join(", ");
  const lignes = (elements: BilanReprise["nonRepris"]) => elements.slice(0, LIGNES_AVERTISSEMENT_MAX).map((e, i) => (
    <li key={i}>
      {e.nom === null ? <span>{t(`planche.ifc.import.${quoi}.sans-nom`)}</span> : <span translate="no">{e.nom}</span>}
      <small>{e.motifs.map((m) => t(`planche.ifc.import.reprise.${m}`)).join(" ; ")}</small>
    </li>
  ));
  return (
    <div data-planche-import-ifc-reprise={quoi}>
      <Repli titre={t(`planche.ifc.import.${quoi}`, { liste })}>
        {nonRepris.length > 0 && (
          <li>
            <b>{t(`planche.ifc.import.${quoi}.non-repris`, { nombre: nonRepris.length.toLocaleString(NOMBRES) })}</b>
            <small>{t(`planche.ifc.import.${quoi}.non-repris.aide`)}</small>
          </li>
        )}
        {lignes(nonRepris)}
        <EnPlus total={nonRepris.length} />
        {enPartie.length > 0 && <li><b>{t(`planche.ifc.import.${quoi}.en-partie`, { nombre: enPartie.length.toLocaleString(NOMBRES) })}</b></li>}
        {lignes(enPartie)}
        <EnPlus total={enPartie.length} />
      </Repli>
    </div>
  );
}

function LocauxIfc({ locaux: { nombre, bilan, importes } }: { locaux: ResumeImportIfc["locaux"] }) {
  if (nombre === 0) return null;
  if (!bilan) return <p className="inspecteur-aide" data-planche-import-ifc-locaux="non-evalue">{t("planche.ifc.import.locaux.non-lus")}</p>;
  const { crees, dejaImportes, nettoyes, refuses, definitionsRepetees, nonPoses, recouvrements } = bilan;
  const etages = [...new Set(nonPoses.map((e) => e.etage))];
  const titre = t("planche.ifc.import.locaux", { liste: [
    ...(crees || !dejaImportes ? [importes ? compteIfc("crees", crees) : t("planche.ifc.import.locaux.a-creer", { nombre: crees.toLocaleString(NOMBRES) })] : []),
    ...(dejaImportes ? [compteIfc("deja", dejaImportes)] : []),
    ...(refuses.length ? [compteIfc("refuses", refuses.length)] : []),
    ...(nonPoses.length ? [compteIfc("non-poses", nonPoses.length)] : []),
    ...(recouvrements.length ? [compteIfc("recouvrements", recouvrements.length)] : []),
  ].join(", ") });
  return (
    <div data-planche-import-ifc-locaux={`${crees}/${dejaImportes}/${refuses.length}/${nettoyes.length}`} data-planche-import-ifc-non-poses={nonPoses.length} data-planche-import-ifc-recouvrements={recouvrements.length}>
      {refuses.length + nettoyes.length + definitionsRepetees + nonPoses.length + recouvrements.length === 0 ? <p className="inspecteur-aide">{titre}</p> : (
        <Repli titre={titre} alerte={refuses.length + definitionsRepetees + nonPoses.length + recouvrements.length > 0}>
          {refuses.length > 0 && <li><b>{t(nonPoses.length ? "planche.ifc.import.locaux.refuses-dessines" : "planche.ifc.import.locaux.refuses", { nombre: String(refuses.length) })}</b></li>}
          {refuses.map((r, i) => (
            <li key={i} data-planche-import-ifc-local-refus={r.motif}>
              <span translate="no">{r.nom}</span>
              <small>{motifRefusLocal(r.motif)}</small>
            </li>
          ))}
          {nonPoses.length > 0 && (
            <li>
              <b>{t("planche.ifc.import.locaux.non-poses", { nombre: nonPoses.length.toLocaleString(NOMBRES) })}</b>
              <small>{t("planche.ifc.import.locaux.non-poses.aide")}</small>
            </li>
          )}
          {etages.map((etage) => [etage, nonPoses.filter((e) => e.etage === etage)] as const).map(([etage, espaces]) => (
            <li key={etage ?? ""} data-planche-import-ifc-non-poses-etage={espaces.length}>
              <span translate="no">{etage ?? t("planche.ifc.import.etage-sans-nom")}</span> ({espaces.length.toLocaleString(NOMBRES)})
              {espaces.map((e, i) => (
                <small key={i}><span translate="no">{e.nom}</span>{e.aire === null ? t("planche.ifc.import.locaux.aire-absente") : t("planche.ifc.import.locaux.aire", { aire: texteAire(e.aire) })}</small>
              ))}
            </li>
          ))}
          {recouvrements.length > 0 && (
            <li>
              <b>{t("planche.ifc.import.locaux.recouvrements", { nombre: recouvrements.length.toLocaleString(NOMBRES) })}</b>
              <small>{t("planche.ifc.import.locaux.recouvrements.aide")}</small>
            </li>
          )}
          {recouvrements.slice(0, LIGNES_AVERTISSEMENT_MAX).map((r, i) => (
            <li key={i} data-planche-import-ifc-recouvrement>
              <span translate="no">{r.noms.join(" ; ")}</span>
              <small><span translate="no">{r.etage ?? t("planche.ifc.import.etage-sans-nom")}</span>{t("planche.ifc.import.locaux.aire-commune", { aire: texteAire(r.aire) })}</small>
            </li>
          ))}
          <EnPlus total={recouvrements.length} />
          {definitionsRepetees > 0 && <li><small>{compteIfc("repetees", definitionsRepetees)}</small></li>}
          {nettoyes.length > 0 && (
            <li>
              <b>{t("planche.ifc.import.locaux.nettoyes", { nombre: String(nettoyes.length) })}</b>
              <small>{t("planche.ifc.import.locaux.nettoyes.aide")}</small>
              {nettoyes.map((nom, i) => <small key={i} translate="no">{nom}</small>)}
            </li>
          )}
        </Repli>
      )}
    </div>
  );
}

/** Nom d'une unité de longueur choisie à l'écran. */
export const nomUnite = (metres: number): string => {
  const u = UNITES_FABRICANT.find((x) => x.metres === metres);
  return u ? t(`planche.fabricant.unite.${u.id}` as CleMessage).toLocaleLowerCase(LOCALE) : `${metres.toLocaleString(NOMBRES, { maximumFractionDigits: 6 })} m`;
};
/** Demande d'unité : `taille` est celle de l'ensemble dans l'unité du fichier ; `importer` manque quand le panneau a déjà son bouton. */
export interface DemandeUnite {
  readonly nom: string;
  readonly motif: UniteNonLueIfc;
  readonly taille: readonly [number, number, number] | null;
  readonly choisie: number | null;
  readonly choisir: (metres: number) => void;
  readonly importer: ((metres: number) => void) | null;
}
/** Dimensions en mètres ; au-dessous du centimètre, le millimètre reste lisible. */
function texteTaille(taille: readonly number[], metres: number): string {
  const t0 = taille.map((v) => v * metres), decimales = Math.max(...t0) < 0.1 ? 4 : 2;
  return t0.map((v) => v.toLocaleString(NOMBRES, { minimumFractionDigits: decimales, maximumFractionDigits: decimales })).join(" × ");
}

/**
 * Un IFC qui ne donne pas son unité de longueur : l'écran le dit et la demande. Aucune n'est proposée d'avance, et rien
 * n'est importé avant le choix ; la taille obtenue fait voir une mauvaise unité.
 */
export function DemandeUniteIfc({ nom, motif, taille, choisie, choisir, importer }: DemandeUnite) {
  return (
    <div className="planche-ifc-unite" data-planche-ifc-unite={choisie ?? ""}>
      <p className={choisie === null ? "planche-message" : "inspecteur-aide"} role={choisie === null ? "alert" : undefined}>
        <span translate="no">{nom}</span>{t(motif === "absente" ? "planche.ifc.unite.absente" : "planche.ifc.unite.illisible")} {t(choisie === null ? "planche.ifc.unite.demander" : "planche.ifc.unite.choisie")}
      </p>
      <label className="planche-ifc-unite-choix">
        <span>{t("planche.fabricant.unite")}</span>
        <select value={choisie === null ? "" : String(choisie)} onKeyDown={arreter} onChange={(e) => choisir(Number(e.target.value))} data-planche-ifc-unite-choix>
          {choisie === null && <option value="" disabled>{t("planche.fabricant.fbx.choisir-unite")}</option>}
          {UNITES_FABRICANT.map((u) => <option key={u.id} value={String(u.metres)}>{t(`planche.fabricant.unite.${u.id}` as CleMessage)}</option>)}
        </select>
      </label>
      {choisie !== null && taille && <p className="planche-ifc-unite-taille" role="status" data-planche-ifc-unite-taille>{t("planche.ifc.unite.taille", { taille: texteTaille(taille, choisie) })}</p>}
      {importer && (
        <div className="planche-debit-barre">
          <button type="button" className="est-principal" disabled={choisie === null} onClick={() => choisie !== null && importer(choisie)} data-planche-ifc-unite-importer>{t("planche.ifc.unite.importer")}</button>
        </div>
      )}
    </div>
  );
}

export function PanneauImportIfc({
  unite = null,
  lu,
  choix,
  onChoix,
  pointDeBaseExistant,
  executer,
  disponibilite,
  onChoisirFichier,
  erreur,
  note,
}: {
  /** Demande d'unité, quand le fichier ne donne pas la sienne. */
  unite?: ReactNode;
  lu: ResumeImportIfc | null;
  choix: ChoixPanneauImportIfc;
  onChoix: (c: ChoixPanneauImportIfc) => void;
  pointDeBaseExistant: boolean;
  executer: (id: IdCommandeIfc) => void;
  disponibilite: (id: IdCommandeIfc) => Disponibilite;
  onChoisirFichier: () => void;
  erreur: string | null;
  note: string | null;
}) {
  const aPart = lu && [
    ...(lu.locaux.nombre ? [compteIfc("locaux", lu.locaux.nombre)] : []),
    ...(total(lu.sansForme) ? [compteIfc("sans-forme", total(lu.sansForme), { classes: noms(lu.sansForme) })] : []),
  ];
  return (
    <div className="planche-controle planche-fonds planche-ifc planche-ifc-import" data-planche-import-ifc={lu ? lu.objets : ""}>
      {(lu || !unite) && <p className="inspecteur-aide" data-planche-import-ifc-lu>{lu ? t("planche.ifc.import.lu", { nom: lu.nom, schema: lu.schema, objets: compteIfc("objets", lu.objets) }) : t("planche.ifc.import.aucun")}</p>}
      <div className="planche-debit-barre">
        <button type="button" onClick={onChoisirFichier} data-planche-import-ifc-choisir>
          {t("planche.ifc.import.choisir")}
        </button>
      </div>
      {unite}
      {lu && (
        <>
          <div className="planche-ifc-coches">
            <label>
              <input type="checkbox" checked={choix.niveaux} disabled={lu.etages.length === 0} onKeyDown={arreter} onChange={(e) => onChoix({ ...choix, niveaux: e.target.checked })} data-planche-import-ifc-choix="niveaux" /> {compteIfc("etages", lu.etages.length)}
            </label>
            <small data-planche-import-ifc-etages>{lu.etages.map((e, i) => <span key={i}>{i > 0 && " ; "}<span translate="no">{e.nom}</span>{t("planche.ifc.import.etage", { altitude: e.altitude })}</span>)}</small>
            <label>
              <input type="checkbox" checked={choix.trame} disabled={lu.axes.length === 0} onKeyDown={arreter} onChange={(e) => onChoix({ ...choix, trame: e.target.checked })} data-planche-import-ifc-choix="trame" /> {t("planche.ifc.import.trame")}
            </label>
            <small>{lu.axes.length ? compteIfc("axes", lu.axes.length, { etiquettes: lu.axes.join(", ") }) : t("planche.ifc.import.trame-aucune")}</small>
            <label>
              <input type="checkbox" checked={choix.couleurs && !!lu.couleurs?.matieres.length} disabled={!lu.couleurs?.matieres.length} onKeyDown={arreter} onChange={(e) => onChoix({ ...choix, couleurs: e.target.checked })} data-planche-import-ifc-choix="couleurs" /> {t("planche.ifc.import.couleurs")}
            </label>
            <CouleursLues couleurs={lu.couleurs} objets={lu.objets} />
            <label>
              <input type="checkbox" checked={choix.georef && !pointDeBaseExistant && lu.georef !== null} disabled={pointDeBaseExistant || lu.georef === null} onKeyDown={arreter} onChange={(e) => onChoix({ ...choix, georef: e.target.checked })} data-planche-import-ifc-choix="georef" /> {t("planche.ifc.import.georef")}
            </label>
            <small data-planche-import-ifc-georef={lu.georefNonEvalue ?? ""}>{lu.georef ?? t(lu.georefNonEvalue ? `planche.ifc.import.georef-non-evalue.${lu.georefNonEvalue}` : "planche.ifc.import.georef-aucun")}</small>
          </div>
          <dl className="planche-dxf-calques" data-planche-import-ifc-classes={Object.keys(lu.classes).length}>
            {Object.entries(lu.classes).map(([k, v]) => [nomClasseIfc(k), k, v] as const).sort((a, b) => a[0].localeCompare(b[0], LOCALE)).map(([nom, k, v]) => (
              <div key={k} title={k} data-planche-import-ifc-classe={k}>
                <dt>{nom}</dt>
                <dd>{v.toLocaleString(NOMBRES)}</dd>
              </div>
            ))}
            <div className="est-total">
              <dt>{t("planche.ifc.import.total")}</dt>
              <dd>{lu.objets.toLocaleString(NOMBRES)}</dd>
            </div>
          </dl>
          {aPart && aPart.length > 0 && <p className="inspecteur-aide" data-planche-import-ifc-a-part>{t("planche.ifc.import.a-part", { liste: aPart.join(", ") })}</p>}
          {total(lu.nonLus) > 0 && <p className="inspecteur-aide" data-planche-import-ifc-non-lus={Object.keys(lu.nonLus).join(" ")}>{compteIfc("non-lus", total(lu.nonLus), { classes: noms(lu.nonLus) })}</p>}
          {total(lu.partiels) > 0 && <p className="inspecteur-aide" data-planche-import-ifc-partiels>{compteIfc("partiels", total(lu.partiels), { classes: noms(lu.partiels) })}</p>}
          <VidesNonPerces liste={lu.vides} />
          <EtagesNonEvalues liste={lu.etagesNonEvalues} />
          <EtagesAmbigus liste={lu.etagesAmbigus} />
          <ObjetsEcartes liste={lu.ecartes} />
          <LocauxIfc locaux={lu.locaux} />
          <ElementsNonRepris quoi="toitures" bilan={lu.reprise.toitures} />
          <ElementsNonRepris quoi="escaliers" bilan={lu.reprise.escaliers} />
          <p className="inspecteur-aide">{t("planche.ifc.import.aide")}</p>
        </>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.ifc.barre-import")}>
        <Bouton id="importer-ifc" executer={executer} disponibilite={disponibilite} principal discret />
      </div>
      {erreur && <p className="planche-message" role="alert" data-planche-import-ifc-erreur>{erreur}</p>}
      {note && <p className="inspecteur-aide" data-planche-import-ifc-note>{note}</p>}
    </div>
  );
}
