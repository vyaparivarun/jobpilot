// Holds the pairing token and talks to the JobPilot API. The token never reaches web pages.
const API = "https://jobpilot-vyaparivaruns-projects.vercel.app";

async function call(path, init) {
  const { token } = await chrome.storage.local.get("token");
  if (!token) throw new Error("Connect the extension first: open its popup and paste your token.");
  const res = await fetch(API + path, Object.assign({}, init, { headers: { Authorization: "Bearer " + token, Accept: "application/json" } }));
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "JobPilot request failed (" + res.status + ")");
  return body;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // Only accept messages from this extension's own pages and content scripts.
  if (sender.id !== chrome.runtime.id) return false;
  const id = typeof msg.jobId === "string" && /^[a-f0-9]{24}$/.test(msg.jobId) ? msg.jobId : null;
  let p;
  if (msg.type === "queue") p = call("/api/ext/queue");
  else if (msg.type === "pack" && id) p = call("/api/ext/jobs/" + id + "/pack");
  else if (msg.type === "applied" && id) p = call("/api/ext/jobs/" + id + "/applied", { method: "POST" });
  else return false;
  p.then((data) => reply({ ok: true, data })).catch((e) => reply({ ok: false, error: e.message }));
  return true; // async reply
});
