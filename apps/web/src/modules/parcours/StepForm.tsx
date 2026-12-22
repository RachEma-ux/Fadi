/**
 * Formulaire métier d'une étape (BIZ_SCHEMAS du prototype) : champs typés,
 * sauvegarde au `blur`/`change` comme le prototype sauvegarde au `change`,
 * indicateurs calculés (14 finance, 17 score), panneau de décision (19).
 * Les calculs viennent de `@parcours/domain-model` — mêmes fonctions que
 * le serveur.
 */
import { useEffect, useState } from "react";
import { DECISION_CHOICES, financeKpis, scoreKpis } from "@parcours/domain-model";
import type { ParcoursFieldValue, ParcoursFormField, ParcoursStep } from "../../lib/api";
import { NOMBRES } from "../../lib/i18n";
import { avisEcart } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";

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
  onEchec,
  lectureSeule,
}: {
  field: ParcoursFormField;
  value: ParcoursFieldValue | undefined;
  /** Identité du champ dans tout le compte (projet, étape, champ) : sa saisie non enregistrée est retrouvée au retour sur l'étape. */
  cle: string;
  onEnvoyer: EnvoyerChamp;
  onEchec: (key: string, echec: boolean) => void;
  lectureSeule: boolean;
}) {
  // La réponse du serveur ne remplace jamais ce qui a été tapé depuis l'envoi (`lib/saisie-gardee.ts`).
  const { etat, controle } = useSaisieGardee(toInputValue(value), { cle });
  // En lecture seule, le champ montre la valeur du serveur ; une saisie qui n'a pas pu partir est rappelée dessous.
  const draft = lectureSeule ? toInputValue(value) : etat.saisie;
  const nonEnregistree = lectureSeule && etat.saisie !== draft && etat.saisie !== etat.base ? etat.saisie : null;
  const setDraft = controle.taper.bind(controle);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => { onEchec(field.key, etat.echec); }, [field.key, etat.echec, onEchec]);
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
    void controle.soumettre(toInputValue(envoyee), (base) => onEnvoyer(field.key, envoyee, base === "" ? null : base), { file: true });
  }

  const wide = field.type === "textarea";
  const nombre = field.type === "number";
  return (
    <div className={`biz-field${wide ? " wide" : ""}`}>
      <label htmlFor={id}>{field.label}</label>
      {wide ? (
        <textarea id={id} value={draft} placeholder="À documenter…" onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} rows={4} />
      ) : (
        <input
          id={id}
          // Champ nombre en texte + clavier décimal : `type="number"` lisait « 12,5 » comme 125 ou rendait une valeur vide.
          type={nombre ? "text" : field.type}
          inputMode={nombre ? "decimal" : undefined}
          autoComplete={nombre ? "off" : undefined}
          value={draft}
          placeholder={field.type === "text" ? "À documenter…" : undefined}
          aria-invalid={erreur ? true : undefined}
          aria-describedby={erreur ? idErreur : undefined}
          data-biz-erreur={erreur ? "" : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(field.type === "date" && e.currentTarget.validity.badInput)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      )}
      {erreur && <p id={idErreur} className="biz-erreur" role="alert">{erreur}</p>}
      {nonEnregistree !== null && <p className="biz-erreur" role="status" data-biz-non-enregistree={field.key}>{nonEnregistree === "" ? "Non enregistré : vous aviez vidé ce champ." : <>Saisie non enregistrée : <span translate="no">« {nonEnregistree} »</span></>}</p>}
      {!lectureSeule && etat.autre && <p className="biz-erreur" role="alert" data-biz-autre={field.key}>{avisEcart(field.label, etat.autre.valeur)}</p>}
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
  onEchec,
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
  onEchec: (key: string, echec: boolean) => void;
  pending: boolean;
  /** Projet partagé en lecture : les champs restent lisibles, aucune saisie n'est envoyée. */
  readOnly?: boolean;
}) {
  const form = step.form;
  if (!form) return null;
  const fields = step.content.fields;
  return (
    <section className="biz-card" aria-labelledby={`biz-title-${step.number}`}>
      <h2 id={`biz-title-${step.number}`}>{step.title}</h2>
      {form.intro && <p className="biz-sub">{form.intro}</p>}
      {step.number === 14 && <FinanceKpis fields={fields} />}
      {step.number === 17 && <ScoreKpis step={step} allSteps={allSteps} />}
      {step.number === 19 && <DecisionPanel value={fields["decision"]} onChoose={(c) => onCommit({ decision: c }, { decision: fields["decision"] ?? null })} pending={pending} />}
      {readOnly && <p className="h7-muted access-readonly-hint">Lecture seule : les valeurs saisies par le propriétaire ou les éditeurs sont affichées, sans modification possible.</p>}
      <fieldset className="biz-grid" disabled={readOnly}>
        {form.fields.map((f) => (
          <Field key={f.key} field={f} value={fields[f.key]} cle={`etape:${projectId}:${step.number}:${f.key}`} onEnvoyer={onEnvoyer} onEchec={onEchec} lectureSeule={readOnly} />
        ))}
      </fieldset>
    </section>
  );
}
