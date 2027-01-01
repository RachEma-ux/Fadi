/**
 * Panneau de l'étape 7a du lot C4 (cas 4 du catalogue des extensions : D10-F14-038, D10-F14-036, D10-F23a-012 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-7a-fabricants.png`) : « Formats des fabricants ». Fichier lu
 * (glTF, GLB, 3MF, COLLADA, 3DS, PLY ; FBX, 3DM et USD refusés avec leur motif), unité et axe vertical confirmés,
 * dimensions, matières et maillages répétés ; pose en objets du dessin ou en référence contrôlée (relevé au capteur).
 */
import type { AxeHaut } from "@parcours/sandbox-planche-model";
import type { ReactElement } from "react";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_FABRICANT, type Disponibilite, type IdCommandeFabricant } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

/** Unités proposées (mètres par unité). */
export const UNITES_FABRICANT: readonly { readonly id: string; readonly metres: number }[] = [
  { id: "m", metres: 1 },
  { id: "cm", metres: 0.01 },
  { id: "mm", metres: 0.001 },
  { id: "in", metres: 0.0254 },
  { id: "ft", metres: 0.3048 },
];

export interface ResumeFabricant {
  readonly nom: string;
  readonly format: string;
  readonly objets: number;
  readonly triangles: number;
  readonly matieres: number;
  readonly repetes: number;
  /** Dimensions affichées (texte déjà formaté, mètres). */
  readonly dimensions: string;
  readonly uniteLue: boolean;
  readonly axeLu: boolean;
  readonly omis: readonly string[];
  readonly gltf?: { readonly compagnons: readonly string[]; readonly images: number; readonly normales: boolean; readonly draco: number; readonly meshopt: number; readonly gardees: number; readonly poids: string; readonly limite: string };
}

export interface ApercuStepFabricant {
  readonly uniteSource: string;
  readonly uniteConfirmee: boolean;
  readonly onConfirmation: (confirmee: boolean) => void;
  readonly chemins: readonly (readonly string[])[];
  readonly ignores: readonly { readonly chemin: readonly string[]; readonly motif: string }[];
}

const MOTIFS_STEP = {
  "sans-geometrie": "planche.fabricant.step.ignore.sans-geometrie",
  "sans-solide": "planche.fabricant.step.ignore.sans-solide",
  "solide-non-lu": "planche.fabricant.step.ignore.solide-non-lu",
  "solide-invalide": "planche.fabricant.step.ignore.solide-invalide",
  "maillage-invalide": "planche.fabricant.step.ignore.maillage-invalide",
  "assemblage-invalide": "planche.fabricant.step.ignore.assemblage-invalide",
} as const;

type BrancheStep = {
  readonly nom: string;
  readonly enfants: BrancheStep[];
  readonly branches: Map<string, BrancheStep>;
  readonly chemin?: readonly string[];
};

function ArbreStep({ chemins }: { chemins: ApercuStepFabricant["chemins"] }) {
  const racine: BrancheStep = { nom: "", enfants: [], branches: new Map() };
  for (const chemin of chemins) {
    let parent = racine;
    const elements = chemin.length ? chemin : [""];
    for (const [i, nom] of elements.entries()) {
      if (i === elements.length - 1) {
        parent.enfants.push({ nom, chemin, enfants: [], branches: new Map() });
      } else {
        let branche = nom.trim() ? parent.branches.get(nom) : undefined;
        if (!branche) {
          branche = { nom, enfants: [], branches: new Map() };
          if (nom.trim()) parent.branches.set(nom, branche);
          parent.enfants.push(branche);
        }
        parent = branche;
      }
    }
  }
  const listes = (branches: readonly BrancheStep[]): ReactElement[] => branches.map((b, i) => (
    <li key={i} data-planche-fabricant-step-chemin={b.chemin?.join(" / ")}>
      {b.nom.trim() ? b.nom : t("planche.fabricant.step.nom-absent")}
      {b.enfants.length > 0 && <ul>{listes(b.enfants)}</ul>}
    </li>
  ));
  return <ul data-planche-fabricant-step-assemblage>{listes(racine.enfants)}</ul>;
}

function ApercuStep({ uniteSource, uniteConfirmee, onConfirmation, chemins, ignores }: ApercuStepFabricant) {
  return (
    <section data-planche-fabricant-step>
      <p>{t("planche.fabricant.step.unite-source", { unite: uniteSource })}</p>
      <label className="planche-echange-case">
        <input type="checkbox" checked={uniteConfirmee} onKeyDown={arreter} onChange={(e) => onConfirmation(e.target.checked)} data-planche-fabricant-step-confirmer />
        {t("planche.fabricant.step.confirmer-unite")}
      </label>
      <h4>{t("planche.fabricant.step.assemblage")}</h4>
      <ArbreStep chemins={chemins} />
      {ignores.length > 0 && (
        <>
          <h4>{t("planche.fabricant.step.ignores")}</h4>
          <ul>
            {ignores.map(({ chemin, motif }, i) => {
              const cle = Object.hasOwn(MOTIFS_STEP, motif) ? MOTIFS_STEP[motif as keyof typeof MOTIFS_STEP] : "planche.fabricant.step.ignore.inconnu";
              const nomAbsent = t("planche.fabricant.step.nom-absent");
              const affiche = chemin.map((nom) => nom.trim() ? nom : nomAbsent).join(" / ") || nomAbsent;
              return <li key={i} data-planche-fabricant-step-ignore><span>{affiche}</span> <span>{t(cle)}</span></li>;
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function Bouton({ id, executer, disponibilite, principal = false }: { id: IdCommandeFabricant; executer: (id: IdCommandeFabricant) => void; disponibilite: (id: IdCommandeFabricant) => Disponibilite; principal?: boolean }) {
  const c = COMMANDES_FABRICANT.find((x) => x.id === id)!;
  const d = disponibilite(id);
  return (
    <button type="button" className={principal ? "est-principal" : undefined} disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(id)} data-planche-commande={id}>
      <Pictogramme picto={c.picto} /> {t(c.court)} ({afficherRaccourci(c.raccourci)})
    </button>
  );
}

/** F15, lot 2 : réglages et bilan de « Alléger à l'import » (textes déjà formatés). */
export interface AllegerFabricant {
  readonly coche: boolean;
  /** Part des faces gardée, en % (5 à 100). */
  readonly part: number;
  /** Écart admis saisi, en mm (texte). */
  readonly ecart: string;
  readonly ecartValide: boolean;
  /** Bilan calculé pour ces réglages, ou `null` pendant le calcul. */
  readonly bilan: { readonly triangles: string; readonly ecart: string; readonly vives: string } | null;
  readonly calcul: boolean;
  /** Commande de réduction d'un objet posé (pour la note). */
  readonly reduire: string;
}

export function PanneauFabricant({
  lu,
  unite,
  onUnite,
  uniteAChoisir,
  axe,
  onAxe,
  axeAChoisir,
  executer,
  disponibilite,
  onChoisirFichier,
  onChoisirDossier,
  erreur,
  note,
  progression,
  annulerLecture,
  step,
  lectureStep,
  alleger,
  onAlleger,
}: {
  lu: ResumeFabricant | null;
  unite: number;
  onUnite: (metres: number) => void;
  uniteAChoisir?: boolean;
  axe: AxeHaut;
  onAxe: (a: AxeHaut) => void;
  axeAChoisir?: boolean;
  executer: (id: IdCommandeFabricant) => void;
  disponibilite: (id: IdCommandeFabricant) => Disponibilite;
  onChoisirFichier: () => void;
  onChoisirDossier?: () => void;
  erreur: string | null;
  note: string | null;
  progression: string | null;
  annulerLecture?: () => void;
  step?: ApercuStepFabricant;
  lectureStep?: boolean;
  alleger?: AllegerFabricant;
  onAlleger?: (x: { coche?: boolean; part?: number; ecart?: string }) => void;
}) {
  return (
    <div className="planche-controle planche-fonds planche-ifc" data-planche-fabricant={lu ? lu.objets : ""}>
      <p className="inspecteur-aide" data-planche-fabricant-lu>{lu ? t(lu.objets === 1 ? "planche.fabricant.lu.un" : "planche.fabricant.lu", { nom: lu.nom, format: lu.format, objets: String(lu.objets), triangles: lu.triangles.toLocaleString("fr-CH") }) : t("planche.fabricant.aucun")}</p>
      <div className="planche-debit-barre">
        <button type="button" onClick={onChoisirFichier} data-planche-fabricant-choisir>
          {t("planche.fabricant.lot.choisir")}
        </button>
        {onChoisirDossier && <button type="button" onClick={onChoisirDossier}>{t("planche.fabricant.lot.dossier")}</button>}
      </div>
      <p className="inspecteur-aide">{t("planche.fabricant.formats")}</p>
      {lu?.gltf && <section data-planche-fabricant-lot>
        {lu.gltf.compagnons.length > 0 && <><h4>{t("planche.fabricant.lot.compagnons")}</h4><ul>{lu.gltf.compagnons.map((nom) => <li key={nom} translate="no">{nom}</li>)}</ul></>}
        {lu.gltf.draco > 0 && <p data-planche-fabricant-draco>{t("planche.fabricant.lot.draco", {n: String(lu.gltf.draco)})}</p>}
        {lu.gltf.meshopt > 0 && <p data-planche-fabricant-meshopt>{t("planche.fabricant.lot.meshopt", {n: String(lu.gltf.meshopt)})}</p>}
        <p data-planche-fabricant-poids>{t("planche.fabricant.lot.poids", { poids: lu.gltf.poids, limite: lu.gltf.limite })}</p>
        <p data-planche-fabricant-garde>{t("planche.fabricant.lot.garde")}{lu.gltf.images > 0 && ` ${t("planche.fabricant.lot.images", { n: String(lu.gltf.gardees), total: String(lu.gltf.images) })}`}</p>
        {lu.gltf.normales && <p>{t("planche.fabricant.lot.normales")}</p>}
      </section>}
      {annulerLecture && (lectureStep
        ? <button type="button" onClick={annulerLecture} data-planche-fabricant-step-annuler>{t("planche.fabricant.step.annuler")}</button>
        : <button type="button" onClick={annulerLecture} data-planche-fbx-annuler>{t("planche.fabricant.fbx.annuler")}</button>)}
      {lu?.format==="FBX" && <p className="inspecteur-aide">{t("planche.fabricant.fbx.textures")}</p>}
      {lu && (
        <>
          {step ? <ApercuStep {...step} /> : <div className="planche-ifc-coches">
            <label>
              {t("planche.fabricant.unite")}{" "}
              <select value={uniteAChoisir ? "" : String(unite)} onKeyDown={arreter} onChange={(e) => onUnite(Number(e.target.value))} data-planche-fabricant-unite>
                {uniteAChoisir && <option value="" disabled>{t("planche.fabricant.fbx.choisir-unite")}</option>}
                {!uniteAChoisir && !UNITES_FABRICANT.some(u=>u.metres===unite) && <option value={String(unite)}>{unite} m</option>}
                {UNITES_FABRICANT.map((u) => (
                  <option key={u.id} value={String(u.metres)}>
                    {t(`planche.fabricant.unite.${u.id}` as "planche.fabricant.unite.m")}
                  </option>
                ))}
              </select>
            </label>
            <small>{t(lu.uniteLue ? "planche.fabricant.unite.lue" : "planche.fabricant.unite.declaree")}</small>
            <span>{t("planche.fabricant.axe")}</span>
            <label>
              <input type="radio" name="planche-fabricant-axe" checked={!axeAChoisir && axe === "z"} onKeyDown={arreter} onChange={() => onAxe("z")} data-planche-fabricant-axe="z" /> {t("planche.fabricant.axe.z")}
            </label>
            <label>
              <input type="radio" name="planche-fabricant-axe" checked={!axeAChoisir && axe === "y"} onKeyDown={arreter} onChange={() => onAxe("y")} data-planche-fabricant-axe="y" /> {t("planche.fabricant.axe.y")}
            </label>
            <small>{t(lu.axeLu ? "planche.fabricant.axe.lu" : "planche.fabricant.axe.declare")}</small>
            {(uniteAChoisir || axeAChoisir) && <p role="status">{t("planche.fabricant.fbx.parametres")}</p>}
          </div>}
          <dl className="planche-dxf-calques">
            <div>
              <dt>{t("planche.fabricant.dimensions")}</dt>
              <dd data-planche-fabricant-dimensions>{lu.dimensions}</dd>
            </div>
            <div>
              <dt>{t("planche.fabricant.matieres")}</dt>
              <dd data-planche-fabricant-matieres>{lu.matieres}</dd>
            </div>
            <div>
              <dt>{t("planche.fabricant.repetes")}</dt>
              <dd data-planche-fabricant-repetes>{lu.repetes}</dd>
            </div>
          </dl>
          {!step && alleger && onAlleger && (
            <div className="planche-alleger" data-planche-alleger={alleger.coche ? "1" : "0"}>
              <label className="planche-echange-case planche-alleger-case">
                <input type="checkbox" checked={alleger.coche} onKeyDown={arreter} onChange={(e) => onAlleger({ coche: e.target.checked })} data-planche-alleger-case />
                {t("planche.fabricant.alleger")}
              </label>
              {alleger.coche ? (
                <>
                  <label className="planche-alleger-ligne">
                    {t("planche.fabricant.alleger.garder")}
                    <input type="range" min={5} max={100} step={5} value={alleger.part} onKeyDown={arreter} onChange={(e) => onAlleger({ part: Number(e.target.value) })} data-planche-alleger-part />
                    <b>{alleger.part} %</b> {t("planche.fabricant.alleger.des-faces")}
                  </label>
                  <label className="planche-alleger-ligne">
                    {t("planche.fabricant.alleger.ecart")}
                    <input type="text" inputMode="decimal" size={5} value={alleger.ecart} aria-invalid={!alleger.ecartValide} onKeyDown={arreter} onChange={(e) => onAlleger({ ecart: e.target.value })} data-planche-alleger-ecart />
                    mm
                  </label>
                  {alleger.calcul && <p className="inspecteur-aide" data-planche-alleger-calcul>{t("planche.fabricant.alleger.calcul")}</p>}
                  {alleger.bilan && (
                    <dl className="planche-dxf-calques" data-planche-alleger-bilan>
                      <div>
                        <dt>{t("planche.fabricant.alleger.triangles")}</dt>
                        <dd data-planche-alleger-triangles>{alleger.bilan.triangles}</dd>
                      </div>
                      <div>
                        <dt>{t("planche.fabricant.alleger.ecart-mesure")}</dt>
                        <dd data-planche-alleger-ecart-mesure>{alleger.bilan.ecart}</dd>
                      </div>
                      <div>
                        <dt>{t("planche.fabricant.alleger.vives")}</dt>
                        <dd data-planche-alleger-vives>{alleger.bilan.vives}</dd>
                      </div>
                    </dl>
                  )}
                  <p className="inspecteur-aide">{t("planche.fabricant.alleger.note", { commande: alleger.reduire })}</p>
                </>
              ) : (
                <p className="inspecteur-aide" data-planche-alleger-aide>{t("planche.fabricant.alleger.aide", { triangles: lu.triangles.toLocaleString("fr-CH") })}</p>
              )}
            </div>
          )}
          {lu.omis.length > 0 && <p className="inspecteur-aide" data-planche-fabricant-omis>{t("planche.fabricant.omis", { liste: lu.omis.join(", ") })}</p>}
          <p className="inspecteur-aide">{t("planche.fabricant.aide")}</p>
        </>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.fabricant.barre")}>
        {!step && !lectureStep && <Bouton id="importer-fabricant" executer={executer} disponibilite={disponibilite} principal />}
        <Bouton id="poser-releve" executer={executer} disponibilite={disponibilite} principal={step !== undefined} />
      </div>
      {progression && <p className="inspecteur-aide" data-planche-fabricant-progression>{progression}</p>}
      {erreur && <p className="planche-message" role="alert" data-planche-fabricant-erreur>{erreur}</p>}
      {note && <p className="inspecteur-aide" data-planche-fabricant-note>{note}</p>}
    </div>
  );
}
