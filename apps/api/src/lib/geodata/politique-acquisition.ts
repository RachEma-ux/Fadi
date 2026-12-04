/** Contrat pur. Les décisions doivent être obtenues côté serveur, jamais du client. */
export type Usage = 'consultation'|'stockage'|'calcul'|'tuiles'|'commercial'|'partage'|'telechargement'|'export';
export type Strategie = 'local'|'remote'|'extract';
export type Conservation = 'none'|'cache'|'durable'|'private';
export interface ConditionsAcquisition {
  sourceActive: boolean;
  versionId: string | null;
  connectorVerified: boolean;
  coverageVerified: boolean;
  qualityVerified: boolean;
  rights: Partial<Record<Usage, 'autorise'|'refuse'|'inconnu'>>;
  usage: Usage;
  strategie: Strategie;
  conservation: Conservation;
  scope: 'common'|'private';
  divulgationAutorisee: boolean;
  usageCommercial: boolean;
  maxBytes: number;
  maxRequests: number;
  ttlSeconds?: number;
}
export type MotifBlocage = 'source'|'version'|'connecteur'|'couverture'|'qualite'|'confidentialite'|'portee'|'budget'|'ttl'|`droit:${Usage}`;
export function evaluerAcquisition(c: ConditionsAcquisition): {autorise: boolean; motifs: MotifBlocage[]} {
  const motifs: MotifBlocage[] = [];
  if (c.sourceActive !== true) motifs.push('source');
  if (!c.versionId?.trim()) motifs.push('version');
  if (c.strategie !== 'local' && c.connectorVerified !== true) motifs.push('connecteur');
  if (c.coverageVerified !== true) motifs.push('couverture');
  if (c.qualityVerified !== true) motifs.push('qualite');
  if (c.scope === 'private' && c.strategie !== 'local' && c.divulgationAutorisee !== true) motifs.push('confidentialite');
  if (c.scope === 'private' && !['none','private'].includes(c.conservation)) motifs.push('portee');
  if (c.scope === 'common' && c.conservation === 'private') motifs.push('portee');
  if (!Number.isSafeInteger(c.maxBytes) || c.maxBytes <= 0 || !Number.isSafeInteger(c.maxRequests) || c.maxRequests <= 0) motifs.push('budget');
  if (c.conservation === 'cache' && (!Number.isSafeInteger(c.ttlSeconds) || (c.ttlSeconds ?? 0) <= 0)) motifs.push('ttl');
  const droits = new Set<Usage>(['consultation',c.usage]);
  if (c.strategie === 'extract') droits.add('telechargement');
  if (c.conservation !== 'none') droits.add('stockage');
  if (c.usageCommercial === true) droits.add('commercial');
  for (const d of droits) if (c.rights[d] !== 'autorise') motifs.push(`droit:${d}`);
  return {autorise: motifs.length === 0, motifs};
}
