/** F08.10 : onglet « Assemblages » de la liste de débit. Chaque assemblage est plié par défaut. */
import { type LigneAssemblageBois, champsRequis, tourillonsAPrevoir } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { nomTypeAssemblage, resumeCotes, resumeJeu } from "./panneau-assemblage-bois";
import { texteMm, texteNombre } from "./saisie-assemblage-bois";
import { SectionPliable } from "./section-pliable";

export interface DonneesDebitAssemblages {
  readonly lignes: readonly LigneAssemblageBois[];
  readonly onSelection: (l: LigneAssemblageBois) => void;
  readonly onModifier: (l: LigneAssemblageBois) => void;
  readonly onRetirer: (l: LigneAssemblageBois) => void;
}

export function OngletAssemblages({ donnees, lecture }: { readonly donnees: DonneesDebitAssemblages; readonly lecture: boolean }) {
  const { lignes, onSelection, onModifier, onRetirer } = donnees;
  if (!lignes.length) return <p className="inspecteur-aide" data-planche-debit-vide>{t("planche.assemblageBois.liste.vide")}</p>;
  const tourillons = tourillonsAPrevoir(lignes);
  return (
    <div className="planche-assemblages" data-planche-debit-assemblages>
      {lignes.map((l) => {
        const alerte = l.deplace || l.seules > 0;
        return (
          <SectionPliable key={l.id} nom={l.id} titre={`${l.repere} · ${nomTypeAssemblage(l.type)}${l.nombre > 1 ? ` × ${l.nombre}` : ""}`} alerte={alerte}
            resume={<span>{t("planche.assemblageBois.pieces.resume", { a: l.pieceA, b: l.pieceB || "—" })} · {alerte ? t(l.deplace ? "planche.assemblageBois.liste.deplace" : "planche.assemblageBois.liste.seule") : resumeCotes(l.type, l.parametres)}</span>}>
            <dl>
              {champsRequis(l.type, l.parametres).filter((c) => c.section === "cotes").map((c) => {
                const v = l.parametres[c.cle] as number;
                return [<dt key={`t${c.cle}`}>{t(`planche.assemblageBois.champ.${l.type}.${c.cle}` as CleMessage)}</dt>, <dd key={c.cle}>{c.unite === "longueur" ? `${texteMm(v)} mm` : c.unite === "angle" ? `${texteNombre(v)}°` : v}</dd>];
              })}
              <dt>{t("planche.assemblageBois.jeu")}</dt><dd>{resumeJeu(l.type, l.parametres)}</dd>
              <dt>{t("planche.assemblageBois.liste.usinages")}</dt><dd>{l.usinages.map((u) => t(`planche.assemblageBois.usinage.${u.genre}${u.nombre > 1 ? ".n" : ""}` as CleMessage, { nombre: String(u.nombre) })).join(", ")}</dd>
              <dt>{t("planche.assemblageBois.controles.resistance")}</dt><dd>{t("planche.assemblageBois.non-evalue")}</dd>
            </dl>
            <div className="planche-assemblages-actions">
              <button type="button" className="button-secondary" onClick={() => onSelection(l)} data-assemblage-selectionner={l.id}>{t("planche.assemblageBois.liste.selectionner")}</button>
              <button type="button" className="button-secondary" disabled={lecture || !l.paires.length} onClick={() => onModifier(l)} data-assemblage-modifier={l.id}>{t("planche.assemblageBois.liste.modifier")}</button>
              <button type="button" className="button-secondary" disabled={lecture} onClick={() => onRetirer(l)} data-assemblage-retirer={l.id}>{t("planche.assemblageBois.liste.retirer")}</button>
            </div>
          </SectionPliable>
        );
      })}
      {tourillons.length > 0 && (
        <SectionPliable nom="tourillons-a-prevoir" titre={t("planche.assemblageBois.tourillons")} alerte
          resume={<span>{tourillons.map((x) => t("planche.assemblageBois.tourillons.ligne", { nombre: String(x.nombre), diametre: texteMm(x.diametre), longueur: texteMm(x.longueur) })).join(" · ")}</span>}>
          <p className="inspecteur-aide">{t("planche.assemblageBois.tourillons.aide")}</p>
        </SectionPliable>
      )}
      <p className="inspecteur-aide">{t("planche.assemblageBois.liste.aide")}</p>
    </div>
  );
}
