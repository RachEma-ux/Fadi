/**
 * Formulaire métier d'une étape (BIZ_SCHEMAS du prototype) : champs typés,
 * sauvegarde au `blur`/`change` comme le prototype sauvegarde au `change`,
 * indicateurs calculés (14 finance, 17 score), panneau de décision (19).
 * Les calculs viennent de `@parcours/domain-model` — mêmes fonctions que
 * le serveur.
 */
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { DECISION_CHOICES, financeKpis, scoreKpis } from "@parcours/domain-model";
import type { ParcoursFieldValue, ParcoursFormField, ParcoursStep } from "../../lib/api";
import { NOMBRES } from "../../lib/i18n";
import { AvisChamp, lienAvis, useMotifRefus } from "../../lib/avis-champ";
import { avisEcart } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";
import { SectionPliable } from "../../components/SectionPliable";

const nf = new Intl.NumberFormat(NOMBRES);

export function toInputValue(v: ParcoursFieldValue | undefined): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

/**
 * Lecture d'un nombre saisi (lot Design L3, arbitrage 11) : virgule ou point décimal, espaces de milliers tolérées.
 * Toute autre saisie (« 1e », « abc », « 12,5,3 ») est refusée : `null`, jamais une valeur devinée. Le signe est libre :
 * aucune règle métier nouvelle (« -3 » reste accepté, comme avant).
 */
export function lireNombre(saisie: string): number | null {
  const s = saisie.replace(/[\s\u00a0\u202f]/g, "");
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const MESSAGE_NOMBRE = "Nombre attendu, par exemple 12,5. La valeur enregistrée n'a pas changé.";
const MESSAGE_DATE = "Date incomplète ou invalide. La valeur enregistrée n'a pas changé.";

/** Envoi d'un champ : fondé sur `baseline` (la valeur lue), rend la valeur enregistrée telle que le champ l'affiche. */
export type EnvoyerChamp = (key: string, value: ParcoursFieldValue, baseline: ParcoursFieldValue) => Promise<string>;

function Field({
  field,
  value,
  cle,
  onEnvoyer,
  lectureSeule,
  signaler,
}: {
  field: ParcoursFormField;
  value: ParcoursFieldValue | undefined;
  /** Identité du champ dans tout le compte (projet, étape, champ) : sa saisie non enregistrée est retrouvée au retour sur l'étape. */
  cle: string;
  onEnvoyer: EnvoyerChamp;
  lectureSeule: boolean;
  /** Le champ porte une erreur (saisie refusée ou envoi sans réponse) : le résumé de la section pliée la dit. */
  signaler: (key: string, erreur: boolean) => void;
}) {
  // La réponse du serveur ne remplace jamais ce qui a été tapé depuis l'envoi (`lib/saisie-gardee.ts`).
  const { etat, controle } = useSaisieGardee(toInputValue(value), { cle });
  // En lecture seule, le champ montre la valeur du serveur ; une saisie qui n'a pas pu partir est rappelée dessous.
  const draft = lectureSeule ? toInputValue(value) : etat.saisie;
  const nonEnregistree = lectureSeule && etat.saisie !== draft && etat.saisie !== etat.base ? etat.saisie : null;
  const setDraft = controle.taper.bind(controle);
  const [erreur, setErreur] = useState<string | null>(null);
  const { motif, suivre } = useMotifRefus(etat);
  const avis = erreur ?? (lectureSeule ? null : etat.autre ? avisEcart(field.label, etat.autre.valeur) : motif);
  const enAvis = avis !== null;
  useEffect(() => { signaler(field.key, enAvis); }, [field.key, enAvis, signaler]);
  const id = `biz-${field.key}`;
  const idErreur = `${id}-erreur`;

  // Une saisie invalide n'est jamais enregistrée ni effacée en silence : le texte reste, un message relié au champ
  // l'explique (WCAG 3.3.1), et la valeur enregistrée ne change pas.
  function commit(saisieInvalide = false) {
    if (saisieInvalide) { setErreur(MESSAGE_DATE); return; }
    const trimmed = draft.trim();
    let envoyee: ParcoursFieldValue = trimmed === "" ? null : trimmed;
    // Une valeur déjà enregistrée telle quelle n'est pas relue : elle reste valable même si elle ne se lit pas comme un nombre.
    if (field.type === "number" && envoyee !== null && trimmed !== etat.base) {
      envoyee = lireNombre(trimmed);
      if (envoyee === null) { setErreur(MESSAGE_NOMBRE); return; }
    }
    setErreur(null);
    void controle.soumettre(toInputValue(envoyee), suivre((base) => onEnvoyer(field.key, envoyee, base === "" ? null : base)), { file: true });
  }

  const wide = field.type === "textarea";
  const nombre = field.type === "number";
  return (
    <div className={`biz-field${wide ? " wide" : ""}`}>
      <label htmlFor={id}>{field.label}</label>
      {wide ? (
        <textarea id={id} {...lienAvis(idErreur, avis)} value={draft} placeholder="À documenter…" onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} rows={4} />
      ) : (
        <input
          id={id}
          // Champ nombre en texte + clavier décimal : `type="number"` lisait « 12,5 » comme 125 ou rendait une valeur vide.
          type={nombre ? "text" : field.type}
          inputMode={nombre ? "decimal" : undefined}
          autoComplete={nombre ? "off" : undefined}
          value={draft}
          placeholder={field.type === "text" ? "À documenter…" : undefined}
          {...lienAvis(idErreur, avis)}
          data-biz-erreur={erreur ? "" : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(field.type === "date" && e.currentTarget.validity.badInput)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      )}
      <AvisChamp id={idErreur} avis={avis} attribut={erreur ? {} : etat.autre ? { "data-biz-autre": field.key } : { "data-biz-echec": field.key }} />
      {nonEnregistree !== null && <p className="biz-erreur" role="status" data-biz-non-enregistree={field.key}>{nonEnregistree === "" ? "Non enregistré : vous aviez vidé ce champ." : <>Saisie non enregistrée : <span translate="no">« {nonEnregistree} »</span></>}</p>}
    </div>
  );
}

function FinanceKpis({ fields }: { fields: Record<string, ParcoursFieldValue> }) {
  const k = financeKpis(fields);
  if (!k) {
    return (
      <div className="v62-alert" role="status">
        <b>Chiffrage incomplet.</b> Investissement, financement et solde non calculés tant que les postes nécessaires ne sont pas renseignés. Une
        valeur inconnue n’est pas zéro.
      </div>
    );
  }
  return (
    <div className="biz-kpis" role="group" aria-label="Indicateurs financiers">
      <div className="biz-kpi">
        <span>Investissement</span>
        <b>{nf.format(k.investissement)}</b>
      </div>
      <div className="biz-kpi">
        <span>Financement</span>
        <b>{nf.format(k.financement)}</b>
      </div>
      <div className="biz-kpi">
        <span>Solde</span>
        <b className={k.solde < 0 ? "status-no" : "status-ok"}>{nf.format(k.solde)}</b>
      </div>
    </div>
  );
}

function ScoreKpis({ step, allSteps }: { step: ParcoursStep; allSteps: ParcoursStep[] }) {
  const s = scoreKpis(step.content.fields);
  const dueDiligence = String(allSteps.find((x) => x.number === 16)?.content.fields["f10"] ?? "").trim();
  const decision = allSteps.find((x) => x.number === 19)?.content.fields["decision"];
  return (
    <div className="biz-kpis" role="group" aria-label="Évaluation">
      <div className="biz-kpi">
        <span>Note provisoire</span>
        <b>{s.average === null ? "—" : s.average.toFixed(2)} / 5</b>
        <small>
          {s.count}/{s.of} critères
        </small>
      </div>
      <div className="biz-kpi">
        <span>Due diligence</span>
        <b>{dueDiligence ? "Réserves" : "—"}</b>
      </div>
      <div className="biz-kpi">
        <span>Décision</span>
        <b>{decision ? String(decision) : "Non prise"}</b>
      </div>
    </div>
  );
}

function DecisionPanel({ value, onChoose, pending }: { value: ParcoursFieldValue | undefined; onChoose: (choice: string) => void; pending: boolean }) {
  return (
    <div className="decision-grid" role="group" aria-label="Décision">
      {DECISION_CHOICES.map((choice) => (
        <button
          key={choice}
          type="button"
          className={value === choice ? "sel" : ""}
          aria-pressed={value === choice}
          disabled={pending}
          onClick={() => onChoose(choice)}
        >
          {choice}
        </button>
      ))}
    </div>
  );
}

export function StepForm({
  projectId,
  step,
  allSteps,
  onCommit,
  onEnvoyer,
  pending,
  readOnly = false,
}: {
  projectId: string;
  step: ParcoursStep;
  allSteps: ParcoursStep[];
  /** `baseline` : la valeur que l'écran affichait pour chaque champ modifié (contrôle de concurrence côté serveur). */
  onCommit: (fields: Record<string, ParcoursFieldValue>, baseline: Record<string, ParcoursFieldValue>) => void;
  /** Champs saisis au clavier : un envoi par champ, dans l'ordre. */
  onEnvoyer: EnvoyerChamp;
  /** Le dernier envoi d'un champ n'a pas abouti (sa saisie est gardée), ou a fini par aboutir. */
  pending: boolean;
  /** Projet partagé en lecture : les champs restent lisibles, aucune saisie n'est envoyée. */
  readOnly?: boolean;
}) {
  const [enErreur, setEnErreur] = useState<ReadonlySet<string>>(new Set());
  const signaler = useCallback((key: string, erreur: boolean) => {
    setEnErreur((s) => {
      if (s.has(key) === erreur) return s;
      const n = new Set(s);
      if (erreur) n.add(key); else n.delete(key);
      return n;
    });
  }, []);
  const form = step.form;
  if (!form) return null;
  const fields = step.content.fields;
  const erreurs = form.fields.filter((f) => enErreur.has(f.key));
  return (
    <SectionPliable nom="questionnaire" classe="biz-card est-pliable" titre="Questionnaire de l’étape" ouverte
      resume={<ResumeQuestionnaire champs={form.fields} valeurs={fields} erreurs={erreurs} />}
      alerte={erreurs.length > 0} aRemplir={form.fields.some((f) => toInputValue(fields[f.key]).trim() === "")}>
      {form.intro && <p className="biz-sub">{form.intro}</p>}
      {step.number === 14 && <FinanceKpis fields={fields} />}
      {step.number === 17 && <ScoreKpis step={step} allSteps={allSteps} />}
      {step.number === 19 && <DecisionPanel value={fields["decision"]} onChoose={(c) => onCommit({ decision: c }, { decision: fields["decision"] ?? null })} pending={pending} />}
      {readOnly && <p className="h7-muted access-readonly-hint">Lecture seule : les valeurs saisies par le propriétaire ou les éditeurs sont affichées, sans modification possible.</p>}
      <fieldset className="biz-grid" disabled={readOnly}>
        {form.fields.map((f) => (
          <Field key={f.key} field={f} value={fields[f.key]} cle={`etape:${projectId}:${step.number}:${f.key}`} onEnvoyer={onEnvoyer} lectureSeule={readOnly} signaler={signaler} />
        ))}
      </fieldset>
    </SectionPliable>
  );
}

/**
 * Résumé du questionnaire : ce qui est vraiment enregistré (un champ vide n'est pas un 0), puis les deux premières
 * rubriques à remplir. Chaque morceau est un texte de l'interface à part, traduit tel quel ; une erreur passe devant.
 */
export function ResumeQuestionnaire({ champs, valeurs, erreurs }: {
  champs: readonly ParcoursFormField[]; valeurs: Record<string, ParcoursFieldValue>; erreurs: readonly ParcoursFormField[];
}) {
  const vides = champs.filter((f) => toInputValue(valeurs[f.key]).trim() === "");
  const faits = champs.length - vides.length;
  const parties: ReactNode[] = [];
  if (erreurs.length > 0) parties.push(<><span>Erreur</span>{" · "}<span>{erreurs[0]!.label}</span></>);
  parties.push(<span>{faits === 0 ? `Aucune rubrique renseignée sur ${champs.length}`
    : faits === 1 ? `1 rubrique sur ${champs.length} renseignée` : `${faits} rubriques sur ${champs.length} renseignées`}</span>);
  if (vides.length > 0) {
    const reste = vides.length - 2;
    parties.push(<><span>À remplir :</span>{" "}{vides.slice(0, 2).map((f, i) => <Fragment key={f.key}>{i > 0 && ", "}<span>{f.label}</span></Fragment>)}
      {reste > 0 && <>{" "}<span>{reste === 1 ? "et 1 autre" : `et ${reste} autres`}</span></>}</>);
  }
  return <>{parties.map((p, i) => <Fragment key={i}>{i > 0 && " · "}{p}</Fragment>)}</>;
}
