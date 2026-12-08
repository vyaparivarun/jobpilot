const $ = (id) => document.getElementById(id);
const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: "Extension error" })));

async function refresh() {
  const { token } = await chrome.storage.local.get("token");
  $("connect").classList.toggle("hidden", Boolean(token));
  $("links").classList.toggle("hidden", !token);
  $("queue").innerHTML = "";
  if (!token) { $("status").textContent = "Not connected."; return; }
  $("status").textContent = "Loading your approved jobs…";
  const r = await send({ type: "queue" });
  if (!r.ok) { $("status").textContent = r.error; return; }
  const jobs = r.data.jobs;
  $("status").textContent = jobs.length ? `${jobs.length} approved job${jobs.length === 1 ? "" : "s"} to apply to. Open one, then click "Fill application" on the page.` : "No approved jobs yet. Approve some in JobPilot.";
  for (const j of jobs) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = j.applyUrl; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.textContent = `${j.title} · ${j.company}`;
    const s = document.createElement("div"); s.className = "s";
    s.textContent = `${j.score} match${j.tailored ? " · tailored resume" : ""}${JobPilotMatcher.jobKey(j.applyUrl) ? "" : " · opens via " + j.source}`;
    li.append(a, s);
    $("queue").appendChild(li);
  }
}

$("save").onclick = async () => {
  const t = $("token").value.trim();
  if (!/^jpx_[A-Za-z0-9_-]{40,}$/.test(t)) { $("status").textContent = "That doesn't look like a JobPilot token."; return; }
  await chrome.storage.local.set({ token: t });
  $("token").value = "";
  refresh();
};
$("disconnect").onclick = async (e) => { e.preventDefault(); await chrome.storage.local.remove("token"); refresh(); };
refresh();
