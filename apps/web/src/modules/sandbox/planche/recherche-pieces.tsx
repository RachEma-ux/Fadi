import { NOM_LOCAL_MAX, trouverPieces, type DetectionPieces, type Id, type Modele, type Niveau, type Vec3 } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { t } from "../messages";

export interface ChoixPiece {
  readonly id: string;
  readonly nom: string;
}
export interface ApercuPieces {
  readonly gardes: readonly (readonly Vec3[])[];
  readonly ecartes: readonly (readonly Vec3[])[];
  readonly alertes: readonly Vec3[];
}
interface Recherche {
  readonly modele: Modele;
  readonly niveau: Id;
  readonly bilan: DetectionPieces;
  readonly gardes: ReadonlySet<string>;
  readonly noms: Readonly<Record<string, string>>;
}
interface Props {
  readonly modele: Modele;
  readonly niveaux: readonly Niveau[];
  readonly niveauInitial: Id | null;
  readonly lecture: boolean;
  readonly onApercu: (r: ApercuPieces | null) => void;
  readonly onCreer: (niveau: Id, choix: readonly ChoixPiece[]) => boolean;
}
const afficher = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

export function RecherchePieces({ modele, niveaux, niveauInitial, lecture, onApercu, onCreer }: Props) {
  const [recherche, setRecherche] = useState<Recherche | null>(null);
  const niveauParDefaut = niveaux.some(n => n.id === niveauInitial) ? niveauInitial : niveaux[0]?.id ?? null;
  const demarrer = (niveau: Id) => {
    const bilan = trouverPieces(modele, niveau);
    setRecherche({ modele, niveau, bilan, gardes: new Set(bilan.pieces.map(p => p.id)), noms: {} });
  };
  const r = !lecture && recherche?.modele === modele ? recherche : null;
  useEffect(() => {
    if (recherche && (!r || !niveaux.some(n => n.id === r.niveau))) setRecherche(null);
  }, [recherche, r, niveaux]);
  const bilan = r?.bilan, gardes = r?.gardes;
  useEffect(() => {
    if (!bilan || !gardes) return;
    onApercu({
      gardes: bilan.pieces.filter(p => gardes.has(p.id)).map(p => p.contour),
      ecartes: bilan.pieces.filter(p => !gardes.has(p.id)).map(p => p.contour),
      alertes: [...bilan.ouvertures, ...bilan.ecarts],
    });
    return () => onApercu(null);
  }, [bilan, gardes, onApercu]);
  const positions = (pts: readonly Vec3[]) => pts.map(p => `(${afficher(p.x)} ; ${afficher(p.y)})`).join(", ");
  const choix = r?.bilan.pieces.filter(p => r.gardes.has(p.id)).map(p => ({ id: p.id, nom: r.noms[p.id]?.trim() ?? "" })) ?? [];

  return <section data-planche-recherche-pieces>
    <button type="button" className="est-principal" data-planche-trouver-pieces
      title={niveauParDefaut ? undefined : t("planche.locaux.detection.sans-niveau")}
      disabled={lecture || !niveauParDefaut} onClick={() => niveauParDefaut && demarrer(niveauParDefaut)}>
      {t("planche.locaux.detection.trouver")}
    </button>
    {r && <div className="planche-debit-reglages" data-planche-apercu-pieces>
      <label className="planche-debit-champ">
        <span>{t("planche.locaux.colonne.niveau")}</span>
        <select data-planche-detection-niveau value={r.niveau} onChange={e => demarrer(e.target.value)}>
          {niveaux.map(n => <option value={n.id} key={n.id}>{n.nom}</option>)}
        </select>
      </label>
      <p role="status" data-planche-detection-bilan={r.bilan.pieces.length}>
        {t(r.bilan.limite ? "planche.locaux.detection.limite" : r.bilan.pieces.length ? "planche.locaux.detection.bilan" : "planche.locaux.detection.aucune",
          { nombre: String(r.bilan.pieces.length) })}
      </p>
      {!!r.bilan.ouvertures.length && <p data-planche-detection-ouvert={r.bilan.ouvertures.length}>{t("planche.locaux.detection.ouvert", { points: positions(r.bilan.ouvertures) })}</p>}
      {!!r.bilan.ecarts.length && <p data-planche-detection-ecart={r.bilan.ecarts.length}>{t("planche.locaux.detection.ecart", { points: positions(r.bilan.ecarts) })}</p>}
      <ol>
        {r.bilan.pieces.map((piece, i) => <li key={piece.id} data-planche-piece-detectee={i + 1} data-planche-piece-surface={piece.surface}>
          <label>
            <input type="checkbox" checked={r.gardes.has(piece.id)} onChange={e => {
              const gardes = new Set(r.gardes);
              if (e.target.checked) gardes.add(piece.id); else gardes.delete(piece.id);
              setRecherche({ ...r, gardes });
            }} />
            {t("planche.locaux.detection.garder", { numero: String(i + 1), surface: afficher(piece.surface) })}
          </label>
          {r.gardes.has(piece.id) && <label className="planche-debit-champ">
            <span>{t("planche.locaux.champ.nom")}</span>
            <input data-planche-detection-nom value={r.noms[piece.id] ?? ""} required maxLength={NOM_LOCAL_MAX}
              onChange={e => setRecherche({ ...r, noms: { ...r.noms, [piece.id]: e.target.value } })} />
          </label>}
        </li>)}
      </ol>
      <div className="planche-debit-barre">
        <button type="button" data-planche-detection-valider disabled={!choix.length || choix.some(p => !p.nom)} onClick={() => {
          if (onCreer(r.niveau, choix)) setRecherche(null);
        }}>{t("planche.locaux.detection.creer")}</button>
        <button type="button" data-planche-detection-annuler onClick={() => setRecherche(null)}>{t("planche.locaux.detection.annuler")}</button>
      </div>
    </div>}
  </section>;
}
