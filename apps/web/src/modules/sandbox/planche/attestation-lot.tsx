/** Attestation de surfaces du lot d'échange : catégorie choisie et texte cité de sa règle. Le PDF est composé par le modèle. */
import { useEffect, useState } from "react";
import { TEXTE_CITE_MAX, type ReleveAttestation } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { SectionPliable } from "./section-pliable";
import "./planche-c3-consultation.css";

/** « 3 locaux, 1 non évalué », ou ce qui manque pour attester. */
export function detailLotAttestation(releve: ReleveAttestation | null, categories: number): string {
  if (!releve) return t(categories ? "planche.attestation.a-choisir" : "planche.attestation.sans-regle");
  const n = releve.lignes.length, manque = releve.nonEvalues;
  return [t(n > 1 ? "planche.attestation.locaux" : "planche.attestation.local", { n: String(n) }),
    ...(manque ? [t(manque > 1 ? "planche.attestation.non-evalues" : "planche.attestation.non-evalue", { n: String(manque) })] : [])].join(", ");
}

function TexteCite({ source, texte, lecture, citer }: { source: string; texte: string; lecture: boolean; citer: (texte: string) => void }) {
  const [saisi, saisir] = useState(texte);
  useEffect(() => saisir(texte), [texte]);
  return <>
    <p>{t("planche.attestation.source")} : <span translate="no">{source}</span></p>
    <label>{t("planche.attestation.texte")}
      <textarea rows={3} maxLength={TEXTE_CITE_MAX} value={saisi} readOnly={lecture} translate="no" data-attestation-texte
        onChange={(e) => saisir(e.target.value)} onBlur={() => { if (!lecture && saisi.trim() !== texte) citer(saisi); }} />
    </label>
  </>;
}

export function AttestationLot({ categories, categorie, choisir, releve, lecture, citer }: {
  categories: readonly string[]; categorie: string; choisir: (c: string) => void; releve: ReleveAttestation | null; lecture: boolean;
  citer: (categorie: string, source: string, texte: string) => void;
}) {
  const manque = releve?.nonEvalues ?? 0;
  return <div className="c3-dossier c3-attestation" data-attestation-lot onKeyDown={(e) => e.stopPropagation()}>
    <SectionPliable nom="attestation-surfaces" titre={t("planche.lot.sortie.surfaces")} alerte={manque > 0}
      resume={manque ? <span className="est-texte">{t(manque > 1 ? "planche.attestation.partiel" : "planche.attestation.partiel-un", { n: String(manque) })}</span> : detailLotAttestation(releve, categories.length)}>
      {categories.length ? <label>{t("planche.attestation.categorie")}
        <select value={categorie} onChange={(e) => choisir(e.target.value)} data-attestation-categorie>
          <option value="">{t("planche.attestation.choisir")}</option>
          {categories.map((c) => <option key={c} value={c} translate="no">{c}</option>)}
        </select>
      </label> : <p>{t("planche.attestation.regles")}</p>}
      {releve?.sources.map((s) => <TexteCite key={`${releve.categorie}\n${s.source}`} source={s.source} texte={s.textes.join("\n")} lecture={lecture} citer={(x) => citer(releve.categorie, s.source, x)} />)}
      <p className="inspecteur-aide">{t("planche.attestation.note")}</p>
    </SectionPliable>
  </div>;
}
