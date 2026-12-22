import { describe, expect, it, vi } from 'vitest';
import { PAUSE_VIGNETTES, creerFileVignettesScenes, planifierApresPause } from './vignettes-scenes';

function banc() {
  const jobs = new Set<() => void>();
  const captures: ((blob: Blob | null) => void)[] = [];
  const capturer = vi.fn((_id: string, _revision: string) =>
    new Promise<Blob | null>(resolve => captures.push(resolve)));
  const publier = vi.fn();
  const file = creerFileVignettesScenes({
    capturer,
    publier,
    planifier: job => {
      jobs.add(job);
      return () => { jobs.delete(job); };
    },
  });
  return {
    file, capturer, publier, jobs,
    image() {
      const aExecuter = Array.from(jobs);
      jobs.clear();
      aExecuter.forEach(job => job());
    },
    async livrer(blob: Blob | null) {
      const resolve = captures.shift();
      if (!resolve) throw new Error('Capture attendue');
      resolve(blob);
      await Promise.resolve();
    },
  };
}

describe('file de vignettes de scènes', () => {
  it('coalesce les révisions et démarre au plus une capture par image, sans concurrence', async () => {
    const { file, capturer, publier, jobs, image, livrer } = banc();
    file.demander('a', 'r1');
    file.demander('a', 'r2');
    file.demander('a', 'r2');
    file.demander('b', 'r1');
    expect(jobs.size).toBe(1);
    image();
    image();
    expect(capturer.mock.calls).toEqual([['a', 'r2']]);
    const vignette = new Blob(['a']);
    await livrer(vignette);
    expect(publier.mock.calls).toEqual([['a', 'r2', vignette]]);
    expect(jobs.size).toBe(1);
    image();
    expect(capturer.mock.calls).toEqual([['a', 'r2'], ['b', 'r1']]);
    await livrer(null);
    file.demander('a', 'r2');
    expect(jobs.size).toBe(0);
  });

  it('écarte une réponse obsolète ou supprimée même si une scène est recréée au même identifiant', async () => {
    const { file, capturer, publier, image, livrer } = banc();
    const vignette = new Blob(['test']);
    file.demander('a', 'r1');
    image();
    file.demander('a', 'r2');
    file.oublier('a');
    file.demander('a', 'r1');
    await livrer(vignette);
    expect(publier).not.toHaveBeenCalled();
    image();
    expect(capturer).toHaveBeenCalledTimes(2);
    await livrer(vignette);
    expect(publier.mock.calls).toEqual([['a', 'r1', vignette]]);
  });

  it('invalide une capture active lors d’un rafraîchissement forcé de la même révision', async () => {
    const { file, publier, image, livrer } = banc();
    const ancienne = new Blob(['ancienne']);
    const nouvelle = new Blob(['nouvelle']);
    file.demander('a', 'r1');
    image();
    file.demander('a', 'r1', true);
    await livrer(ancienne);
    expect(publier).not.toHaveBeenCalled();
    image();
    await livrer(nouvelle);
    expect(publier.mock.calls).toEqual([['a', 'r1', nouvelle]]);
  });

  it('peut reprendre après annulation et ne redémarre jamais après destruction', async () => {
    const { file, capturer, publier, image, livrer, jobs } = banc();
    file.demander('a', 'r1');
    file.annuler();
    expect(jobs.size).toBe(0);
    file.demander('a', 'r1');
    image();
    file.annuler();
    file.demander('b', 'r1');
    image();
    expect(capturer).toHaveBeenCalledTimes(1);
    await livrer(null);
    image();
    file.disposer();
    file.demander('a', 'r1');
    await livrer(null);
    expect(publier).not.toHaveBeenCalled();
    expect(capturer).toHaveBeenCalledTimes(2);
    expect(jobs.size).toBe(0);
  });

  it('autorise une nouvelle capture explicite après une capture indisponible', async () => {
    const { file, capturer, publier, image, livrer } = banc();
    capturer.mockRejectedValueOnce(new Error('capture indisponible'));
    file.demander('a', 'r1');
    image();
    await Promise.resolve();
    expect(publier.mock.calls).toEqual([['a', 'r1', null]]);
    file.demander('a', 'r1', true);
    file.demander('a', 'r1', true);
    image();
    await livrer(new Blob(['ok']));
    expect(capturer).toHaveBeenCalledTimes(2);
    expect(publier).toHaveBeenCalledTimes(2);
  });
});

describe('pause entre deux vignettes', () => {
  it('attend la pause, puis la fin du geste, et s’annule', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (job: () => void) => setTimeout(job, 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    try {
      let occupee = true;
      const job = vi.fn();
      const planifier = planifierApresPause(() => occupee);
      planifier(job);
      vi.advanceTimersByTime(PAUSE_VIGNETTES * 10);
      expect(job).not.toHaveBeenCalled();
      occupee = false;
      vi.advanceTimersByTime(PAUSE_VIGNETTES + 1);
      expect(job).toHaveBeenCalledTimes(1);
      planifier(job)();
      vi.advanceTimersByTime(PAUSE_VIGNETTES * 10);
      expect(job).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('retire une demande qui attend, jamais une capture commencée', () => {
    const { file, capturer, image, jobs } = banc();
    file.demander('a', 'r1');
    expect(file.retirerAttente('a')).toBe(true);
    expect(jobs.size).toBe(0);
    file.demander('b', 'r1');
    image();
    expect(file.retirerAttente('b')).toBe(false);
    expect(capturer.mock.calls).toEqual([['b', 'r1']]);
  });
});
