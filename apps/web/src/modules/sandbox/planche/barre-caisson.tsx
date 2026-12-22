import { entreeOutil, outilParId, type EntreeCatalogueBois, type Materiau } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

export type ModeCasesBois = "egale" | "pourcentages" | "cotes";
export const CHAMPS_CAISSON = ["largeur", "hauteur", "profondeur", "epaisseur", "fondEpaisseur", "fondRecul", "rainure", "assiseHauteur", "assiseRetrait", "assiseEpaisseur", "piedLargeur", "piedProfondeur"] as const;
export type ChampCaisson = typeof CHAMPS_CAISSON[number];
/** Aménagement saisi d'une colonne d'armoire (Skrine, M2) ; genre vide = non choisi, ce qui bloque la pose. */
export type GenreAmenagement = "vide" | "etageres" | "penderie" | "tiroirs";
export interface SaisieAmenagement {
  readonly genre: "" | GenreAmenagement;
  readonly modeCases: ModeCasesBois;
  readonly cases: string;
  readonly penderie: string;
  readonly tiroirs: string;
  readonly jeu: string;
  readonly jeuCoulisse: string;
  readonly profondeurTiroir: string;
}
export const amenagementVide = (): SaisieAmenagement => ({ genre:"", modeCases:"egale", cases:"", penderie:"", tiroirs:"", jeu:"", jeuCoulisse:"", profondeurTiroir:"" });
export type SaisieCaisson = Readonly<Record<ChampCaisson, string>> & {
  /** Armoire : un aménagement par colonne à la place des rangées communes. */
  readonly armoire: boolean;
  readonly amenagements: readonly SaisieAmenagement[];
  /** Hauteur utile minimale saisie : une case plus basse est signalée, jamais corrigée. */
  readonly hauteurUtileMin: string;
  readonly fond: "" | "rapporte" | "rainure";
  readonly assise: "aucune" | "socle" | "pieds";
  readonly modeColonnes: ModeCasesBois;
  readonly modeRangees: ModeCasesBois;
  readonly colonnes: string;
  readonly rangees: string;
  readonly matiere: string;
  readonly matiereSourcee: string;
};
export function saisieCaissonVide(): SaisieCaisson {
  return { largeur:"", hauteur:"", profondeur:"", epaisseur:"", fondEpaisseur:"", fondRecul:"", rainure:"",
    assiseHauteur:"", assiseRetrait:"", assiseEpaisseur:"", piedLargeur:"", piedProfondeur:"", fond:"", assise:"aucune",
    modeColonnes:"egale", modeRangees:"egale", colonnes:"", rangees:"", matiere:"", matiereSourcee:"",
    armoire:false, amenagements:[], hauteurUtileMin:"" };
}

export interface BarreCaissonProps {
  readonly outilId: "caisson" | "boite-en-caisson";
  readonly saisie: SaisieCaisson;
  readonly onSaisie: (s: SaisieCaisson) => void;
  readonly catalogue: readonly EntreeCatalogueBois[] | null;
  readonly matieres: readonly Materiau[];
  readonly lecture: boolean;
  readonly valide: boolean;
  readonly onConfirmer: () => void;
  /** Ouvre le panneau Armoire (aménagement des colonnes). */
  readonly onAmenager?: () => void;
}

const PICTO_AMENAGER = { source:"tabler", nom:"layout-columns", teinte:"objets" } as const;

export function BarreCaisson({ outilId, saisie, onSaisie, catalogue, matieres, lecture, valide, onConfirmer, onAmenager }: BarreCaissonProps) {
  const outil = entreeOutil(outilId);
  // L'armoire est propre à l'outil Caisson : « Boîte en caisson » garde ses rangées, même si la case reste cochée ailleurs.
  const armoire = outilId === "caisson" && saisie.armoire;
  const modifier = <K extends keyof SaisieCaisson>(k: K, v: SaisieCaisson[K]) => onSaisie({ ...saisie, [k]:v });
  const arreter = (e:{ stopPropagation():void }) => e.stopPropagation();
  const champ = (k: ChampCaisson) => <label key={k} className="planche-mur-champ">
    <span>{t(`planche.caisson.champ.${k}`)}</span>
    <input value={saisie[k]} inputMode="decimal" disabled={lecture} onChange={e => modifier(k,e.target.value)} onKeyDown={arreter} data-planche-caisson-champ={k} />
    <span aria-hidden="true">m</span>
  </label>;
  const repartition = (id: "colonnes" | "rangees") => {
    const mode = id === "colonnes" ? "modeColonnes" : "modeRangees";
    return <label key={id} className="planche-mur-champ">
      <span>{t(`planche.caisson.${id}`)}</span>
      <select value={saisie[mode]} disabled={lecture} onChange={e => modifier(mode,e.target.value as ModeCasesBois)} onKeyDown={arreter} data-planche-caisson-repartition={id}>
        {(["egale","pourcentages","cotes"] as const).map(x=><option key={x} value={x}>{t(`planche.caisson.${x}`)}</option>)}
      </select>
      <input aria-label={t(`planche.caisson.${id}`)} value={saisie[id]} disabled={lecture} onChange={e => modifier(id,e.target.value)} onKeyDown={arreter} data-planche-caisson-champ={id} />
    </label>;
  };
  const propres = catalogue?.filter(r=>r.genre === "matiere-panneau") ?? [];
  return <div className="planche-options-outil planche-mur-barre" role="toolbar" data-planche-options data-planche-caisson-barre aria-label={nomOutil(outilParId(outilId)!)}>
    <b className="planche-mur-nom"><Pictogramme picto={outil.pictogramme} /><span>{nomOutil(outilParId(outilId)!)} ({afficherRaccourci(outil.raccourci ?? "")})</span></b>
    {outilId === "caisson" && (["largeur","hauteur","profondeur"] as const).map(champ)}
    {champ("epaisseur")}
    <label className="planche-mur-champ"><span>{t("planche.caisson.matiere")}</span>
      <select value={saisie.matiere} onChange={e=>modifier("matiere",e.target.value)} onKeyDown={arreter} disabled={lecture} data-planche-caisson-matiere>
        <option value="">{t("planche.caisson.non-evalue")}</option>
        {matieres.map(m=><option key={m.id} value={m.id} translate="no">{m.nom}</option>)}
      </select>
    </label>
    <label className="planche-mur-champ"><span>{t("planche.caisson.matiere-sourcee")}</span>
      <select value={saisie.matiereSourcee} onChange={e=>modifier("matiereSourcee",e.target.value)} onKeyDown={arreter} disabled={lecture} data-planche-caisson-catalogue>
        <option value="">{t("planche.caisson.non-evalue")}</option>
        {propres.map(m=><option key={`${m.id}@${m.version}`} value={`${m.id}@${m.version}`} translate="no">{m.nom} · {m.reference} · {m.source} · v{m.version}</option>)}
      </select>
    </label>
    <label className="planche-mur-champ"><span>{t("planche.caisson.fond")}</span>
      <select value={saisie.fond} onChange={e=>modifier("fond",e.target.value as SaisieCaisson["fond"])} onKeyDown={arreter} disabled={lecture} data-planche-caisson-fond>
        <option value="">{t("planche.caisson.non-evalue")}</option>
        <option value="rapporte">{t("planche.caisson.rapporte")}</option>
        <option value="rainure">{t("planche.caisson.rainure")}</option>
      </select>
    </label>
    {saisie.fond && champ("fondEpaisseur")}
    {saisie.fond === "rainure" && (["fondRecul","rainure"] as const).map(champ)}
    {repartition("colonnes")}{!armoire && repartition("rangees")}
    {outilId === "caisson" && <label className="planche-mur-champ"><input type="checkbox" checked={saisie.armoire} disabled={lecture} onChange={e=>{ modifier("armoire",e.target.checked); if (e.target.checked) onAmenager?.(); }} onKeyDown={arreter} data-planche-caisson-armoire /><span>{t("planche.armoire.bascule")}</span></label>}
    {armoire && onAmenager && <button type="button" onClick={onAmenager} data-planche-caisson-amenager><Pictogramme picto={PICTO_AMENAGER} /> {t("planche.armoire.amenager")}</button>}
    <label className="planche-mur-champ"><span>{t("planche.caisson.assise")}</span>
      <select value={saisie.assise} onChange={e=>modifier("assise",e.target.value as SaisieCaisson["assise"])} onKeyDown={arreter} disabled={lecture}>
        {(["aucune","socle","pieds"] as const).map(x=><option key={x} value={x}>{t(`planche.caisson.${x}`)}</option>)}
      </select>
    </label>
    {saisie.assise !== "aucune" && (["assiseHauteur","assiseRetrait"] as const).map(champ)}
    {saisie.assise === "socle" && champ("assiseEpaisseur")}
    {saisie.assise === "pieds" && (["piedLargeur","piedProfondeur"] as const).map(champ)}
    <button type="button" onClick={onConfirmer} disabled={lecture || !valide} data-planche-caisson-confirmer>{t("planche.caisson.confirmer")}</button>
  </div>;
}
