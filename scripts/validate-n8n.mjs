// Structural validation of the exported n8n workflow + freshness check against its sources.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const file = path.join(root, "n8n/jobpilot-multi-agent.json");
const before = readFileSync(file, "utf8");
execFileSync(process.execPath, [path.join(root, "scripts/build-n8n.mjs")], { stdio: "ignore" });
const after = readFileSync(file, "utf8");
const errors = [];
if (before !== after) errors.push("n8n/jobpilot-multi-agent.json is stale: run `node scripts/build-n8n.mjs` and commit");

const wf = JSON.parse(after);
const names = new Set();
const ids = new Set();
for (const n of wf.nodes) {
  if (names.has(n.name)) errors.push(`duplicate node name ${n.name}`);
  if (ids.has(n.id)) errors.push(`duplicate node id ${n.id}`);
  names.add(n.name);
  ids.add(n.id);
  if (!n.type || !n.typeVersion || !Array.isArray(n.position)) errors.push(`node ${n.name} missing type/version/position`);
  if (n.type === "n8n-nodes-base.code") {
    try {
      // Code nodes run as an async function body in n8n.
      new Function("$input", "$", "$env", "$json", `return (async () => {${n.parameters.jsCode}\n})`);
    } catch (e) {
      errors.push(`Code node "${n.name}" does not parse: ${e.message}`);
    }
  }
  if (n.type === "@n8n/n8n-nodes-langchain.outputParserStructured") {
    try { JSON.parse(n.parameters.inputSchema); } catch { errors.push(`bad schema in ${n.name}`); }
  }
}
for (const [from, byType] of Object.entries(wf.connections)) {
  if (!names.has(from)) errors.push(`connection from unknown node ${from}`);
  for (const outs of Object.values(byType)) for (const list of outs) for (const c of list) if (!names.has(c.node)) errors.push(`connection to unknown node ${c.node}`);
}
const agents = wf.nodes.filter((n) => n.type === "@n8n/n8n-nodes-langchain.agent");
for (const a of agents) {
  const hasModel = Object.entries(wf.connections).some(([, t]) => (t.ai_languageModel ?? []).flat().some((c) => c.node === a.name));
  if (!hasModel) errors.push(`agent ${a.name} has no language model`);
}
const secretsLeak = /sk-ant-|mongodb\+srv:\/\/[^<"]*:[^<"]*@|AIza[0-9A-Za-z_-]{20}/.test(after);
if (secretsLeak) errors.push("workflow JSON appears to contain a secret");

if (errors.length) {
  console.error("n8n workflow validation failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`n8n workflow OK: ${wf.nodes.length} nodes, ${agents.length} agents`);
