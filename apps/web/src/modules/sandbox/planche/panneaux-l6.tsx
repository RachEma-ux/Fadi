/**
 * Cas 2 du catalogue, lot 6 (27 novembre 2026) : panneaux des échanges, selon les maquettes acceptées le 27 novembre.
 * - « Import · rapport d'échange » : rapport chiffré (écrits, omis, approchés, refusés), représentations non lues,
 *   rangement par étage et par classe, données IFC de l'objet sélectionné (n° 2, 6, 22, 91).
 * - « Exporter » : format, coordonnées, unité et repère réellement écrits, objets non affichés à inclure, rapport prévu
 *   (n° 6, 90, 95).
 * - « Fichier natif et image » : Planche complète au format natif contrôlé par son empreinte, image de la vue à une
 *   définition choisie, fond transparent en option (n° 36, 53).
 * - « Coller un tracé » : contenu reconnu, unité (demandée si absente), échelle, plan de pose (n° 112).
 * Aucune donnée : tout vient du fichier, de la Planche ou de la saisie.
 */
import { useEffect, useState, type ReactNode } from "react";
import {
  compterGroupes,
  disponibiliteCoordonnees,
  groupesUtiles,
  nomGroupeFichier,
  empreinteCourte,
  type BrancheEtage,
  type CoordonneesExport,
  type DonneesIfc,
  type FormatExport,
  type LectureColle,
  type LigneRapport,
  type Modele,
  type ObjetsNonAffiches,
  type RapportEchange,
  type UniteColle,
} from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_ECHANGE, type Disponibilite, type IdCommandeEchange } from "./commandes-objets";
import { CreditsHorsFichier, noteCreditsNonRepris } from "./credits-hors-fichier";
import { afficherRaccourci } from "./outils-planche";
import { ChevronRepli, EtagesAmbigus, nomClasseIfc, nomUnite, ObjetsEcartes, VidesNonPerces } from "./panneau-ifc";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const v = (x: number | null) => (x === null ? "" : String(x));

/** Tableau du rapport : une ligne par compte, quatre colonnes. */
export function TableauRapport({ lignes, attribut }: { lignes: readonly LigneRapport[]; attribut: string }) {
  return (
    <table className="planche-rapport-echange" {...{ [attribut]: "" }}>
      <thead>
        <tr>
          <th scope="col"><span className="planche-invisible">{t("planche.echange.colonne.ligne")}</span></th>
          <th scope="col">{t("planche.echange.colonne.ecrits")}</th>
          <th scope="col">{t("planche.echange.colonne.omis")}</th>
          <th scope="col">{t("planche.echange.colonne.approches")}</th>
          <th scope="col">{t("planche.echange.colonne.refuses")}</th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l, i) => (
          <tr key={l.cle} className={i === 0 ? "est-total" : undefined} data-planche-rapport-ligne={l.cle}>
            <th scope="row">{t(`planche.echange.ligne.${l.cle}` as CleMessage)}</th>
            <td data-col="ecrits">{v(l.ecrits)}</td>
            <td data-col="omis">{v(l.omis)}</td>
            <td data-col="approches">{v(l.approches)}</td>
            <td data-col="refuses">{v(l.refuses)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const altitude = (a: number | null, sep: "." | ",") => (a === null ? t("planche.echange.altitude-non-declaree") : `${a === 0 ? "± " : a > 0 ? "+" : "−"}${Math.abs(a).toFixed(2).replace(".", sep)}`);

/** Jonctions en T relevées dans un fichier importé, au singulier ou au pluriel ; `null` : non évaluées. */
export const texteJonctions = (n: number | null): string =>
  n === null ? t("planche.sb.import.jonctions.non-evaluees") : n === 1 ? t("planche.sb.import.jonctions.un") : t("planche.sb.import.jonctions", { n: n.toLocaleString(NOMBRES) });

export function PanneauImportEchange({
  rapport,
  arbre,
  objet,
  separateur,
  archive,
}: {
  rapport: RapportEchange | null;
  arbre: readonly BrancheEtage[];
  objet: { readonly nom: string; readonly donnees: DonneesIfc } | null;
  separateur: "." | ",";
  archive: { readonly texte: string; readonly empreinte: string | null } | null;
}) {
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set());
  if (!rapport) return <p className="inspecteur-aide">{t("planche.echange.import.vide")}</p>;
  const basculer = (k: string) => setOuverts((o) => (o.has(k) ? new Set([...o].filter((x) => x !== k)) : new Set([...o, k])));
  const classesNonLues = [...new Set(rapport.nonLues.map((n) => n.classe))].join(", ");
  const fichierOuvert = !ouverts.has("§fichier");
  return (
    <div className="planche-accrochage planche-echange" data-planche-echange-import>
      <h4>{t("planche.echange.rapport")}</h4>
      <TableauRapport lignes={rapport.lignes} attribut="data-planche-rapport-import" />
      {rapport.nonLues.length > 0 && (
        <p className="planche-echange-avertissement" role="note" title={classesNonLues} data-planche-echange-non-lues>
          {t(rapport.nonLues.length === 1 ? "planche.echange.non-lues.un" : "planche.echange.non-lues", { n: String(rapport.nonLues.length), objets: rapport.nonLues.map((n) => n.objet).join(", ") })}
        </p>
      )}
      {rapport.uniteChoisie !== undefined && <p className="inspecteur-aide" data-planche-echange-unite-choisie>{t(`planche.echange.unite-choisie.${rapport.uniteChoisie.motif}`, { unite: nomUnite(rapport.uniteChoisie.metres) })}</p>}
      <VidesNonPerces liste={rapport.vides ?? []} />
      {rapport.creditsNonRepris && <p className="planche-echange-avertissement" role="note" data-planche-credits-non-repris>{noteCreditsNonRepris(rapport.creditsNonRepris)}</p>}
      {rapport.jonctions !== undefined && rapport.jonctions !== 0 && (
        <p className="planche-echange-avertissement" role="note" data-planche-echange-jonctions>
          {texteJonctions(rapport.jonctions)}
        </p>
      )}
      <EtagesAmbigus liste={rapport.etagesAmbigus ?? []} />
      <ObjetsEcartes liste={rapport.ecartes ?? []} />
      {arbre.length > 0 && (
        <>
          <h4>{t("planche.echange.rangement")}</h4>
          <ul className="planche-echange-arbre" data-planche-echange-arbre>
            <li>
              <button type="button" aria-expanded={fichierOuvert} onClick={() => basculer("§fichier")}><ChevronRepli />{rapport.fichier}</button>
              {fichierOuvert && (
                <ul>
                  {arbre.map((b) => {
                    const k = b.nom ?? "§sans";
                    return (
                      <li key={k} data-planche-echange-etage={b.nom ?? ""}>
                        <button type="button" aria-expanded={ouverts.has(k)} onClick={() => basculer(k)}>
                          <ChevronRepli />
                          {b.nom ?? t("planche.echange.sans-etage")} <small>{b.nom !== null ? `${altitude(b.altitude, separateur)} · ` : ""}{t(b.objets === 1 ? "planche.echange.objets.un" : "planche.echange.objets", { n: String(b.objets) })}</small>
                        </button>
                        {ouverts.has(k) && (
                          <ul>
                            {b.classes.map((c) => (
                              <li key={c.classe} title={c.classe}>{nomClasseIfc(c.classe)} <small>{c.objets}</small></li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          </ul>
        </>
      )}
      {objet && (
        <>
          <h4>{t("planche.echange.objet")}</h4>
          <dl className="planche-accrochage-genres" data-planche-echange-objet>
            <div className="planche-accrochage-ligne"><dt>{t("planche.echange.objet.nom")}</dt><dd translate="no">{objet.nom}</dd></div>
            <div className="planche-accrochage-ligne"><dt>{t("planche.echange.objet.classe")}</dt><dd title={objet.donnees.classe}>{nomClasseIfc(objet.donnees.classe)}</dd></div>
            <div className="planche-accrochage-ligne"><dt title="GlobalId">{t("planche.echange.objet.identifiant")}</dt><dd translate="no" data-planche-echange-globalid>{objet.donnees.globalId ?? t("planche.echange.non-evalue")}</dd></div>
            <div className="planche-accrochage-ligne"><dt>{t("planche.echange.objet.proprietes")}</dt><dd translate="no">{Object.entries(objet.donnees.proprietes).map(([k, p]) => `${k} · ${Object.keys(p).length}`).join(" ; ") || t("planche.echange.non-evalue")}</dd></div>
          </dl>
          {Object.entries(objet.donnees.proprietes).map(([k, p]) => (
            <details key={k} className="planche-echange-pset">
              <summary translate="no">{k}</summary>
              <dl className="planche-accrochage-genres">
                {Object.entries(p).map(([n, x]) => (
                  <div key={n} className="planche-accrochage-ligne"><dt translate="no">{n}</dt><dd translate="no">{x}</dd></div>
                ))}
              </dl>
            </details>
          ))}
        </>
      )}
      <p className="inspecteur-aide">{t("planche.echange.import.note")}</p>
      {archive && <p className="inspecteur-aide" role="status" title={archive.empreinte ?? undefined} data-planche-echange-archive>{archive.texte}</p>}
    </div>
  );
}

export interface EcritExport {
  readonly unite: string;
  readonly repere: string;
  readonly origine: string | null;
}

/** F15, lot 4b : ce que l'export glTF garde en plus (lignes de « Ce qui sera écrit »). */
export interface EcritGltf {
  readonly groupes: number;
  readonly composants: number;
  readonly matieres: number;
  readonly fabricants: string;
  readonly commande: string;
}

export function PanneauExportEchange({
  modele,
  format,
  onFormat,
  coordonnees,
  onCoordonnees,
  reference,
  ecrit,
  motif,
  nonAffiches,
  inclureMasques,
  onInclureMasques,
  balisesIncluses,
  onBaliseIncluse,
  prevu,
  gltf,
  onExporter,
  onAnnuler,
}: {
  modele: Modele;
  format: FormatExport;
  onFormat: (f: FormatExport) => void;
  coordonnees: CoordonneesExport;
  onCoordonnees: (c: CoordonneesExport) => void;
  reference: number | null;
  ecrit: EcritExport | null;
  motif: string | null;
  nonAffiches: ObjetsNonAffiches;
  inclureMasques: boolean;
  onInclureMasques: (v: boolean) => void;
  balisesIncluses: ReadonlySet<string>;
  onBaliseIncluse: (id: string, v: boolean) => void;
  prevu: RapportEchange | null;
  gltf?: EcritGltf | null;
  onExporter: () => void;
  onAnnuler: () => void;
}) {
  const masques = nonAffiches.masques;
  return (
    <div className="planche-accrochage planche-echange" data-planche-echange-export>
      <label className="planche-accrochage-champ">
        {t("planche.echange.format")}
        <select value={format} onChange={(e) => onFormat(e.target.value as FormatExport)} onKeyDown={arreter} data-planche-echange-format>
          <option value="ifc">IFC 4</option>
          <option value="obj">OBJ</option>
          <option value="stl">STL</option>
          <option value="glb">{t("planche.echange.format.glb")}</option>
        </select>
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.echange.coordonnees")}
        <select value={coordonnees} onChange={(e) => onCoordonnees(e.target.value as CoordonneesExport)} onKeyDown={arreter} data-planche-echange-coordonnees>
          {(["modele", "travail", "source", "projete"] as const).map((c) => (
            <option key={c} value={c} disabled={disponibiliteCoordonnees(modele, c, format, reference) !== null}>{t(`planche.reperes.exports.${c}`)}</option>
          ))}
        </select>
      </label>
      <h4>{t("planche.echange.ecrit")}</h4>
      {ecrit ? (
        <dl className="planche-accrochage-genres" data-planche-echange-ecrit>
          <div className="planche-accrochage-ligne"><dt>{t("planche.echange.unite-ecrite")}</dt><dd data-planche-echange-unite>{ecrit.unite}</dd></div>
          <div className="planche-accrochage-ligne"><dt>{t("planche.echange.repere-ecrit")}</dt><dd data-planche-echange-repere>{gltf ? t("planche.echange.gltf.repere", { repere: ecrit.repere }) : ecrit.repere}</dd></div>
          {prevu?.positionSite && <div className="planche-accrochage-ligne"><dt>{t("planche.echange.position")}</dt><dd data-planche-echange-position={prevu.positionSite}>{t(`planche.echange.position.${prevu.positionSite}`)}</dd></div>}
          {ecrit.origine && <div className="planche-accrochage-ligne"><dt>{t("planche.echange.origine")}</dt><dd>{ecrit.origine}</dd></div>}
          {gltf && (
            <>
              <div className="planche-accrochage-ligne"><dt>{t("planche.echange.gltf.hierarchie")}</dt><dd data-planche-echange-gltf="hierarchie">{t(gltf.groupes <= 1 ? "planche.echange.gltf.hierarchie.un" : "planche.echange.gltf.hierarchie.plusieurs", { n: String(gltf.groupes) })}</dd></div>
              <div className="planche-accrochage-ligne"><dt>{t("planche.echange.gltf.composants")}</dt><dd data-planche-echange-gltf="composants">{t("planche.echange.gltf.composants.valeur", { n: String(gltf.composants) })}</dd></div>
              <div className="planche-accrochage-ligne"><dt>{t("planche.echange.gltf.matieres")}</dt><dd data-planche-echange-gltf="matieres">{t("planche.echange.gltf.matieres.valeur", { n: String(gltf.matieres) })}</dd></div>
            </>
          )}
        </dl>
      ) : (
        <p className="planche-echange-avertissement" role="alert">{motif}</p>
      )}
      <h4>{t("planche.echange.non-affiches")}</h4>
      {nonAffiches.eteintes.length === 0 && masques.length === 0 && <p className="inspecteur-aide">{t("planche.echange.tout-affiche")}</p>}
      {nonAffiches.eteintes.map((b) => (
        <label key={b.balise} className="planche-echange-case">
          <input type="checkbox" checked={balisesIncluses.has(b.balise)} onChange={(e) => onBaliseIncluse(b.balise, e.target.checked)} data-planche-echange-balise={b.balise} />
          {t(b.objets === 1 ? "planche.echange.inclure-balise.un" : "planche.echange.inclure-balise", { n: String(b.objets), balise: b.nom })}
        </label>
      ))}
      {masques.length > 0 && (
        <label className="planche-echange-case">
          <input type="checkbox" checked={inclureMasques} onChange={(e) => onInclureMasques(e.target.checked)} data-planche-echange-masques />
          {masques.length === 1 ? t("planche.echange.inclure-masque.un", { nom: masques[0]!.nom }) : t("planche.echange.inclure-masques", { n: String(masques.length) })}
        </label>
      )}
      {prevu && (
        <>
          <h4>{t("planche.echange.rapport-prevu")}</h4>
          <TableauRapport lignes={prevu.lignes} attribut="data-planche-rapport-export" />
          {prevu.credits && <CreditsHorsFichier credits={prevu.credits} />}
        </>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.echange.exporter")}>
        <button type="button" className="planche-bouton-principal" disabled={!ecrit} onClick={onExporter} data-planche-echange-exporter>{t("planche.echange.exporter")}</button>
        <button type="button" onClick={onAnnuler} data-planche-echange-annuler>{t("planche.echange.annuler")}</button>
      </div>
      <p className="inspecteur-aide">{t("planche.echange.export.note")}</p>
      {gltf && <p className="inspecteur-aide" data-planche-echange-gltf="note">{t("planche.echange.gltf.note", { fabricants: gltf.fabricants, commande: gltf.commande })}</p>}
    </div>
  );
}

export interface DefinitionImage {
  readonly id: string;
  readonly largeur: number;
  readonly hauteur: number;
}

/** Définitions proposées (convention d'écran, pas une donnée de projet) ; « personnalisée » = saisie libre. */
export const DEFINITIONS_IMAGE: readonly DefinitionImage[] = [
  { id: "hd", largeur: 1920, hauteur: 1080 },
  { id: "qhd", largeur: 2560, hauteur: 1440 },
  { id: "4k", largeur: 3840, hauteur: 2160 },
];
/** Plus grand côté accepté (tampon de rendu WebGL courant). */
export const COTE_MAX_IMAGE = 8192;

/** « 3840 × 2160 », « 3840x2160 » → dimensions ; `null` si illisible ou hors bornes. */
export function lireDefinition(s: string): { largeur: number; hauteur: number } | null {
  const m = /^\s*(\d{2,5})\s*[×xX*]\s*(\d{2,5})\s*$/.exec(s);
  if (!m) return null;
  const largeur = Number(m[1]), hauteur = Number(m[2]);
  return largeur >= 16 && hauteur >= 16 && largeur <= COTE_MAX_IMAGE && hauteur <= COTE_MAX_IMAGE ? { largeur, hauteur } : null;
}

const nomDefinition = (d: DefinitionImage) => `${d.largeur} × ${d.hauteur} (${t(`planche.echange.definition.${d.id}` as CleMessage)})`;

export function PanneauNatifImage({
  dernierExport,
  reimport,
  onExporterNatif,
  onImporterNatif,
  largeur,
  hauteur,
  onTaille,
  transparent,
  onTransparent,
  onExporterImage,
  note,
  disponibilite,
  avisTextures,
  avisImage,
}: {
  dernierExport: { readonly date: string; readonly empreinte: string } | null;
  reimport: "conforme" | "refuse" | null;
  onExporterNatif: () => void;
  onImporterNatif: () => void;
  largeur: number;
  hauteur: number;
  onTaille: (largeur: number, hauteur: number) => void;
  transparent: boolean;
  onTransparent: (v: boolean) => void;
  onExporterImage: () => void;
  note: string | null;
  disponibilite: (id: IdCommandeEchange) => Disponibilite;
  /** (F12, lot 6) Relevé des textures avant l'export du fichier .planche (il prévient, il ne bloque rien). */
  avisTextures?: ReactNode;
  /** Vue éclatée : dit, avant l'export, ce que l'image montrera. */
  avisImage?: ReactNode;
}) {
  const [texte, setTexte] = useState(`${largeur} × ${hauteur}`);
  useEffect(() => setTexte(`${largeur} × ${hauteur}`), [largeur, hauteur]);
  const choisie = DEFINITIONS_IMAGE.find((d) => d.largeur === largeur && d.hauteur === hauteur)?.id ?? "personnalisee";
  const valider = () => {
    const d = lireDefinition(texte);
    if (d) onTaille(d.largeur, d.hauteur);
    else setTexte(`${largeur} × ${hauteur}`);
  };
  const c = COMMANDES_ECHANGE.find((x) => x.id === "natif-image")!;
  const d = disponibilite("natif-image");
  return (
    <div className="planche-accrochage planche-echange" data-planche-natif-image title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`}>
      <h4><Pictogramme picto={c.picto} /> {t("planche.echange.natif")}</h4>
      {avisTextures}
      <div className="planche-debit-barre planche-gabarit-barre" role="toolbar" aria-label={t("planche.echange.natif")}>
        <button type="button" className="planche-bouton-principal" onClick={onExporterNatif} data-planche-natif-exporter>{t("planche.echange.natif.exporter")}</button>
        <button type="button" onClick={onImporterNatif} data-planche-natif-importer>{t("planche.echange.natif.importer")}</button>
      </div>
      {dernierExport && (
        <dl className="planche-accrochage-genres" data-planche-natif-resume>
          <div className="planche-accrochage-ligne"><dt>{t("planche.echange.natif.dernier")}</dt><dd>{dernierExport.date}</dd></div>
          <div className="planche-accrochage-ligne"><dt>{t("planche.echange.natif.empreinte")}</dt><dd translate="no" title={dernierExport.empreinte} data-planche-natif-empreinte={dernierExport.empreinte}>{empreinteCourte(dernierExport.empreinte)}</dd></div>
          {reimport && <div className="planche-accrochage-ligne"><dt>{t("planche.echange.natif.reimport")}</dt><dd className={reimport === "conforme" ? "planche-echange-conforme" : "planche-echange-refuse"} data-planche-natif-reimport={reimport}>{t(`planche.echange.natif.${reimport}`)}</dd></div>}
        </dl>
      )}
      {!dernierExport && reimport && (
        <dl className="planche-accrochage-genres">
          <div className="planche-accrochage-ligne"><dt>{t("planche.echange.natif.reimport")}</dt><dd className={reimport === "conforme" ? "planche-echange-conforme" : "planche-echange-refuse"} data-planche-natif-reimport={reimport}>{t(`planche.echange.natif.${reimport}`)}</dd></div>
        </dl>
      )}
      <p className="inspecteur-aide">{t("planche.echange.natif.note")}</p>
      <h4>{t("planche.echange.image")}</h4>
      <label className="planche-accrochage-champ">
        {t("planche.echange.definition")}
        <select
          value={choisie}
          onChange={(e) => {
            const x = DEFINITIONS_IMAGE.find((y) => y.id === e.target.value);
            if (x) onTaille(x.largeur, x.hauteur);
          }}
          onKeyDown={arreter}
          data-planche-image-definition
        >
          {DEFINITIONS_IMAGE.map((x) => (
            <option key={x.id} value={x.id}>{nomDefinition(x)}</option>
          ))}
          <option value="personnalisee" disabled>{t("planche.echange.definition.personnalisee")}</option>
        </select>
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.echange.taille")}
        <input
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            arreter(e);
            if (e.key === "Enter") valider();
          }}
          onBlur={valider}
          data-planche-image-taille
        />
      </label>
      <label className="planche-echange-case">
        <input type="checkbox" checked={transparent} onChange={(e) => onTransparent(e.target.checked)} data-planche-image-transparent />
        {t("planche.echange.transparent")}
      </label>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.echange.image")}>
        {avisImage}
        <button type="button" className="planche-bouton-principal" onClick={onExporterImage} data-planche-image-exporter>{t("planche.echange.image.exporter")}</button>
      </div>
      <p className="inspecteur-aide">{t("planche.echange.image.note")}</p>
      {note && <p className="inspecteur-aide" role="status" data-planche-natif-note>{note}</p>}
    </div>
  );
}

export type PoserSur = "travail" | "sol";

export function PanneauCollerTrace({
  lecture,
  unite,
  onUnite,
  echelle,
  onEchelle,
  poserSur,
  onPoserSur,
  onColler,
  onAnnuler,
  echelleValide,
  fichier = null,
  garderGroupes = true,
  onGarderGroupes,
}: {
  /** (F15, lot 1) Nom du fichier SVG ouvert (avec son extension) ; `null` : contenu collé. */
  fichier?: string | null;
  garderGroupes?: boolean;
  onGarderGroupes?: (x: boolean) => void;
  lecture: LectureColle | null;
  unite: UniteColle | "";
  onUnite: (u: UniteColle | "") => void;
  echelle: string;
  onEchelle: (s: string) => void;
  poserSur: PoserSur;
  onPoserSur: (p: PoserSur) => void;
  onColler: () => void;
  onAnnuler: () => void;
  echelleValide: boolean;
}) {
  if (!lecture) return <p className="inspecteur-aide">{t("planche.echange.coller.vide")}</p>;
  const sommets = lecture.traces.reduce((n, x) => n + x.points.length, 0);
  const { groupes, imbriques } = compterGroupes(lecture);
  const refuses = lecture.refuses > 0 && lecture.genresRefuses?.length ? `${lecture.refuses} (${lecture.genresRefuses.map((g) => t(`planche.echange.svg.refuse.${g}`)).join(", ")})` : String(lecture.refuses);
  return (
    <div className="planche-accrochage planche-echange" data-planche-coller-trace data-planche-coller-fichier={fichier ?? undefined}>
      <h4>{t(fichier !== null ? "planche.echange.svg.contenu" : "planche.echange.coller.contenu")}</h4>
      <dl className="planche-accrochage-genres" data-planche-coller-lecture>
        {fichier !== null && <div className="planche-accrochage-ligne"><dt>{t("planche.echange.svg.fichier")}</dt><dd data-planche-coller-nom-fichier>{fichier}</dd></div>}
        <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.type")}</dt><dd data-planche-coller-type>{t(`planche.echange.coller.type.${lecture.type}`)}</dd></div>
        {groupes > 0 && <div className="planche-accrochage-ligne"><dt>{t("planche.echange.svg.groupes")}</dt><dd data-planche-coller-groupes>{imbriques > 0 ? t(imbriques > 1 ? "planche.echange.svg.groupes.imbriques" : "planche.echange.svg.groupes.imbrique", { n: String(groupes), imbriques: String(imbriques) }) : String(groupes)}</dd></div>}
        <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.traces")}</dt><dd data-planche-coller-traces>{lecture.traces.length}</dd></div>
        <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.sommets")}</dt><dd data-planche-coller-sommets>{sommets}</dd></div>
        <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.approchees")}</dt><dd>{lecture.courbesApprochees}</dd></div>
        {lecture.courbesLibres ? <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.libres")}</dt><dd data-planche-coller-libres>{lecture.courbesLibres}</dd></div> : null}
        <div className="planche-accrochage-ligne"><dt>{t("planche.echange.coller.refuses")}</dt><dd data-planche-coller-refuses>{refuses}</dd></div>
      </dl>
      {groupes > 0 && (
        <>
          <label className="planche-echange-case planche-svg-case">
            <input type="checkbox" checked={garderGroupes} onChange={(e) => onGarderGroupes?.(e.target.checked)} onKeyDown={arreter} data-planche-coller-garder-groupes />
            {t("planche.echange.svg.garder-groupes")}
          </label>
          {garderGroupes && <ArbreGroupesSvg lecture={lecture} fichier={fichier} />}
        </>
      )}
      <label className="planche-accrochage-champ">
        {t("planche.echange.coller.unite")}
        <select value={unite} onChange={(e) => onUnite(e.target.value as UniteColle | "")} onKeyDown={arreter} data-planche-coller-unite>
          <option value="" disabled>{t("planche.echange.coller.choisir")}</option>
          <option value="m">m</option>
          <option value="cm">cm</option>
          <option value="mm">mm</option>
        </select>
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.echange.coller.echelle")}
        <input value={echelle} onChange={(e) => onEchelle(e.target.value)} onKeyDown={arreter} aria-invalid={!echelleValide} data-planche-coller-echelle />
      </label>
      <label className="planche-accrochage-champ">
        {t("planche.echange.coller.poser")}
        <select value={poserSur} onChange={(e) => onPoserSur(e.target.value as PoserSur)} onKeyDown={arreter} data-planche-coller-poser>
          <option value="travail">{t("planche.echange.coller.poser.travail")}</option>
          <option value="sol">{t("planche.echange.coller.poser.sol")}</option>
        </select>
      </label>
      {lecture.unite === null && <p className="planche-echange-avertissement" role="note" data-planche-coller-unite-absente>{t(fichier !== null ? "planche.echange.svg.unite-absente" : "planche.echange.coller.unite-absente")}</p>}
      <div className="planche-debit-barre" role="toolbar" aria-label={t(fichier !== null ? "planche.echange.svg.titre" : "planche.echange.coller.titre")}>
        <button type="button" className="planche-bouton-principal" disabled={unite === "" || !echelleValide} onClick={onColler} data-planche-coller-valider>{t(fichier !== null ? "planche.echange.svg.poser" : "planche.echange.coller.coller")}</button>
        <button type="button" onClick={onAnnuler} data-planche-coller-annuler>{t("planche.echange.annuler")}</button>
      </div>
      <p className="inspecteur-aide">{t(fichier !== null ? "planche.echange.svg.note" : "planche.echange.coller.note")}</p>
    </div>
  );
}

/** (F15, lot 1) Arbre des groupes du SVG qui seront posés : nom et nombre de tracés directs. */
function ArbreGroupesSvg({ lecture, fichier }: { lecture: LectureColle; fichier: string | null }) {
  const groupes = lecture.groupes ?? [];
  const utiles = groupesUtiles(lecture);
  const enfants = (parent: number | null): number[] => groupes.flatMap((g, i) => (g.parent === parent && utiles[i] !== null ? [i] : []));
  const branche = (i: number, niveau: number): ReactNode[] => {
    const sous = enfants(i);
    const n = utiles[i] ?? 0;
    return [
      <li key={i} style={{ paddingLeft: `${niveau * 18}px` }} data-planche-coller-groupe={groupes[i]!.nom}>
        <span className={`planche-svg-fleche${sous.length ? " est-ouverte" : ""}`} aria-hidden="true" />
        <span translate="no">{groupes[i]!.nom}</span>
        {n > 0 && <small> · {t(n > 1 ? "planche.echange.svg.traces" : "planche.echange.svg.trace", { n: String(n) })}</small>}
      </li>,
      ...sous.flatMap((k) => branche(k, niveau + 1)),
    ];
  };
  const decalage = fichier !== null ? 1 : 0;
  return (
    <ul className="planche-svg-groupes" data-planche-coller-arbre>
      {fichier !== null && (
        <li data-planche-coller-groupe-fichier>
          <span className="planche-svg-fleche est-ouverte" aria-hidden="true" />
          <b>{nomGroupeFichier(fichier)}</b> <small>{t("planche.echange.svg.groupe-fichier")}</small>
        </li>
      )}
      {enfants(null).flatMap((i) => branche(i, decalage))}
    </ul>
  );
}
