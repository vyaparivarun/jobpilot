import { readFileSync } from "node:fs";
import path from "node:path";

/** Loads the exact JS that ships inside the n8n Code nodes. */
export function loadJobLogic() {
  const src = readFileSync(path.join(import.meta.dirname, "..", "n8n", "lib", "jobLogic.js"), "utf8");
  const names = ["stripHtml", "detectRemote", "normalizeGreenhouse", "normalizeLever", "normalizeAshby", "normalizeRemotive", "normalizeRemoteOK", "normalizeAdzuna", "normalizeJooble", "fingerprint", "dedupe", "heuristicScore", "rankJobs", "defaultQueries", "selectCompanies", "functionTerms"];
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return new Function(`${src}\nreturn { ${names.join(", ")} };`)() as Record<string, (...a: any[]) => any>;
}
