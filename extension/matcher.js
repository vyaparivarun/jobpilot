// Shared by the content script, popup and tests: identifies a job posting from its URL.
(function (root) {
  function jobKey(rawUrl) {
    let u;
    try { u = new URL(rawUrl); } catch (e) { return null; }
    const host = u.hostname, path = u.pathname;
    if (/(^|\.)greenhouse\.io$/.test(host)) {
      const m = path.match(/\/jobs\/(\d+)/) || (u.searchParams.get("gh_jid") || "").match(/^(\d+)$/) || (u.searchParams.get("token") || "").match(/^(\d+)$/);
      return m ? "greenhouse:" + m[1] : null;
    }
    const gh = u.searchParams.get("gh_jid");
    if (gh && /^\d+$/.test(gh)) return "greenhouse:" + gh; // company career page embedding Greenhouse
    const uuid = path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (/(^|\.)lever\.co$/.test(host) && uuid) return "lever:" + uuid[0].toLowerCase();
    if (/(^|\.)ashbyhq\.com$/.test(host) && uuid) return "ashby:" + uuid[0].toLowerCase();
    return null;
  }
  root.JobPilotMatcher = { jobKey };
  if (typeof module !== "undefined") module.exports = { jobKey };
})(typeof globalThis !== "undefined" ? globalThis : this);
