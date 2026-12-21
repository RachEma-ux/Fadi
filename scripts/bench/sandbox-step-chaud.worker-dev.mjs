// Le travailleur du banc B8.3c est écrit en TypeScript : il est chargé par tsx, comme `sandbox-step.worker-dev.mjs`.
import { tsImport } from "tsx/esm/api";

await tsImport("./sandbox-step-chaud.worker.mts", import.meta.url);
