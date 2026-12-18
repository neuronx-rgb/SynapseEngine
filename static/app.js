const state = {
  page: "home",
  projectId: Number(localStorage.getItem("synapse_project_id")) || null,
  projects: [],
  pipelineStage: "input",
  reqText: localStorage.getItem("synapse_req_text") || "",
  reqIds: [],
  issues: [],
  issueFilter: "All",
  artifacts: [],
  samples: null,
  adminPassword: sessionStorage.getItem("synapse_admin_pwd") || "",
  evalReport: null,
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const err = await res.json();
      if (err.detail) detail = err.detail;
    } catch (_) {}
    throw new Error(detail);
  }
  return res.json();
}

function setProjectId(id) {
  state.projectId = id ? Number(id) : null;
  if (state.projectId) {
    localStorage.setItem("synapse_project_id", String(state.projectId));
  } else {
    localStorage.removeItem("synapse_project_id");
  }
  updateProjectLabel();
}

function updateProjectLabel() {
  const lbl = document.getElementById("activeProjectLabel");
  if (!lbl) return;
  const p = state.projects.find((x) => x.id === state.projectId);
  lbl.textContent = p ? `(#${p.id})` : "";
}

async function loadProjects() {
  try {
    state.projects = await api("/projects");
    const select = document.getElementById("projectSelect");
    if (!select) return;
    if (state.projects.length === 0) {
      select.innerHTML = '<option value="">No projects exist yet</option>';
    } else {
      if (!state.projectId || !state.projects.some((p) => p.id === state.projectId)) {
        setProjectId(state.projects[state.projects.length - 1].id);
      }
      select.innerHTML = state.projects
        .map((p) => `<option value="${p.id}" ${p.id === state.projectId ? "selected" : ""}>#${p.id} - ${escapeHtml(p.name)}</option>`)
        .join("");
    }
    updateProjectLabel();
  } catch (e) {
    console.error("Failed to load projects", e);
  }
}

function toggleProjectPopover() {
  document.getElementById("projectPopover").classList.toggle("hidden");
}

document.addEventListener("click", (e) => {
  const pop = document.getElementById("projectPopover");
  const btn = document.getElementById("projectPopoverBtn");
  if (pop && btn && !pop.contains(e.target) && !btn.contains(e.target)) {
    pop.classList.add("hidden");
  }
});

function onSelectProject(val) {
  if (!val) return;
  setProjectId(Number(val));
  state.pipelineStage = "input";
  state.issues = [];
  state.artifacts = [];
  document.getElementById("projectPopover").classList.add("hidden");
  render();
}

async function createNewProject(redirectPage = null) {
  const name = `Project-${Math.floor(Date.now() / 1000)}`;
  const proj = await api("/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  setProjectId(proj.id);
  state.pipelineStage = "input";
  state.reqIds = [];
  state.issues = [];
  state.artifacts = [];
  await loadProjects();
  document.getElementById("projectPopover").classList.add("hidden");
  if (redirectPage) {
    navigate(redirectPage);
  } else {
    render();
  }
}

function navigate(page) {
  state.page = page;
  if (location.hash !== `#${page}`) {
    history.replaceState(null, "", `#${page}`);
  }
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === page);
  });
  render();
}

function renderProgress(stage) {
  const stages = ["Parse", "Analyze", "Clarify", "Generate", "Verify"];
  const map = { input: -1, parse: 0, analyze: 1, clarify: 2, generate: 3, verify: 4 };
  const current = map[stage] ?? -1;
  return `
    <div class="step-bar">
      ${stages
        .map((s, i) => {
          const cls = i < current ? "done" : i === current ? "active" : "todo";
          const check = i < current ? "✓ " : "";
          const arrow = i < stages.length - 1 ? '<span class="step-arrow">→</span>' : "";
          return `<div class="step-pill ${cls}">${check}${s}</div>${arrow}`;
        })
        .join("")}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

async function renderHome(container) {
  container.innerHTML = `
    <section class="hero-grid">
      <div>
        <p class="eyebrow">LLM SPECIFICATION COMPILER</p>
        <div class="hero-title">Compile requirements, not regrets.</div>
        <div class="hero-subtitle">
          Synapse Engine transforms plain English requirements into rigorous technical specifications,
          exposing hidden assumptions before you build.
        </div>
        <p class="hero-prompt-hint">Enter your input business website requirements here to begin:</p>
        <div class="btn-row">
          <button class="primary-btn" onclick="startCompiling()">Start compiling</button>
          <a href="#how-it-works" class="secondary-btn" onclick="scrollToHow(event)">See how it works</a>
        </div>
      </div>
      <div class="hero-canvas-wrap">
        <canvas id="heroCanvas"></canvas>
      </div>
    </section>

    <section id="how-it-works">
      <h3>How it works</h3>
      <div class="how-bar">
        <div><strong>1. Parse</strong><br /><span class="sub">Extract entities &amp; actions</span></div>
        <div><strong>2. Analyze</strong><br /><span class="sub">Detect logical conflicts</span></div>
        <div><strong>3. Clarify</strong><br /><span class="sub">Resolve ambiguities</span></div>
        <div><strong>4. Generate</strong><br /><span class="sub">Build OpenAPI &amp; SQL</span></div>
        <div><strong>5. Verify</strong><br /><span class="sub">Traceability &amp; Tests</span></div>
      </div>

      <div class="cards-3">
        <div class="feature-card">
          <h4>Ambiguity</h4>
          <p>Identifies vague pronouns and 'as needed' clauses.</p>
          <p class="out-label">OUTPUT: Clarifying questions</p>
        </div>
        <div class="feature-card">
          <h4>Conflict</h4>
          <p>Uses Z3 theorem proving to catch mutually exclusive rules.</p>
          <p class="out-label">OUTPUT: Blocking exceptions</p>
        </div>
        <div class="feature-card">
          <h4>Completeness</h4>
          <p>Flags missing edge cases and unhandled error states.</p>
          <p class="out-label">OUTPUT: Completeness warnings</p>
        </div>
      </div>
    </section>
  `;
  initHeroCanvas();
}

function scrollToHow(e) {
  e.preventDefault();
  document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" });
}

async function startCompiling() {
  await createNewProject("requirements");
}

let _heroMouseHandler = null;
async function initHeroCanvas() {
  const canvas = document.getElementById("heroCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  try {
    const manifest = await api("/static/hero/manifest.json");
    const frames = manifest.frames || [];
    if (frames.length === 0) return;

    const images = [];
    let loaded = 0;
    let currentFrame = Math.floor(frames.length / 2);
    let targetFrame = currentFrame;

    function drawFrame(idx) {
      const img = images[idx];
      if (!img || !img.complete || img.naturalWidth === 0) return;
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    frames.forEach((fname) => {
      const img = new Image();
      img.src = `/static/hero/${fname}`;
      img.onload = () => {
        loaded++;
        if (loaded === frames.length) {
          drawFrame(Math.floor(frames.length / 2));
        }
      };
      images.push(img);
    });

    function animate() {
      if (!document.getElementById("heroCanvas")) return;
      if (Math.abs(targetFrame - currentFrame) > 0.1) {
        currentFrame += (targetFrame - currentFrame) * 0.12;
        drawFrame(Math.floor(currentFrame));
      }
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);

    if (_heroMouseHandler) {
      document.removeEventListener("mousemove", _heroMouseHandler);
    }
    _heroMouseHandler = (e) => {
      const pct = Math.max(0, Math.min(1, e.clientX / window.innerWidth));
      targetFrame = pct * (frames.length - 1);
    };
    document.addEventListener("mousemove", _heroMouseHandler);
  } catch (e) {
    console.warn("Hero animation unavailable:", e);
  }
}

async function renderRequirements(container) {
  if (!state.projectId) {
    container.innerHTML = `
      <h2>📋 Requirements Input</h2>
      <div class="alert alert-warning">👈 Create a new project first using 📁 Project above, or click below.</div>
      <button class="primary-btn" onclick="createNewProject('requirements')">➕ Create Project Now</button>
    `;
    return;
  }

  if (!state.samples) {
    try {
      state.samples = await api("/samples");
    } catch (_) {
      state.samples = {};
    }
  }

  const sampleOptions = ['<option value="">-- Select a sample --</option>']
    .concat(Object.keys(state.samples).map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`))
    .join("");

  container.innerHTML = `
    <h2>📋 Requirements Input</h2>
    ${renderProgress(state.pipelineStage)}

    <div style="display:flex; gap:10px; align-items:center; margin-bottom:14px; max-width:520px;">
      <select id="sampleSelect" class="input-field">${sampleOptions}</select>
      <button class="secondary-btn" style="white-space:nowrap;" onclick="loadSelectedSample()">Load Sample</button>
    </div>

    <label for="reqTextarea" style="display:block; margin-bottom:8px; font-weight:600;">Paste your product requirements here:</label>
    <textarea id="reqTextarea" class="textarea-field" maxlength="8000" placeholder="Enter requirements in plain English...">${escapeHtml(state.reqText)}</textarea>
    <div id="charCount" style="font-size:0.82rem; color:var(--muted); margin:6px 0 14px;">${state.reqText.length}/8000 characters</div>

    <div class="btn-row">
      <button id="parseAnalyzeBtn" class="primary-btn" onclick="runParseAndAnalyze()">🚀 Parse &amp; Analyze</button>
    </div>

    <div id="reqFeedback" style="margin-top:16px;"></div>

    ${
      state.reqIds.length
        ? `<details class="expander" style="margin-top:16px;">
             <summary>📌 ${state.reqIds.length} Parsed Requirements</summary>
             <ul>${state.reqIds.map((r) => `<li><code>${escapeHtml(r)}</code></li>`).join("")}</ul>
           </details>`
        : ""
    }
  `;

  const ta = document.getElementById("reqTextarea");
  ta.addEventListener("input", () => {
    state.reqText = ta.value;
    localStorage.setItem("synapse_req_text", state.reqText);
    document.getElementById("charCount").textContent = `${state.reqText.length}/8000 characters`;
  });
}

function loadSelectedSample() {
  const key = document.getElementById("sampleSelect")?.value;
  if (!key || !state.samples?.[key]) return;
  state.reqText = state.samples[key];
  localStorage.setItem("synapse_req_text", state.reqText);
  const ta = document.getElementById("reqTextarea");
  if (ta) {
    ta.value = state.reqText;
    document.getElementById("charCount").textContent = `${state.reqText.length}/8000 characters`;
  }
}

async function runParseAndAnalyze() {
  const ta = document.getElementById("reqTextarea");
  const fb = document.getElementById("reqFeedback");
  const btn = document.getElementById("parseAnalyzeBtn");
  const text = (ta?.value || "").trim();

  if (!text) {
    fb.innerHTML = '<div class="alert alert-error">Please enter requirements first.</div>';
    return;
  }

  state.reqText = text;
  localStorage.setItem("synapse_req_text", text);
  btn.disabled = true;
  let stageLabel = "Step 1/2: Parsing requirements with LLM...";
  const startedAt = Date.now();
  const updateProgressMsg = () => {
    const secs = Math.floor((Date.now() - startedAt) / 1000);
    btn.innerHTML = `<span class="spinner"></span>Working (${secs}s)...`;
    fb.innerHTML = `<div class="alert alert-info">${stageLabel} (${secs}s elapsed)</div>`;
  };
  updateProgressMsg();
  const timer = setInterval(updateProgressMsg, 1000);

  try {
    const parseRes = await api(`/projects/${state.projectId}/requirements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    state.reqIds = parseRes.req_ids || [];
    state.pipelineStage = "analyze";

    stageLabel = `Step 2/2: Parsed ${parseRes.requirement_count} requirements — running conflict & ambiguity analysis...`;
    updateProgressMsg();
    const analyzeRes = await api(`/projects/${state.projectId}/analyze`, { method: "POST" });
    state.issues = analyzeRes.issues || [];
    const blocking = analyzeRes.blocking_count || 0;
    const llmWarn = analyzeRes.llm_warning
      ? `<div class="alert alert-warning">⚠️ ${escapeHtml(analyzeRes.llm_warning)}</div>`
      : "";

    if (blocking > 0) {
      state.pipelineStage = "clarify";
      fb.innerHTML = `
        <div class="alert alert-success">✅ Parsed ${parseRes.requirement_count} requirements.</div>
        ${llmWarn}
        <div class="alert alert-warning">
          ⚠️ Found ${state.issues.length} issue(s), ${blocking} blocking — resolve in Issues tab.
          <div style="margin-top:10px;"><button class="primary-btn" onclick="navigate('issues')">Go to Issues →</button></div>
        </div>
      `;
    } else {
      state.pipelineStage = "generate";
      fb.innerHTML = `
        <div class="alert alert-success">✅ Parsed ${parseRes.requirement_count} requirements. Analysis done — ${state.issues.length} warnings only.</div>
        ${llmWarn}
        <div style="margin-top:10px;"><button class="primary-btn" onclick="navigate('issues')">Review &amp; Generate Specs →</button></div>
      `;
    }
  } catch (e) {
    fb.innerHTML = `<div class="alert alert-error">Error: ${escapeHtml(e.message)}</div>`;
  } finally {
    clearInterval(timer);
    btn.disabled = false;
    btn.innerHTML = "🚀 Parse &amp; Analyze";
  }
}

async function renderIssues(container) {
  if (!state.projectId) {
    container.innerHTML = '<h2>🔍 Issues &amp; Clarification</h2><div class="alert alert-warning">Create a project first.</div>';
    return;
  }

  container.innerHTML = `<h2>🔍 Issues &amp; Clarification</h2>${renderProgress(state.pipelineStage)}<div class="alert alert-info">Loading issues...</div>`;
  try {
    state.issues = await api(`/projects/${state.projectId}/issues`);
  } catch (e) {
    container.innerHTML = `<h2>🔍 Issues &amp; Clarification</h2><div class="alert alert-error">Could not load issues: ${escapeHtml(e.message)}</div>`;
    return;
  }

  const issues = state.issues;
  if (!issues.length) {
    const msg =
      state.pipelineStage === "clarify" || state.pipelineStage === "generate"
        ? '<div class="alert alert-success">✅ No issues detected. Your requirements passed the current analysis checks.</div>'
        : '<div class="alert alert-info">No analysis results yet. Parse and analyze requirements first.</div>';
    container.innerHTML = `<h2>🔍 Issues &amp; Clarification</h2>${renderProgress(state.pipelineStage)}${msg}`;
    return;
  }

  const blocking = issues.filter((i) => i.severity === "blocking" && i.status === "open");
  const warnings = issues.filter((i) => i.severity === "warning" && i.status === "open");
  const resolved = issues.filter((i) => i.status === "answered" || i.status === "assumed");

  const filtered = issues.filter((i) => {
    if (state.issueFilter === "Blocking") return i.severity === "blocking";
    if (state.issueFilter === "Warnings") return i.severity === "warning";
    if (state.issueFilter === "Resolved") return i.status === "answered" || i.status === "assumed";
    return true;
  });

  const statusBanner = blocking.length
    ? `<div class="alert alert-error">🚫 ${blocking.length} blocking issue(s) must be resolved before generating specs.</div>`
    : !issues.some((i) => i.status === "open")
    ? '<div class="alert alert-success">✅ All issues resolved! You can now generate artifacts.</div>'
    : "";

  const cardsHtml = filtered
    .map((iss) => {
      const st = iss.status || "open";
      const sev = iss.severity || "warning";
      const typ = iss.issue_type || "ambiguity";
      const cardCls = st !== "open" ? st : sev;
      const icon = { open: "🔓", answered: "✅", assumed: "💭" }[st] || "";
      const involved = (iss.involved_req_ids || []).join(", ");

      let actionArea = "";
      if (st === "open") {
        actionArea = `
          <div style="margin-top:10px;"><strong>Question:</strong> <em>${escapeHtml(iss.suggested_question)}</em></div>
          <div class="answer-row">
            <input type="text" id="ans_${escapeHtml(iss.issue_id)}" class="input-field" placeholder="Type your answer here..." />
            <button class="primary-btn" onclick="submitAnswer('${escapeHtml(iss.issue_id)}')">Submit</button>
            <button class="secondary-btn" onclick="assumeIssue('${escapeHtml(iss.issue_id)}')">Assume default</button>
          </div>
        `;
      } else if (st === "answered") {
        actionArea = `<div style="margin-top:8px; color:#86efac;">✅ <strong>Answer:</strong> ${escapeHtml(iss.answer || "")}</div>`;
      } else {
        actionArea = `<div style="margin-top:8px; color:#bfdbfe;">💭 <strong>Assumption:</strong> ${escapeHtml(iss.assumption || "default behavior assumed")}</div>`;
      }

      return `
        <div class="issue-card ${cardCls}">
          <div>
            <strong>${icon} ${escapeHtml(iss.issue_id)}</strong>
            <span class="badge badge-${sev}">${sev.toUpperCase()}</span>
            <span class="badge badge-${typ}">${typ.toUpperCase()}</span>
          </div>
          <p style="margin:8px 0 4px;">${escapeHtml(iss.description)}</p>
          <p style="margin:0; color:var(--muted); font-size:0.85em;"><em>Involves: ${escapeHtml(involved)}</em></p>
          ${actionArea}
        </div>
      `;
    })
    .join("");

  const hasResolved = issues.some((i) => i.status !== "open");
  container.innerHTML = `
    <h2>🔍 Issues &amp; Clarification</h2>
    ${renderProgress(state.pipelineStage)}

    <div class="metrics-row">
      <div class="metric-card"><div class="metric-label">🔴 Blocking (open)</div><div class="metric-value">${blocking.length}</div></div>
      <div class="metric-card"><div class="metric-label">🟡 Warnings (open)</div><div class="metric-value">${warnings.length}</div></div>
      <div class="metric-card"><div class="metric-label">✅ Resolved</div><div class="metric-value">${resolved.length}</div></div>
      <div class="metric-card"><div class="metric-label">📊 Total</div><div class="metric-value">${issues.length}</div></div>
    </div>

    ${statusBanner}

    <div style="max-width:220px; margin:14px 0;">
      <label style="font-size:0.85rem; color:var(--muted); display:block; margin-bottom:4px;">Show:</label>
      <select class="input-field" onchange="state.issueFilter=this.value; render();">
        ${["All", "Blocking", "Warnings", "Resolved"]
          .map((o) => `<option ${state.issueFilter === o ? "selected" : ""}>${o}</option>`)
          .join("")}
      </select>
    </div>

    ${cardsHtml}

    <div id="issuesActionFeedback"></div>
    <div class="btn-row" style="margin-top:18px;">
      ${hasResolved ? '<button id="reanalyzeBtn" class="secondary-btn" onclick="reanalyzeProject()">🔄 Re-analyze after answers</button>' : ""}
      ${blocking.length === 0 ? '<button id="genSpecsBtn" class="primary-btn" onclick="generateSpecs()">⚙️ Generate Specifications →</button>' : ""}
    </div>
  `;
}

async function submitAnswer(issueId) {
  const input = document.getElementById(`ans_${issueId}`);
  const ans = (input?.value || "").trim();
  if (!ans) {
    alert("Enter an answer first.");
    return;
  }
  await api(`/projects/${state.projectId}/issues/${encodeURIComponent(issueId)}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer: ans }),
  });
  render();
}

async function assumeIssue(issueId) {
  await api(`/projects/${state.projectId}/issues/${encodeURIComponent(issueId)}/assume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assumption: "default behavior assumed" }),
  });
  render();
}

async function reanalyzeProject() {
  const btn = document.getElementById("reanalyzeBtn");
  const fb = document.getElementById("issuesActionFeedback");
  btn.disabled = true;
  btn.textContent = "Re-analyzing...";
  try {
    const res = await api(`/projects/${state.projectId}/analyze`, { method: "POST" });
    state.issues = res.issues || [];
    render();
  } catch (e) {
    fb.innerHTML = `<div class="alert alert-error">${escapeHtml(e.message)}</div>`;
    btn.disabled = false;
  }
}

async function generateSpecs() {
  const btn = document.getElementById("genSpecsBtn");
  const fb = document.getElementById("issuesActionFeedback");
  btn.disabled = true;
  const startedAt = Date.now();
  const updateGenMsg = () => {
    const secs = Math.floor((Date.now() - startedAt) / 1000);
    btn.innerHTML = `<span class="spinner"></span>Generating OpenAPI, SQL &amp; Test Plan (${secs}s)...`;
    fb.innerHTML = `<div class="alert alert-info" style="margin-top:12px;">Generating OpenAPI YAML, SQL DDL, and Test Plan with LLM and running deterministic validators... (${secs}s elapsed)</div>`;
  };
  updateGenMsg();
  const timer = setInterval(updateGenMsg, 1000);
  try {
    const res = await api(`/projects/${state.projectId}/generate`, { method: "POST" });
    state.artifacts = res.artifacts || [];
    state.pipelineStage = "verify";
    navigate("specs");
  } catch (e) {
    fb.innerHTML = `<div class="alert alert-error">Generation error: ${escapeHtml(e.message)}</div>`;
    btn.disabled = false;
    btn.textContent = "⚙️ Generate Specifications →";
  } finally {
    clearInterval(timer);
  }
}

async function renderSpecs(container) {
  if (!state.projectId) {
    container.innerHTML = '<h2>📄 Generated Specifications</h2><div class="alert alert-warning">Create a project first.</div>';
    return;
  }

  let artifacts = [];
  try {
    artifacts = await api(`/projects/${state.projectId}/artifacts`);
  } catch (e) {
    container.innerHTML = `<h2>📄 Generated Specifications</h2><div class="alert alert-error">Cannot load artifacts: ${escapeHtml(e.message)}</div>`;
    return;
  }

  if (!artifacts.length) {
    container.innerHTML = '<h2>📄 Generated Specifications</h2><div class="alert alert-info">No artifacts yet. Complete the Issues tab and generate specs.</div>';
    return;
  }

  const icons = { openapi: "🔌", sql_ddl: "🗄️", test_plan: "🧪" };
  const titles = { openapi: "OpenAPI 3 Specification", sql_ddl: "SQL DDL Schema", test_plan: "Test Plan" };
  const fnames = { openapi: "openapi.yaml", sql_ddl: "schema.sql", test_plan: "test_plan.json" };

  const blocks = artifacts
    .map((art, idx) => {
      const t = art.artifact_type || "";
      const validBadge = art.is_valid
        ? '<span class="badge badge-ok">✓ VALID</span>'
        : '<span class="badge badge-error">✗ INVALID</span>';
      const errs = (art.validation_errors || [])
        .map((err) => `<div class="alert alert-error">Validation error: ${escapeHtml(err)}</div>`)
        .join("");
      const fname = fnames[t] || "artifact.txt";
      return `
        <section style="margin-bottom:28px;">
          <h3>${icons[t] || "📄"} ${titles[t] || escapeHtml(t)} ${validBadge}</h3>
          ${errs}
          <pre class="code-block"><code>${escapeHtml(art.content || "")}</code></pre>
          <button class="secondary-btn" onclick="downloadArtifact(${idx}, '${fname}')">⬇️ Download ${fname}</button>
        </section>
      `;
    })
    .join("");

  state.artifacts = artifacts;
  container.innerHTML = `
    <h2>📄 Generated Specifications</h2>
    ${renderProgress("verify")}
    ${blocks}
    <a class="primary-btn" style="text-decoration:none; display:inline-block;" href="/projects/${state.projectId}/export">📦 Download all as ZIP</a>
  `;
}

function downloadArtifact(idx, filename) {
  const art = state.artifacts[idx];
  if (!art) return;
  const blob = new Blob([art.content || ""], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function renderTraceability(container) {
  if (!state.projectId) {
    container.innerHTML = '<h2>🔗 Traceability</h2><div class="alert alert-warning">Create a project first.</div>';
    return;
  }

  let trace;
  try {
    trace = await api(`/projects/${state.projectId}/traceability`);
  } catch (e) {
    container.innerHTML = `<h2>🔗 Traceability</h2><div class="alert alert-error">Cannot load traceability: ${escapeHtml(e.message)}</div>`;
    return;
  }

  const links = trace.links || [];
  if (!links.length) {
    container.innerHTML = '<h2>🔗 Traceability</h2><div class="alert alert-info">No traceability data yet. Generate specs first.</div>';
    return;
  }

  const coverage = Number(trace.coverage_pct || 0).toFixed(1);
  const uncovered = trace.uncovered_req_ids || [];
  const rows = links
    .map(
      (l) => `
      <tr>
        <td><code>${escapeHtml(l.req_id)}</code></td>
        <td>${escapeHtml(l.artifact_type)}</td>
        <td>${escapeHtml(l.item_id)}</td>
        <td>${escapeHtml(l.item_label)}</td>
      </tr>`
    )
    .join("");

  const logHtml = (trace.decision_log || [])
    .map(
      (entry) => `
      <details class="expander">
        <summary>🗒️ ${escapeHtml(entry.issue_id)} — ${escapeHtml((entry.resolved_at || "").slice(0, 10))}</summary>
        <p><strong>Question:</strong> ${escapeHtml(entry.question)}</p>
        ${entry.answer ? `<p><strong>Answer:</strong> ${escapeHtml(entry.answer)}</p>` : ""}
        ${entry.assumption ? `<p><strong>Assumption:</strong> ${escapeHtml(entry.assumption)}</p>` : ""}
      </details>`
    )
    .join("");

  container.innerHTML = `
    <h2>🔗 Traceability</h2>
    <div class="metrics-row">
      <div class="metric-card"><div class="metric-label">📊 Test Coverage</div><div class="metric-value">${coverage}%</div></div>
      <div class="metric-card"><div class="metric-label">⚠️ Uncovered REQs</div><div class="metric-value">${uncovered.length}</div></div>
    </div>
    ${uncovered.length ? `<div class="alert alert-warning">Uncovered requirements: ${escapeHtml(uncovered.join(", "))}</div>` : ""}

    <h3>📋 Traceability Matrix</h3>
    <table class="data-table">
      <thead><tr><th>Requirement</th><th>Artifact Type</th><th>Item</th><th>Label</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

    <h3>🕸️ Dependency Graph</h3>
    <div id="traceGraph" style="background:#0d1b2a; border-radius:12px; padding:12px; border:1px solid var(--border); overflow:auto; margin-bottom:24px;"></div>

    ${logHtml ? `<h3>📝 Decision Log</h3>${logHtml}` : ""}
  `;

  drawTraceGraph(links);
}

function drawTraceGraph(links) {
  const host = document.getElementById("traceGraph");
  if (!host) return;
  const reqs = [...new Set(links.map((l) => l.req_id))];
  const items = [];
  const seen = new Set();
  for (const l of links) {
    const key = `${l.artifact_type}::${l.item_id}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({ key, type: l.artifact_type, label: l.item_id.slice(0, 28), full: l.item_label });
    }
  }
  const height = Math.max(260, Math.max(reqs.length, items.length) * 44 + 40);
  const colors = { openapi: "#3b82f6", sql_ddl: "#22c55e", test_plan: "#f59e0b" };

  const reqPos = {};
  reqs.forEach((r, i) => {
    reqPos[r] = { x: 110, y: 36 + i * ((height - 60) / Math.max(1, reqs.length - 1 || 1)) };
  });
  const itemPos = {};
  items.forEach((it, i) => {
    itemPos[it.key] = { x: 640, y: 36 + i * ((height - 60) / Math.max(1, items.length - 1 || 1)) };
  });

  const edgesSvg = links
    .map((l) => {
      const p1 = reqPos[l.req_id];
      const p2 = itemPos[`${l.artifact_type}::${l.item_id}`];
      return `<line x1="${p1.x + 48}" y1="${p1.y}" x2="${p2.x - 10}" y2="${p2.y}" stroke="rgba(148,163,184,0.45)" stroke-width="1.5" />`;
    })
    .join("");

  const reqNodesSvg = reqs
    .map((r) => {
      const p = reqPos[r];
      return `
        <circle cx="${p.x}" cy="${p.y}" r="14" fill="#ef4444" />
        <text x="${p.x - 22}" y="${p.y + 4}" text-anchor="end" fill="#e2e8f0" font-size="12" font-weight="600">${escapeHtml(r)}</text>
      `;
    })
    .join("");

  const itemNodesSvg = items
    .map((it) => {
      const p = itemPos[it.key];
      const c = colors[it.type] || "#94a3b8";
      return `
        <circle cx="${p.x}" cy="${p.y}" r="11" fill="${c}" />
        <text x="${p.x + 18}" y="${p.y + 4}" fill="#e2e8f0" font-size="12">${escapeHtml(it.label)} (${escapeHtml(it.type)})</text>
      `;
    })
    .join("");

  host.innerHTML = `<svg width="960" height="${height}" viewBox="0 0 960 ${height}">${edgesSvg}${reqNodesSvg}${itemNodesSvg}</svg>`;
}

async function renderEvaluation(container) {
  let report = state.evalReport;
  let notice = "";
  if (!report) {
    try {
      report = await api("/evaluate/report");
      state.evalReport = report;
      notice = '<div class="alert alert-success">📋 Cached evaluation report loaded.</div>';
    } catch (_) {
      notice = '<div class="alert alert-info">No evaluation report found. Run evaluation below.</div>';
    }
  }

  container.innerHTML = `
    <h2>📊 Evaluation</h2>
    <p>Run the evaluation suite on all sample inputs with planted flaws.</p>
    ${notice}
    <div id="evalReportHost">${report ? renderEvalReportHtml(report) : ""}</div>
    <button id="runEvalBtn" class="primary-btn" onclick="runEvaluation()">▶️ Run Evaluation Now</button>
    <div id="evalFeedback" style="margin-top:12px;"></div>
  `;
}

function renderEvalReportHtml(report) {
  const overall = report.overall || {};
  const perType = report.per_type || {};
  const types = Object.keys(perType);
  const bars = types
    .map((t) => {
      const m = perType[t] || {};
      const p = Math.round((m.precision || 0) * 100);
      const r = Math.round((m.recall || 0) * 100);
      const f = Math.round((m.f1 || 0) * 100);
      return `
        <div style="margin-bottom:14px;">
          <div style="font-weight:600; margin-bottom:6px;">${escapeHtml(t)}</div>
          <div style="font-size:0.82rem; color:var(--muted); margin-bottom:4px;">Precision ${p}% • Recall ${r}% • F1 ${f}%</div>
          <div style="display:grid; gap:4px;">
            <div style="background:#3b82f6; height:10px; border-radius:4px; width:${p}%;"></div>
            <div style="background:#22c55e; height:10px; border-radius:4px; width:${r}%;"></div>
            <div style="background:#f59e0b; height:10px; border-radius:4px; width:${f}%;"></div>
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <div class="metrics-row">
      <div class="metric-card"><div class="metric-label">OpenAPI Valid Rate</div><div class="metric-value">${((overall.openapi_valid_rate || 0) * 100).toFixed(1)}%</div></div>
      <div class="metric-card"><div class="metric-label">SQL Exec Rate</div><div class="metric-value">${((overall.sql_exec_rate || 0) * 100).toFixed(1)}%</div></div>
      <div class="metric-card"><div class="metric-label">Test Coverage</div><div class="metric-value">${Number(overall.test_coverage_pct || 0).toFixed(1)}%</div></div>
    </div>
    ${types.length ? `<div class="feature-card" style="margin-bottom:16px;"><h4>Detection Precision / Recall / F1 by Issue Type</h4>${bars}</div>` : ""}
    <details class="expander" style="margin-bottom:18px;">
      <summary>📄 Raw Report JSON</summary>
      <pre class="code-block"><code>${escapeHtml(JSON.stringify(report, null, 2))}</code></pre>
    </details>
  `;
}

async function runEvaluation() {
  const btn = document.getElementById("runEvalBtn");
  const fb = document.getElementById("evalFeedback");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Running evaluation...';
  try {
    const res = await api("/evaluate", { method: "POST" });
    if (res.status === "error") {
      fb.innerHTML = `<div class="alert alert-error">Evaluation failed: ${escapeHtml(res.error)}</div>`;
    } else {
      state.evalReport = res;
      document.getElementById("evalReportHost").innerHTML = renderEvalReportHtml(res);
      fb.innerHTML = '<div class="alert alert-success">Evaluation complete!</div>';
    }
  } catch (e) {
    fb.innerHTML = `<div class="alert alert-error">Error: ${escapeHtml(e.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "▶️ Run Evaluation Now";
  }
}

async function renderAdmin(container) {
  if (!state.adminPassword) {
    container.innerHTML = `
      <div class="admin-login-box">
        <h2 class="admin-header" style="margin-top:0;">Admin Login</h2>
        <label for="adminPwdInput" style="display:block; margin-bottom:8px; color:#ffffff;">Password</label>
        <input id="adminPwdInput" type="password" class="input-field" placeholder="Enter admin password" style="margin-bottom:14px;" />
        <button class="primary-btn" onclick="adminLogin()">Login</button>
        <div id="adminLoginErr" style="margin-top:10px;"></div>
      </div>
    `;
    document.getElementById("adminPwdInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") adminLogin();
    });
    return;
  }

  try {
    const data = await api("/admin/dashboard", {
      headers: { "X-Admin-Password": state.adminPassword },
    });

    const listHtml = (data.projects || []).length
      ? data.projects
          .map(
            (p) => `
          <details class="expander">
            <summary>Request #${p.id} - ${escapeHtml(p.name)} (Date: ${escapeHtml(p.created_at)})</summary>
            <h4 style="color:#ffffff; margin:12px 0 6px;">📄 Raw Input from Customer</h4>
            <div class="raw-box">${escapeHtml(p.raw_text || "No raw input provided.")}</div>
            ${
              (p.artifact_types || []).length
                ? `<h4 style="color:#ffffff; margin:10px 0 8px;">📦 Final JSON / ZIP Files</h4>
                   <button class="primary-btn" onclick="downloadAdminZip(${p.id})">Download ZIP for Request #${p.id}</button>`
                : '<div class="alert alert-warning">No artifacts generated yet for this request.</div>'
            }
          </details>`
          )
          .join("")
      : '<div class="alert alert-info">No requests received yet.</div>';

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
        <h2 class="admin-header" style="margin:0;">Admin Dashboard</h2>
        <button class="secondary-btn" onclick="adminLogout()">Logout</button>
      </div>

      <div class="stat-box">
        <h3>Total Website Building Requests Till Date</h3>
        <h1>${data.total_requests}</h1>
      </div>

      <h3>Customer Requests</h3>
      ${listHtml}
    `;
  } catch (e) {
    state.adminPassword = "";
    sessionStorage.removeItem("synapse_admin_pwd");
    renderAdmin(container);
  }
}

async function adminLogin() {
  const pwd = document.getElementById("adminPwdInput")?.value || "";
  const errEl = document.getElementById("adminLoginErr");
  try {
    await api("/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pwd }),
    });
    state.adminPassword = pwd;
    sessionStorage.setItem("synapse_admin_pwd", pwd);
    render();
  } catch (_) {
    errEl.innerHTML = '<div class="alert alert-error">Invalid password. Please try again.</div>';
  }
}

function adminLogout() {
  state.adminPassword = "";
  sessionStorage.removeItem("synapse_admin_pwd");
  render();
}

async function downloadAdminZip(projectId) {
  const res = await fetch(`/admin/projects/${projectId}/zip`, {
    headers: { "X-Admin-Password": state.adminPassword },
  });
  if (!res.ok) {
    alert("Failed to download ZIP.");
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Customer_Request_${projectId}_Files.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

async function render() {
  const container = document.getElementById("viewContainer");
  if (!container) return;
  if (state.page === "home") return renderHome(container);
  if (state.page === "requirements") return renderRequirements(container);
  if (state.page === "issues") return renderIssues(container);
  if (state.page === "specs") return renderSpecs(container);
  if (state.page === "traceability") return renderTraceability(container);
  if (state.page === "evaluation") return renderEvaluation(container);
  if (state.page === "admin") return renderAdmin(container);
}

window.addEventListener("DOMContentLoaded", async () => {
  await loadProjects();
  const hash = (location.hash || "#home").replace("#", "");
  const valid = ["home", "requirements", "issues", "specs", "traceability", "evaluation", "admin"];
  navigate(valid.includes(hash) ? hash : "home");
});
