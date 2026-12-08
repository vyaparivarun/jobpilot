// Shows a small JobPilot panel on application pages. Filling happens only when the user clicks.
(function () {
  if (window.__jobpilotLoaded) return;
  window.__jobpilotLoaded = true;
  const hasForm = () => document.querySelector("form input, form textarea, input[type=file]");
  const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError && chrome.runtime.lastError.message })));

  async function init() {
    if (!hasForm()) return;
    // Inside an embedded Greenhouse iframe the top page URL carries gh_jid; try both.
    const keys = [JobPilotMatcher.jobKey(location.href), JobPilotMatcher.jobKey(document.referrer || "")].filter(Boolean);
    const q = await send({ type: "queue" });
    const jobs = q.ok ? q.data.jobs : [];
    const match = jobs.find((j) => keys.includes(JobPilotMatcher.jobKey(j.applyUrl)) || keys.includes(JobPilotMatcher.jobKey(j.url)));
    panel(q.ok ? null : q.error, jobs, match);
  }

  function panel(error, jobs, match) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>
        .card{font:14px/1.4 "Segoe UI",system-ui,sans-serif;background:#fff;color:#242424;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:12px 14px;width:300px}
        .t{font-weight:600;margin-bottom:6px;display:flex;justify-content:space-between}
        button{font:inherit;border-radius:4px;padding:6px 12px;cursor:pointer;border:1px solid #d1d1d1;background:#fff;margin:6px 6px 0 0}
        .p{background:#0f6cbd;color:#fff;border-color:#0f6cbd}
        select{width:100%;margin-top:6px;font:inherit}
        .m{margin-top:8px;color:#424242} .x{border:0;margin:0;padding:0 4px;background:none}
      </style>
      <div class="card"><div class="t"><span>JobPilot</span><button class="x" title="Close">✕</button></div><div class="b"></div></div>`;
    const body = shadow.querySelector(".b");
    shadow.querySelector(".x").onclick = () => host.remove();
    document.documentElement.appendChild(host);

    if (error) { body.textContent = error; return; }
    let selected = match ? match.id : "";
    const msg = document.createElement("div"); msg.className = "m";
    if (match) {
      body.appendChild(document.createTextNode(match.title + " at " + match.company));
    } else {
      body.appendChild(document.createTextNode(jobs.length ? "Which approved job is this?" : "Approve this job in JobPilot first, then reload this page."));
      if (jobs.length) {
        const sel = document.createElement("select");
        sel.innerHTML = '<option value="">Choose a job…</option>' + jobs.map((j) => `<option value="${j.id}">${escapeHtml(j.title + " · " + j.company)}</option>`).join("");
        sel.onchange = () => (selected = sel.value);
        body.appendChild(sel);
      }
    }
    if (!jobs.length) return;
    const fill = document.createElement("button"); fill.className = "p"; fill.textContent = "Fill application";
    const done = document.createElement("button"); done.textContent = "I submitted it";
    body.append(document.createElement("br"), fill, done, msg);

    fill.onclick = async () => {
      if (!selected) { msg.textContent = "Choose the job first."; return; }
      fill.disabled = true; msg.textContent = "Filling…";
      const r = await send({ type: "pack", jobId: selected });
      fill.disabled = false;
      if (!r.ok) { msg.textContent = r.error; return; }
      const res = JobPilotFill.fillForm(document, r.data);
      res.filled.forEach((el) => (el.style.outline = "2px solid #107c10"));
      res.needsYou.forEach((el) => (el.style.outline = "2px solid #f7630c"));
      if (res.needsYou[0]) res.needsYou[0].scrollIntoView({ block: "center", behavior: "smooth" });
      msg.textContent = `Filled ${res.filled.length} field${res.filled.length === 1 ? "" : "s"}${res.resumeAttached ? " and attached your " + (r.data.tailored ? "tailored " : "") + "resume" : ". Attach your resume manually"}. ` +
        (res.needsYou.length ? `${res.needsYou.length} required question${res.needsYou.length === 1 ? "" : "s"} need you (orange). ` : "") +
        "Check everything, then click the site's Submit button.";
    };
    done.onclick = async () => {
      if (!selected) { msg.textContent = "Choose the job first."; return; }
      const r = await send({ type: "applied", jobId: selected });
      msg.textContent = r.ok ? "Marked as applied in JobPilot." : r.error;
    };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  init();
})();
