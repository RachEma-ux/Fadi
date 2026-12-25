/** Ajouter des pièces existantes à un assemblage (O63) : `assemblage.rattacher`, un seul pas d'annulation. */
import { useState } from "react";
import { liaisonsDe, piecesDe, raisonVerrou, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque } from "@parcours/atelier-model";
import { LOCALE } from "../../../../../lib/i18n";
import { Icon } from "../../../../../components/Icon";
import { essayer, nomObjet, texteMorceau } from "./modele";
import { Alerte, SectionModifiable, type Envoyer } from "./ModifierObjet";

type Piece = Occurrence<"piece-mecanique">;
/** Le nom n'est jamais traduit : ses guillemets suivent donc la langue ici. */
const nomEntre = (o: OccurrenceQuelconque) => { const nom = texteMorceau(nomObjet(o)); return LOCALE.startsWith("en") ? `“${nom}”` : `«\u00a0${nom}\u00a0»`; };

export interface PieceDisponible { piece: Piece; assemblage: Occurrence<"assemblage"> | null; liaisons: number; verrouillee: boolean }
/** Pièces du projet qui ne sont pas dans cet assemblage, avec l'assemblage et les liaisons qu'elles ont déjà. */
export function piecesDisponibles(etat: ModeleAtelier, assemblageId: string): PieceDisponible[] {
  return (Object.values(etat.objets) as OccurrenceQuelconque[])
    .filter((x): x is Piece => x.classe === "piece-mecanique" && x.params.assemblageId !== assemblageId)
    .map((piece) => {
      const asm = piece.params.assemblageId ? etat.objets[piece.params.assemblageId] : undefined;
      return {
        piece, assemblage: asm?.classe === "assemblage" ? asm : null,
        liaisons: Object.values(etat.objets).filter((l) => l.classe === "liaison" && (l.params.a === piece.id || l.params.b === piece.id)).length,
        verrouillee: !!raisonVerrou(etat, piece) || !!(piece.calqueId && etat.calques[piece.calqueId]?.verrouille),
      };
    })
    .sort((a, b) => a.piece.params.nom.localeCompare(b.piece.params.nom, "fr", { numeric: true }) || (a.piece.id < b.piece.id ? -1 : 1));
}
/** Pièces choisies qui laissent derrière elles une liaison avec une pièce qui ne les suit pas. */
export function departs(etat: ModeleAtelier, disponibles: readonly PieceDisponible[], choix: ReadonlySet<string>): { d: PieceDisponible; rompues: number }[] {
  return disponibles.filter((d) => d.assemblage && choix.has(d.piece.id)).map((d) => ({
    d, rompues: Object.values(etat.objets).filter((l) => l.classe === "liaison" && (l.params.a === d.piece.id || l.params.b === d.piece.id) && !(choix.has(l.params.a) && choix.has(l.params.b))).length,
  }));
}

export function AjouterPieces({ o, etat, desactive, onCommandes }: { o: Occurrence<"assemblage">; etat: ModeleAtelier; desactive: boolean; onCommandes: Envoyer }) {
  const [coches, setCoches] = useState<ReadonlySet<string>>(new Set());
  const [envoi, setEnvoi] = useState(false);
  const disponibles = piecesDisponibles(etat, o.id);
  // Une pièce rattachée, supprimée ou verrouillée entre-temps quitte le choix.
  const choix = new Set(disponibles.filter((d) => coches.has(d.piece.id) && !d.verrouillee).map((d) => d.piece.id));
  const commandes = [{ type: "assemblage.rattacher", params: { id: o.id, pieces: [...choix] } }];
  const essai = choix.size ? essayer(etat, o.id, commandes) : null;
  const basculer = (id: string) => setCoches((avant) => { const s = new Set(avant); if (!s.delete(id)) s.add(id); return s; });
  const ajouter = async () => {
    if (!choix.size || essai?.refus || desactive || envoi) return;
    setEnvoi(true);
    try { if ((await onCommandes(commandes, `Ajouter des pièces à ${o.params.nom}`, [o.id, ...choix])) !== "refuse") setCoches(new Set()); } finally { setEnvoi(false); }
  };
  const n = piecesDe(etat, o.id).length, l = liaisonsDe(etat, o.id).length;
  return (
    <div className="modifier-objet" data-ajouter-pieces data-pieces={n} data-liaisons={l}>
      <SectionModifiable id="pieces" titre="Ajouter des pièces existantes" icone="studio-solid-link" resume={[disponibles.length === 0 ? "aucune pièce disponible" : disponibles.length === 1 ? "1 pièce disponible" : `${disponibles.length} pièces disponibles`]} modifiee={choix.size > 0}>
        {disponibles.length === 0 && <p className="modif-aide">Toutes les pièces du projet sont déjà dans cet assemblage.</p>}
        <ul className="modif-liste">
          {disponibles.map((d) => (
            <li key={d.piece.id}>
              <label className="modif-coche">
                <input type="checkbox" checked={choix.has(d.piece.id)} disabled={desactive || envoi || d.verrouillee} data-piece={d.piece.id} onChange={() => basculer(d.piece.id)} />
                <span>
                  <span translate="no">{d.piece.params.nom}</span>
                  <small className="modif-aide">{d.verrouillee ? <span>Verrouillée</span> : d.assemblage ? <><span>Dans</span> <span translate="no">{nomEntre(d.assemblage)}</span><span>{d.liaisons === 0 ? "" : d.liaisons === 1 ? ", 1 liaison" : `, ${d.liaisons} liaisons`}</span></> : <span>Sans assemblage</span>}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {essai?.refus && <p className="modif-refus" data-refus-modele><Icon name="alerte" size={15} /><span>{essai.refus}</span></p>}
        {disponibles.length > 0 && (
          <button type="button" className="est-principal modif-large" data-rattacher disabled={!choix.size || !!essai?.refus || desactive || envoi} onClick={() => void ajouter()}>
            <Icon name="plus" size={16} />{choix.size === 0 ? "Choisissez des pièces" : choix.size === 1 ? "Ajouter 1 pièce" : `Ajouter ${choix.size} pièces`}
          </button>
        )}
      </SectionModifiable>
      {departs(etat, disponibles, choix).map(({ d, rompues }) => (
        <Alerte key={d.piece.id} titre="Une pièce change d'assemblage" attribut="depart">
          <p><span translate="no">{nomEntre(d.piece)}</span> <span>quitte l'assemblage</span> <span translate="no">{nomEntre(d.assemblage!)}</span>.</p>
          <p>{rompues === 0 ? "Elle reste à la même place." : rompues === 1 ? "1 liaison sera à réparer. La pièce reste à la même place." : `${rompues} liaisons seront à réparer. La pièce reste à la même place.`}</p>
        </Alerte>
      ))}
    </div>
  );
}
