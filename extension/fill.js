// Form-filling logic. Pure DOM, no network. Never clicks Submit.
(function (root) {
  const RULES = [
    { key: "firstName", re: /first[\s_-]*name|given[\s_-]*name|preferred first/ },
    { key: "lastName", re: /last[\s_-]*name|surname|family[\s_-]*name/ },
    { key: "email", re: /e-?mail/, type: "email" },
    { key: "phone", re: /phone|mobile|contact number/, type: "tel" },
    { key: "linkedin", re: /linkedin/ },
    { key: "github", re: /github/ },
    { key: "portfolio", re: /portfolio|personal (web)?site|website|blog/ },
    { key: "currentCompany", re: /current (company|employer|organi[sz]ation)|^\s*org\b|\borg\s*$|company name/ },
    { key: "currentTitle", re: /current (job )?(title|role|position|designation)/ },
    { key: "city", re: /\bcity\b|current location|where are you (currently )?(based|located)|^\s*location\b/ },
    { key: "country", re: /\bcountry\b/ },
    { key: "yearsExperience", re: /years of (relevant |professional |total )?experience|total experience/ },
    { key: "noticePeriod", re: /notice period|earliest start|available to start|when can you start/ },
    { key: "expectedSalary", re: /expected (salary|ctc|compensation)|salary expectation|desired (salary|compensation)/ },
    { key: "name", re: /full[\s_-]*name|^\s*name\s*\*?\s*$|your name|^name\b/ },
    { key: "coverNote", re: /cover letter|additional information|anything else|comments/, textarea: true },
  ];

  function visible(el) {
    if (el.type === "hidden" || el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function describe(el) {
    const parts = [];
    const doc = el.ownerDocument;
    if (el.id) {
      const l = doc.querySelector('label[for="' + (root.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + '"]');
      if (l) parts.push(l.textContent);
    }
    const wrapping = el.closest("label");
    if (wrapping) parts.push(wrapping.textContent);
    const labelledby = el.getAttribute("aria-labelledby");
    if (labelledby) labelledby.split(/\s+/).forEach((id) => { const n = doc.getElementById(id); if (n) parts.push(n.textContent); });
    parts.push(el.getAttribute("aria-label") || "", el.getAttribute("placeholder") || "", el.name || "", el.id || "", el.getAttribute("autocomplete") || "");
    if (parts.join("").trim().length < 3) {
      const box = el.closest("fieldset, li, [class*='field' i], [class*='question' i]");
      const l = box && box.querySelector("label, legend");
      if (l) parts.push(l.textContent);
    }
    return parts.join(" | ").toLowerCase().replace(/\s+/g, " ").replace(/\*/g, "").trim();
  }

  function isRequired(el) {
    return el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test((el.labels && el.labels[0] && el.labels[0].textContent) || "");
  }

  function setValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, value); // works with React-controlled inputs
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function pickRule(el, desc) {
    for (const r of RULES) {
      if (r.textarea && el.tagName !== "TEXTAREA") continue;
      if (r.type && el.type === r.type) return r;
      if (r.re.test(desc)) {
        if (r.key === "name" && /company|employer|school|reference|referr|manager/.test(desc)) continue;
        return r;
      }
    }
    return null;
  }

  function b64ToFile(b64, name, type) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type });
  }

  /** Fills what it can. Returns counts and the elements that still need the user. */
  function fillForm(doc, pack) {
    const a = pack.applicant || {};
    const values = Object.assign({}, a, { coverNote: pack.coverNote || "" });
    const filled = [], needsYou = [];
    let resumeAttached = false;

    doc.querySelectorAll("input[type=file]").forEach((el) => {
      if (resumeAttached || !pack.resume) return;
      const d = describe(el);
      if (/cover/.test(d) && !/resume|cv/.test(d)) return;
      if (!/resume|cv|attach|upload/.test(d) && doc.querySelectorAll("input[type=file]").length > 1) return;
      try {
        const dt = new DataTransfer();
        dt.items.add(b64ToFile(pack.resume.base64, pack.resume.fileName, pack.resume.mimeType));
        el.files = dt.files;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        resumeAttached = true;
      } catch (e) { /* some sites block programmatic files; the user attaches manually */ }
    });

    doc.querySelectorAll("input, textarea, select").forEach((el) => {
      if (el.type === "file" || el.type === "submit" || el.type === "button" || el.type === "checkbox" || el.type === "radio") return;
      if (!visible(el)) return;
      if (el.tagName !== "SELECT" && el.value && el.value.trim()) return; // never overwrite
      const desc = describe(el);
      const rule = pickRule(el, desc);
      const value = rule ? String(values[rule.key] || "").trim() : "";
      if (rule && value) {
        if (el.tagName === "SELECT") {
          const opt = Array.from(el.options).find((o) => o.text.trim().toLowerCase() === value.toLowerCase()) || Array.from(el.options).find((o) => o.text.toLowerCase().includes(value.toLowerCase()));
          if (!opt || el.value === opt.value) { if (isRequired(el) && !el.value) needsYou.push(el); return; }
          setValue(el, opt.value);
        } else {
          setValue(el, value);
        }
        filled.push(el);
      } else if (isRequired(el) && !(el.value && el.value.trim())) {
        needsYou.push(el);
      }
    });
    return { filled, needsYou, resumeAttached };
  }

  root.JobPilotFill = { fillForm, describe, pickRule, RULES };
  if (typeof module !== "undefined") module.exports = { fillForm, describe, pickRule, RULES };
})(typeof globalThis !== "undefined" ? globalThis : this);
