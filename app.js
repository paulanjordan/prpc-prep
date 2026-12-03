/* PRPC Prep — quizzes, spaced-repetition flashcards, timed mock exam, study plan and study guide.
   All progress lives in localStorage on this device (export/import in Settings for backup). */
(() => {
"use strict";

/* ---------- constants ---------- */
const DOMS = [
  ["anat", "Anatomy", 23, "3-anatomy-15"],
  ["phys", "Physiology", 30, "4-physiology-20"],
  ["patho", "Pathophysiology", 30, "5-pathophysiology-20"],
  ["interv", "Interventions", 30, "9-interventions-20"],
  ["tm", "Tests & Measures", 15, "8-tests-measures-10"],
  ["pharm", "Pharmacology", 7, "6-pharmacology-5"],
  ["med", "Medical Interventions & Tests", 8, "7-medical-interventions-tests-5"],
  ["prof", "Professional & Legal", 7, "10-professional-legal-5"],
];
const DN = Object.fromEntries(DOMS.map(d => [d[0], d[1]]));
const ANCHOR = Object.fromEntries(DOMS.map(d => [d[0], d[3]]));
const LS = "prpcPrep.v1", L = "ABCD", EXAM_SEC = 240 * 60;
// 12-week plan from the study guide (§14), counted back from the exam date.
const PLAN = [
  { w: [1], t: "Get the Blueprint/JTA from H&W, take a baseline quiz, make a gap list", d: [], act: "baseline" },
  { w: [2, 3], t: "Physiology: bladder, bowel, sexual, pain, muscle, pregnancy", d: ["phys"] },
  { w: [4, 5, 6], t: "Pathophysiology: UI, POP, bowel, pain/vulvodynia/IC, sexual, OB, neuro, oncology", d: ["patho"] },
  { w: [7, 8], t: "Interventions: behavioral, PFMT, biofeedback, e-stim, manual therapy, pain/relaxation", d: ["interv"] },
  { w: [9], t: "Anatomy (coccyx, pudendal nerve, male anatomy) + Tests & Measures", d: ["anat", "tm"] },
  { w: [10], t: "Pharmacology, medical tests/surgeries, Professional & Legal, lymphedema", d: ["pharm", "med", "prof"] },
  { w: [11], t: "Timed case-based practice exams; review the practice cases in guide §12", d: [], act: "exam" },
  { w: [12], t: "Weak spots, CPG review, rest before the exam", d: [], act: "miss" },
];

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const app = $("#app"), sheet = $("#sheet"), panel = $("#panel");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
const dayNum = k => { const [y, m, d] = k.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const today = () => dayNum(todayKey());
const keyFromNum = n => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const fmtDate = k => new Date(dayNum(k) * 864e5).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmt = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + pad(m) : m) + ":" + pad(x); };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function defaultExamDate() {
  const now = todayKey(), y = new Date().getFullYear();
  for (const [yy, mm] of [[y, 5], [y, 11], [y + 1, 5], [y + 1, 11]]) if (`${yy}-${pad(mm)}-15` >= now) return `${yy}-${pad(mm)}-01`;
}

/* ---------- state ---------- */
const fresh = () => ({ v: 1, set: { examDate: defaultExamDate(), dailyQ: 25, newCards: 20 }, q: {}, cards: {}, custom: [], ex: [], cur: null, days: {}, plan: {} });
let S = fresh();
try { const r = JSON.parse(localStorage.getItem(LS) || "null"); if (r && r.v === 1) S = Object.assign(fresh(), r, { set: Object.assign(fresh().set, r.set) }); } catch (e) { /* start fresh */ }
let saveT = null;
function save(now) {
  clearTimeout(saveT);
  const w = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { toastErr(); } };
  now ? w() : (saveT = setTimeout(w, 300));
}
let warned = false;
function toastErr() { if (!warned) { warned = true; alert("Couldn't save progress: storage is full or blocked (private browsing?). Export a backup from Settings."); } }
function bump(field, n = 1) { const k = todayKey(); const d = S.days[k] || (S.days[k] = { q: 0, c: 0 }); d[field] = (d[field] || 0) + n; }
const dayStat = (k = todayKey()) => S.days[k] || { q: 0, c: 0 };

/* ---------- data ---------- */
let Q = [], BY = {}, GUIDE = "";
const st = id => S.q[id];
function record(id, ok) { const r = S.q[id] || [0, 0, 0]; ok ? r[0]++ : r[1]++; r[2] = ok ? 1 : 0; S.q[id] = r; bump("q"); }
function domStats(code) {
  let n = 0, seen = 0, right = 0, wrong = 0;
  for (const q of Q) { if (code && q.d !== code) continue; n++; const r = st(q.id); if (r) { seen++; r[2] ? right++ : wrong++; } }
  return { n, seen, right, wrong };
}
const missIds = code => Q.filter(q => (!code || q.d === code) && st(q.id) && !st(q.id)[2]).map(q => q.id);
function prioritize(pool) {
  const un = [], wr = [], ok = [];
  for (const q of shuf(pool)) { const r = st(q.id); (!r ? un : !r[2] ? wr : ok).push(q); }
  ok.sort((a, b) => st(a.id)[0] - st(b.id)[0]);
  return un.concat(wr, ok);
}

/* ---------- flashcards (SM-2 style) ---------- */
// Deck = every recall (non-case) question from the bank, answer on the back, plus your own cards.
function deck(code) {
  const out = [];
  for (const q of Q) if (!q.c && (!code || q.d === code)) out.push({ id: "q:" + q.id, d: q.d, f: q.q, a: q.o[0], e: q.e, v: q.v });
  for (const c of S.custom) if (!code || c.d === code) out.push({ id: c.id, d: c.d, f: c.f, a: c.b, e: "", mine: 1 });
  return out;
}
const cardBy = id => { if (id.startsWith("q:")) { const q = BY[id.slice(2)]; return q && { id, d: q.d, f: q.q, a: q.o[0], e: q.e, v: q.v }; } const c = S.custom.find(x => x.id === id); return c && { id, d: c.d, f: c.f, a: c.b, e: "", mine: 1 }; };
function cardCounts(code) {
  const t = today(); let due = 0, nw = 0, learned = 0;
  for (const c of deck(code)) { const s = S.cards[c.id]; if (!s) nw++; else { learned++; if (s.due <= t) due++; } }
  return { due, nw, learned, newLeft: Math.max(0, S.set.newCards - (dayStat().cn || 0)) };
}
function schedule(s, r) {
  s = Object.assign({ ivl: 0, ef: 2.5, reps: 0, lapses: 0 }, s);
  if (r === 1) { s.reps = 0; s.ivl = 0; s.lapses++; s.ef = Math.max(1.3, s.ef - 0.2); }
  else {
    if (r === 2) { s.ivl = Math.max(1, Math.round((s.ivl || 1) * 1.2)); s.ef = Math.max(1.3, s.ef - 0.15); }
    if (r === 3) s.ivl = s.reps === 0 ? 1 : s.reps === 1 ? 3 : Math.round(s.ivl * s.ef);
    if (r === 4) { s.ivl = s.reps === 0 ? 4 : Math.round(Math.max(s.ivl, 1) * s.ef * 1.3); s.ef += 0.15; }
    s.reps++;
  }
  s.ivl = Math.min(s.ivl, 365);
  s.due = today() + s.ivl;
  return s;
}
const ivlLabel = d => d === 0 ? "<10 min" : d < 30 ? d + "d" : Math.round(d / 30) + "mo";

/* ---------- plan ---------- */
function planInfo() {
  const exam = dayNum(S.set.examDate), t = today(), left = exam - t;
  const start = exam - 84; // 12 weeks
  const week = t < start ? 0 : Math.min(12, Math.floor((t - start) / 7) + 1);
  const block = PLAN.find(p => p.w.includes(week));
  return { left, start, week, block };
}
function streak() {
  let n = 0, d = today();
  const active = k => { const s = S.days[k]; return s && ((s.q || 0) + (s.c || 0)) > 0; };
  if (!active(keyFromNum(d))) d--;
  while (active(keyFromNum(d))) { n++; d--; }
  return n;
}

/* ---------- sheets ---------- */
function open(html, bind) { panel.innerHTML = html; sheet.classList.add("on"); bind && bind(); const f = panel.querySelector("button,input"); f && f.focus(); }
function close() { sheet.classList.remove("on"); }
sheet.addEventListener("click", e => { if (e.target === sheet) close(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && sheet.classList.contains("on")) close(); });
const chipGroup = (name, opts, val) => `<div class="chips" data-g="${name}">${opts.map(([v, l]) => `<button class="chip" data-v="${v}" aria-pressed="${v == val}">${esc(l)}</button>`).join("")}</div>`;
function bindChips(state) {
  panel.querySelectorAll("[data-g]").forEach(g => g.querySelectorAll(".chip").forEach(c => c.onclick = () => {
    g.querySelectorAll(".chip").forEach(x => x.setAttribute("aria-pressed", "false"));
    c.setAttribute("aria-pressed", "true"); state[g.dataset.g] = c.dataset.v; state.on && state.on();
  }));
}

/* ---------- router ---------- */
let sess = null, tick = null, fsess = null;
function route() {
  if (sess || fsess) return; // a session is in progress
  const [tab, arg] = (location.hash.slice(1) || "today").split("/");
  document.body.classList.remove("focus");
  document.querySelectorAll("#tabs a").forEach(a => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  ({ today: viewToday, quiz: viewQuiz, cards: viewCards, exam: viewExam, guide: viewGuide }[tab] || viewToday)(arg);
}
window.addEventListener("hashchange", route);
const go = h => { if (location.hash === "#" + h) route(); else location.hash = h; };

/* ---------- Today ---------- */
function viewToday() {
  const p = planInfo(), ds = dayStat(), cc = cardCounts(), all = domStats(), miss = missIds().length;
  const qGoal = S.set.dailyQ, cardGoal = cc.due + Math.min(cc.nw, cc.newLeft) + (ds.c || 0);
  const unseen = all.n - all.seen, pace = p.left > 0 ? Math.ceil(unseen / p.left) : unseen;
  const sk = streak();
  const focus = p.block && p.block.d.length ? p.block.d : null;
  // 8-week activity heat map
  const t = today(), cells = [];
  for (let i = 55; i >= 0; i--) { const s = S.days[keyFromNum(t - i)]; const n = s ? (s.q || 0) + (s.c || 0) : 0; cells.push(`<i class="${n >= 50 ? "l3" : n >= 20 ? "l2" : n > 0 ? "l1" : ""} ${i === 0 ? "td" : ""}" title="${keyFromNum(t - i)}: ${n}"></i>`); }
  app.innerHTML = `<div class="top"><div class="wrap">
    <h1>PRPC Prep</h1>
    <p>${p.left > 0 ? `<b>${p.left}</b> days until your exam window (${fmtDate(S.set.examDate)})` : p.left === 0 ? "Exam window opens today. You've got this." : "Exam date has passed. Set your next one in Settings."}</p>
    <div class="stats">
      <div class="stat"><b>${sk}</b><span>day streak</span></div>
      <div class="stat"><b>${Math.round(all.seen / all.n * 100)}%</b><span>of bank seen</span></div>
      <div class="stat"><b>${all.seen ? Math.round(all.right / all.seen * 100) + "%" : "–"}</b><span>last-try right</span></div>
    </div></div></div>
  <div class="wrap">
    <div class="sec"><h2>Today's goals</h2><div class="goals">
      <button class="goal" id="gq"><div class="lbl">Questions</div><b>${ds.q || 0}</b> <span class="muted">/ ${qGoal}</span><div class="meter"><i style="width:${Math.min(100, (ds.q || 0) / qGoal * 100)}%"></i></div></button>
      <button class="goal" id="gc"><div class="lbl">Flashcards</div><b>${ds.c || 0}</b> <span class="muted">/ ${cardGoal || "–"}</span><div class="meter coral"><i style="width:${cardGoal ? Math.min(100, (ds.c || 0) / cardGoal * 100) : 100}%"></i></div></button>
    </div>
    <p class="small muted" style="margin:8px 2px 0">${unseen ? `To see every question before the exam, aim for about <b>${pace}/day</b> (${unseen} unseen).` : "You've seen every question in the bank. Keep reviewing misses and due cards."}</p></div>

    <div class="sec modes">
      ${S.cur ? `<button class="mode hi" id="resume"><span class="ic">⏱</span><span><b>Resume practice exam</b><small>Question ${S.cur.i + 1} of ${S.cur.ids.length} · ${fmt(S.cur.left)} left</small></span><span class="go">›</span></button>` : ""}
      <button class="mode" id="doQ"><span class="ic">✎</span><span><b>${focus ? "Practice this week's focus" : "Practice a random mix"}</b><small>${focus ? focus.map(c => DN[c]).join(" + ") : "All 8 domains"} · ${Math.max(5, qGoal - (ds.q || 0))} questions</small></span><span class="go">›</span></button>
      <button class="mode" id="doC" ${cc.due + Math.min(cc.nw, cc.newLeft) ? "" : "disabled"}><span class="ic">🂠</span><span><b>Review flashcards${cc.due ? `<span class="pill">${cc.due} due</span>` : ""}</b><small>${cc.due} due · ${Math.min(cc.nw, cc.newLeft)} new today</small></span><span class="go">›</span></button>
      <button class="mode" id="doM" ${miss ? "" : "disabled"}><span class="ic">↻</span><span><b>Review my misses${miss ? `<span class="pill">${miss}</span>` : ""}</b><small>${miss ? "Each clears when you get it right" : "Nothing to review yet"}</small></span><span class="go">›</span></button>
    </div>

    <div class="sec"><h2>Study plan <small>${p.week ? `week ${p.week} of 12` : `starts ${fmtDate(keyFromNum(p.start))}`}</small></h2>
      ${p.week === 0 ? `<div class="box small"><p><b>Foundation phase.</b> Your 12-week plan begins ${fmtDate(keyFromNum(p.start))}. Until then, work through the bank by domain and build a daily flashcard habit, starting with the high-weight domains: Physiology, Pathophysiology, Interventions (20% each).</p></div>` : ""}
      <div class="weeks" style="margin-top:10px">${PLAN.map((b, i) => {
        const now = b.w.includes(p.week), past = p.week > Math.max(...b.w);
        const from = keyFromNum(p.start + (b.w[0] - 1) * 7);
        return `<label class="week ${now ? "now" : ""} ${past ? "past" : ""}"><input type="checkbox" data-plan="${i}" ${S.plan[i] ? "checked" : ""}><span><span class="wk">Week ${b.w.length > 1 ? b.w[0] + "–" + b.w[b.w.length - 1] : b.w[0]} · ${fmtDate(from)}${now ? " · NOW" : ""}</span><br><span class="tx">${esc(b.t)}</span>
        ${now && (b.d.length || b.act) ? `<br><span class="row wrapit" style="margin-top:8px">${b.d.map(c => `<a class="btn sm alt" href="#quiz/${c}">Quiz ${esc(DN[c])}</a><a class="btn sm alt" href="#guide/${ANCHOR[c]}">Read</a>`).join("")}${b.act === "exam" ? `<a class="btn sm" href="#exam">Take a timed exam</a>` : b.act === "miss" ? `<a class="btn sm" href="#quiz/miss">Review misses</a>` : b.act === "baseline" ? `<a class="btn sm" href="#quiz/baseline">Baseline quiz</a>` : ""}</span>` : ""}</span></label>`;
      }).join("")}</div></div>

    <div class="sec"><h2>Mastery by domain</h2>${domBars()}</div>
    <div class="sec"><h2>Last 8 weeks</h2><div class="heat">${cells.join("")}</div><p class="small muted">Each square is a day: questions + flashcards. Today is outlined.</p></div>
    <div class="foot">Progress is saved on this device only. Back it up from Settings.<br><button class="link" id="settings">Settings, exam date and backup</button></div>
  </div>`;
  $("#gq").onclick = $("#doQ").onclick = () => focus ? startPractice(Q.filter(q => focus.includes(q.d)), Math.max(5, qGoal - (ds.q || 0)), "This week's focus") : startPractice(Q, Math.max(5, qGoal - (ds.q || 0)), "Random mix");
  $("#gc").onclick = () => go("cards");
  $("#doC").onclick = () => startCards(null);
  $("#doM").onclick = () => startMisses(null);
  const r = $("#resume"); if (r) r.onclick = () => beginQuiz(S.cur, true);
  app.querySelectorAll("[data-plan]").forEach(c => c.onchange = () => { S.plan[c.dataset.plan] = c.checked; save(); });
  app.querySelectorAll(".drow[data-d]").forEach(b => b.onclick = () => go("quiz/" + b.dataset.d));
  $("#settings").onclick = settingsSheet;
  window.scrollTo(0, 0);
}
function domBars() {
  return `<div class="dom">${DOMS.map(([c, n, w]) => { const x = domStats(c);
    return `<button class="drow" data-d="${c}"><span class="nm">${esc(n)}</span><span class="pc">${x.right}/${x.n} right · ${w} on exam</span><span class="bar"><i class="a" style="width:${x.right / x.n * 100}%"></i><i class="w" style="width:${x.wrong / x.n * 100}%"></i></span></button>`; }).join("")}</div>
    <div class="legend"><span><i style="background:var(--ok)"></i>Right on last try</span><span><i style="background:var(--coral)"></i>Missed on last try</span><span><i style="background:var(--line)"></i>Not seen</span></div>`;
}

/* ---------- Settings ---------- */
function settingsSheet() {
  open(`<h3>Settings</h3><p>The PRPC windows are May 1–15 (apply by Apr 1) and Nov 1–15 (apply by Oct 1).</p>
    <label class="lab" for="sd">Exam date</label><input class="field" type="date" id="sd" value="${S.set.examDate}">
    <label class="lab" for="sq">Daily question goal</label><input class="field" type="number" id="sq" min="5" max="300" value="${S.set.dailyQ}">
    <label class="lab" for="sc">New flashcards per day</label><input class="field" type="number" id="sc" min="0" max="200" value="${S.set.newCards}">
    <button class="btn" id="ok">Save</button>
    <div class="lab">Backup</div><p>Progress is stored in this browser only. Export a file to move it to another device or keep a backup.</p>
    <div class="row"><button class="btn alt grow" id="exp" style="margin:0">Export</button><button class="btn alt grow" id="imp" style="margin:0">Import</button></div>
    <input type="file" id="file" accept="application/json,.json" class="hidden">
    <button class="btn danger" id="rst">Reset all progress</button><button class="btn alt" id="x">Close</button>`, () => {
    $("#x").onclick = close;
    $("#ok").onclick = () => {
      const d = $("#sd").value, q = +$("#sq").value, c = +$("#sc").value;
      if (d) S.set.examDate = d; if (q >= 1) S.set.dailyQ = Math.min(300, q); if (c >= 0) S.set.newCards = Math.min(200, c);
      save(true); close(); route();
    };
    $("#exp").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: "application/json" }));
      a.download = `prpc-prep-backup-${todayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("#imp").onclick = () => $("#file").click();
    $("#file").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const r = JSON.parse(await f.text()); if (!r || r.v !== 1 || typeof r.q !== "object") throw 0;
        if (!confirm("Replace the progress on this device with the backup?")) return;
        S = Object.assign(fresh(), r, { set: Object.assign(fresh().set, r.set) }); save(true); close(); route();
      } catch (err) { alert("That file isn't a PRPC Prep backup."); }
    };
    $("#rst").onclick = () => open(`<h3>Reset all progress?</h3><p>This clears every answer, flashcard schedule, your own cards, exam history and plan checkmarks. It can't be undone. Export a backup first if you might want it.</p><button class="btn danger" id="go">Reset everything</button><button class="btn alt" id="x">Keep my progress</button>`, () => {
      $("#x").onclick = close; $("#go").onclick = () => { const set = S.set; S = fresh(); S.set = set; save(true); close(); route(); };
    });
  });
}

/* ---------- Quiz tab ---------- */
function viewQuiz(arg) {
  const all = domStats(), miss = missIds().length;
  app.innerHTML = `<div class="top"><div class="wrap"><h1>Practice questions</h1><p>${Q.length} questions from your PRPC Quiz bank · ${all.seen} seen · ${miss} to review</p></div></div>
  <div class="wrap">
    <div class="sec modes">
      <button class="mode" id="mix"><span class="ic">⤨</span><span><b>Random mix</b><small>Questions from every domain</small></span><span class="go">›</span></button>
      <button class="mode" id="miss" ${miss ? "" : "disabled"}><span class="ic">↻</span><span><b>Review my misses${miss ? `<span class="pill">${miss}</span>` : ""}</b><small>${miss ? "Each one clears when you get it right" : "Nothing to review yet"}</small></span><span class="go">›</span></button>
      <button class="mode" id="cases"><span class="ic">⚕</span><span><b>Case questions only</b><small>${Q.filter(q => q.c).length} patient scenarios, 25–30% of the real exam</small></span><span class="go">›</span></button>
    </div>
    <div class="sec"><h2>By domain</h2>${domBars()}</div>
  </div>`;
  $("#mix").onclick = () => setup(null);
  $("#miss").onclick = () => startMisses(null);
  $("#cases").onclick = () => setup(null, "case");
  app.querySelectorAll(".drow[data-d]").forEach(b => b.onclick = () => setup(b.dataset.d));
  window.scrollTo(0, 0);
  if (arg === "miss") startMisses(null);
  else if (arg === "baseline") { history.replaceState(null, "", "#quiz"); startPractice(Q, 25, "Baseline quiz"); }
  else if (DN[arg]) setup(arg);
}
function setup(code, type = "all") {
  const s = { n: "25", t: type };
  const pool = () => Q.filter(q => (!code || q.d === code) && (s.t === "all" || (s.t === "case") === !!q.c));
  const label = () => { const p = pool(), x = domStats(code); $("#cnt").textContent = `${p.length} questions available · ${x.seen}/${x.n} seen in ${code ? DN[code] : "the bank"}`; };
  open(`<h3>${code ? esc(DN[code]) : "Random mix"}</h3><p id="cnt"></p>
    <div class="lab">How many?</div>${chipGroup("n", [["10", "10"], ["25", "25"], ["50", "50"], ["all", "All"]], s.n)}
    <div class="lab">Question type</div>${chipGroup("t", [["all", "Both"], ["recall", "Recall"], ["case", "Case"]], s.t)}
    <p class="small" style="margin-top:12px">Unseen questions come first, then ones you missed.</p>
    ${code ? `<a class="btn alt" href="#guide/${ANCHOR[code]}" id="rd">Read this section of the guide</a>` : ""}
    <button class="btn" id="go">Start</button><button class="btn alt" id="x">Cancel</button>`, () => {
    s.on = label; bindChips(s); label();
    $("#x").onclick = close; const rd = $("#rd"); if (rd) rd.onclick = close;
    $("#go").onclick = () => { const p = pool(); if (!p.length) return; close(); startPractice(p, s.n === "all" ? p.length : +s.n, code ? DN[code] : s.t === "case" ? "Case questions" : "Random mix"); };
  });
}
function startPractice(pool, n, title) {
  const p = prioritize(pool).slice(0, n);
  if (p.length) beginQuiz({ mode: "practice", title, ids: shuf(p.map(q => q.id)) });
}
function startMisses(code) {
  const s = { d: "all" }; const ids = () => missIds(s.d === "all" ? null : s.d);
  open(`<h3>Review my misses</h3><p id="cnt"></p><div class="lab">Domain</div>${chipGroup("d", [["all", "All"]].concat(DOMS.filter(d => missIds(d[0]).length).map(d => [d[0], d[1] + " (" + missIds(d[0]).length + ")"])), "all")}
    <button class="btn" id="go">Start review</button><button class="btn alt" id="x">Cancel</button>`, () => {
    s.on = () => $("#cnt").textContent = `${ids().length} questions you missed the last time you saw them.`; bindChips(s); s.on();
    $("#x").onclick = close;
    $("#go").onclick = () => { const i = ids(); if (!i.length) return; close(); beginQuiz({ mode: "review", title: "Review misses", ids: shuf(i) }); };
  });
}

/* ---------- Exam tab ---------- */
function viewExam() {
  const h = S.ex.slice().reverse();
  app.innerHTML = `<div class="top"><div class="wrap"><h1>Mock exam</h1><p>150 questions · 4 hours · weighted like the PRPC blueprint</p></div></div>
  <div class="wrap">
    <div class="sec modes">
      ${S.cur ? `<button class="mode hi" id="resume"><span class="ic">⏱</span><span><b>Resume exam in progress</b><small>Question ${S.cur.i + 1} of ${S.cur.ids.length} · ${fmt(S.cur.left)} left</small></span><span class="go">›</span></button>` : ""}
      <button class="mode" id="full"><span class="ic">⏱</span><span><b>Full 150-question exam</b><small>${DOMS.map(d => d[2] + " " + d[1]).join(", ")}</small></span><span class="go">›</span></button>
      <button class="mode" id="half"><span class="ic">◔</span><span><b>Half exam: 75 questions, 2 hours</b><small>Same weighting, half the length</small></span><span class="go">›</span></button>
    </div>
    <div class="box small"><p><b>Real exam facts:</b> 150 four-option items in 240 minutes (~1.6 min each). 25–30% are patient cases. You can flag and return. The clock keeps running during restroom breaks. The passing score isn't published; you get percent correct by domain.</p></div>
    <div class="sec"><h2>History</h2>${h.length ? `<div class="hist">${h.map(e => `<div><span>${esc(e.date)} · ${e.n} Q · ${fmt(e.used)}</span><b>${e.score}/${e.n} · ${Math.round(e.score / e.n * 100)}%</b></div>`).join("")}</div>` : `<p class="muted small">No exams taken yet. Week 11 of your plan is the time for full timed exams, but an early one makes a good baseline.</p>`}</div>
  </div>`;
  const r = $("#resume"); if (r) r.onclick = () => beginQuiz(S.cur, true);
  $("#full").onclick = () => examSheet(1);
  $("#half").onclick = () => examSheet(0.5);
  window.scrollTo(0, 0);
}
function examSheet(scale) {
  const s = { f: "end" };
  open(`<h3>${scale === 1 ? "150-question" : "75-question"} practice exam</h3><p>About 28% are case questions. ${fmt(EXAM_SEC * scale)} on the clock, which pauses if you leave the app so you can finish later.${S.cur ? " <b>Starting a new exam replaces the one in progress.</b>" : ""}</p>
    <div class="lab">Show answers</div>${chipGroup("f", [["end", "At the end, like the real exam"], ["each", "After each question"]], s.f)}
    <button class="btn" id="go">Start exam</button><button class="btn alt" id="x">Cancel</button>`, () => {
    bindChips(s); $("#x").onclick = close; $("#go").onclick = () => { close(); buildExam(s.f === "each", scale); };
  });
}
function buildExam(instant, scale) {
  let ids = [];
  for (const [c, , n0] of DOMS) {
    const n = Math.max(1, Math.round(n0 * scale)), qs = Q.filter(q => q.d === c);
    const cases = prioritize(qs.filter(q => q.c)), rec = prioritize(qs.filter(q => !q.c));
    const nc = Math.min(cases.length, Math.round(n * .28));
    ids = ids.concat(cases.slice(0, nc).map(q => q.id), rec.slice(0, n - nc).map(q => q.id));
  }
  const ex = { mode: "exam", title: "Exam", ids: shuf(ids), instant, total: Math.round(EXAM_SEC * scale), left: Math.round(EXAM_SEC * scale), flags: [], i: 0, ord: {}, ans: {}, done: {}, right: 0 };
  S.cur = ex; save(true); beginQuiz(ex, true);
}

/* ---------- quiz engine ---------- */
function beginQuiz(s, isExam) {
  sess = s; s.i = s.i || 0; s.ord = s.ord || {}; s.ans = s.ans || {}; s.done = s.done || {}; s.right = s.right || 0;
  document.body.classList.add("focus");
  clearInterval(tick);
  if (isExam) tick = setInterval(() => {
    if (document.hidden || !sess || sess.mode !== "exam") return;
    sess.left--;
    const c = $("#clock"); if (c) { c.textContent = fmt(sess.left); c.classList.toggle("low", sess.left < 900); }
    if (sess.left % 15 === 0) save();
    if (sess.left <= 0) finish();
  }, 1000);
  render();
}
function order(id) { if (!sess.ord[id]) sess.ord[id] = shuf([0, 1, 2, 3]); return sess.ord[id]; }
function render() {
  const s = sess, id = s.ids[s.i], q = BY[id], o = order(id), ex = s.mode === "exam";
  const chosen = s.ans[id], reveal = s.done[id] && (!ex || s.instant);
  const n = s.ids.length, answered = Object.keys(s.ans).length;
  app.innerHTML = `<div class="qbar"><div class="wrap"><button class="ib" id="quit" aria-label="Exit">✕</button>
    <span class="ttl">${esc(s.title)} · ${s.i + 1}/${n}</span>
    ${ex ? `<span class="clock ${s.left < 900 ? "low" : ""}" id="clock">${fmt(s.left)}</span><button class="ib" id="flag" aria-pressed="${s.flags.includes(id)}" aria-label="Flag for review">⚑</button><button class="ib" id="nav" aria-label="All questions">☰</button>` : `<span class="clock">${s.right}✓</span>`}
    </div></div><div class="prog"><i style="width:${(ex ? answered : s.i + (s.done[id] ? 1 : 0)) / n * 100}%"></i></div>
    <div class="wrap"><div class="meta"><span class="tag">${esc(DN[q.d])}</span>${q.c ? '<span class="tag case">Case</span>' : '<span class="tag">Recall</span>'}</div>
    <div class="qtext">${esc(q.q)}</div>
    <div class="opts">${o.map((k, i) => { let cl = ""; if (reveal) { if (k === 0) cl = "ok"; else if (k === chosen) cl = "no"; } else if (k === chosen) cl = "sel";
      return `<button class="opt ${cl}" data-k="${k}" ${reveal ? "disabled" : ""}><span class="bub">${L[i]}</span><span class="t">${esc(q.o[k])}</span></button>`; }).join("")}</div>
    ${reveal ? `<div class="fb ${chosen === 0 ? "good" : "bad"}"><div class="v">${chosen === 0 ? "Correct" : "Not quite: the answer is " + L[o.indexOf(0)]}</div><p>${esc(q.e)}</p>${q.v ? `<div class="verify"><b>Verify:</b> ${esc(q.v)}</div>` : ""}<p class="small" style="margin-top:8px"><a href="#guide/${ANCHOR[q.d]}" id="rdg">Open the ${esc(DN[q.d])} section of the guide</a></p></div>` : ""}
    <div class="dock"><div class="row">${ex ? `<button class="btn alt grow" id="prev" ${s.i ? "" : "disabled"}>Back</button>` : ""}
      <button class="btn grow" id="next" ${!ex && !reveal ? "disabled" : ""}>${s.i === n - 1 ? (ex ? "Submit exam" : "See results") : "Next"}</button></div></div></div>`;
  app.querySelectorAll(".opt").forEach(b => b.onclick = () => pick(+b.dataset.k));
  $("#quit").onclick = quit;
  const rg = $("#rdg"); if (rg) rg.onclick = e => { e.preventDefault(); guidePeek(ANCHOR[q.d]); };
  $("#next").onclick = () => { if (s.i === n - 1) { ex ? submitSheet() : finish(); } else { s.i++; ex && save(); render(); window.scrollTo(0, 0); } };
  if (ex) {
    $("#prev").onclick = () => { s.i--; render(); window.scrollTo(0, 0); };
    $("#flag").onclick = () => { const f = s.flags, k = f.indexOf(id); k < 0 ? f.push(id) : f.splice(k, 1); save(); render(); };
    $("#nav").onclick = navSheet;
  }
}
function pick(k) {
  const s = sess, id = s.ids[s.i], ex = s.mode === "exam";
  if (s.done[id] && (!ex || s.instant)) return;
  s.ans[id] = k;
  if (!ex || s.instant) { s.done[id] = 1; if (k === 0) s.right++; record(id, k === 0); }
  save(); render();
  if (!ex || s.instant) { const fb = app.querySelector(".fb"); fb && fb.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }); }
}
document.addEventListener("keydown", e => {
  if (sheet.classList.contains("on") || e.target.matches("input,textarea")) return;
  if (sess) {
    const i = "1234".indexOf(e.key);
    if (i >= 0) { const b = app.querySelectorAll(".opt")[i]; b && !b.disabled && b.click(); }
    else if (e.key === "Enter") { const n = $("#next"); n && !n.disabled && n.click(); }
  } else if (fsess) {
    if (e.key === " " || e.key === "Enter") { const b = $("#show"); if (b) { e.preventDefault(); b.click(); } }
    else if ("1234".includes(e.key)) { const b = $(`.rate .r${e.key}`); b && b.click(); }
  }
});
function navSheet() {
  const s = sess;
  open(`<h3>All questions</h3><p>${Object.keys(s.ans).length} answered · ${s.flags.length} flagged</p>
    <div class="grid">${s.ids.map((id, i) => `<button class="cell ${s.ans[id] != null ? "an" : ""} ${s.flags.includes(id) ? "fl" : ""} ${i === s.i ? "cur" : ""}" data-i="${i}">${i + 1}</button>`).join("")}</div>
    <div class="legend"><span><i style="background:var(--rose);border:1.5px solid var(--plum)"></i>Answered</span><span><i style="background:var(--coral);border-radius:50%"></i>Flagged</span></div>
    <button class="btn" id="sub">Submit exam</button><button class="btn alt" id="x">Close</button>`, () => {
    panel.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { s.i = +b.dataset.i; close(); render(); window.scrollTo(0, 0); });
    $("#x").onclick = close; $("#sub").onclick = () => { close(); submitSheet(); };
  });
}
function submitSheet() {
  const s = sess, un = s.ids.length - Object.keys(s.ans).length;
  open(`<h3>Submit your exam?</h3><p>${un ? plural(un, "question") + " unanswered will be marked wrong. " : ""}${s.flags.length ? s.flags.length + " flagged. " : ""}You have ${fmt(s.left)} left.</p><button class="btn" id="go">Submit</button><button class="btn alt" id="x">Keep working</button>`,
    () => { $("#x").onclick = close; $("#go").onclick = () => { close(); finish(); }; });
}
function leave() { sess = null; clearInterval(tick); document.body.classList.remove("focus"); route(); }
function quit() {
  const s = sess;
  if (s.mode === "exam") { save(true); leave(); return; }
  const done = Object.keys(s.done).length; if (!done) { leave(); return; }
  open(`<h3>Leave this set?</h3><p>Your ${plural(done, "answer")} ${done > 1 ? "are" : "is"} already saved.</p><button class="btn" id="go">See results so far</button><button class="btn alt" id="h">Leave</button><button class="btn alt" id="x">Keep going</button>`,
    () => { $("#x").onclick = close; $("#h").onclick = () => { close(); leave(); }; $("#go").onclick = () => { close(); finish(); }; });
}
function finish() {
  const s = sess; clearInterval(tick); const ex = s.mode === "exam"; let ids = s.ids;
  if (ex) { if (!s.instant) for (const id of ids) if (s.ans[id] != null) record(id, s.ans[id] === 0); S.cur = null; }
  else ids = ids.filter(id => s.done[id]);
  const right = ids.filter(id => s.ans[id] === 0), wrong = ids.filter(id => s.ans[id] !== 0);
  const byD = DOMS.map(([c, n]) => { const t = ids.filter(id => BY[id].d === c); return { c, n, t: t.length, r: t.filter(id => s.ans[id] === 0).length }; }).filter(x => x.t);
  const total = s.total || EXAM_SEC;
  if (ex) { S.ex.push({ date: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }), score: right.length, n: ids.length, used: total - s.left }); S.ex = S.ex.slice(-30); }
  save(true); sess = null;
  const pct = ids.length ? Math.round(right.length / ids.length * 100) : 0;
  const weakest = byD.slice().sort((a, b) => a.r / a.t - b.r / b.t)[0];
  app.innerHTML = `<div class="top"><div class="wrap"><div class="big">${pct}%</div><p>${right.length} of ${ids.length} right${ex ? " · time used " + fmt(total - s.left) : ""}</p></div></div>
  <div class="wrap"><div class="sec"><h2>By domain</h2><div class="dom">${byD.map(x => `<div class="drow"><span class="nm">${esc(x.n)}</span><span class="pc">${x.r}/${x.t} · ${Math.round(x.r / x.t * 100)}%</span><span class="bar"><i class="a" style="width:${x.r / x.t * 100}%"></i><i class="w" style="width:${(x.t - x.r) / x.t * 100}%"></i></span></div>`).join("")}</div>
    ${weakest && byD.length > 1 && weakest.r < weakest.t ? `<p class="small muted">Weakest here: <b>${esc(weakest.n)}</b>. <a href="#guide/${ANCHOR[weakest.c]}">Reread that section</a>.</p>` : ""}</div>
  ${wrong.length ? `<div class="sec"><h2>Missed (${wrong.length})</h2>${wrong.map(id => { const q = BY[id], a = s.ans[id]; return `<details class="miss"><summary>${esc(q.q)}</summary><div class="body">
    ${a == null ? '<p class="yours">Not answered</p>' : `<p class="yours">Your answer: ${esc(q.o[a])}</p>`}<p class="right">Correct: ${esc(q.o[0])}</p><p>${esc(q.e)}</p>${q.v ? `<div class="verify"><b>Verify:</b> ${esc(q.v)}</div>` : ""}</div></details>`; }).join("")}</div>` : '<div class="sec"><h2>No misses in this set.</h2></div>'}
  <div class="dock" style="position:static">${wrong.length ? '<button class="btn" id="rev">Review these misses now</button>' : ""}<button class="btn alt" id="home">Done</button></div></div>`;
  const rv = $("#rev"); if (rv) rv.onclick = () => beginQuiz({ mode: "review", title: "Review misses", ids: shuf(wrong) });
  $("#home").onclick = leave;
  window.scrollTo(0, 0);
}

/* ---------- Cards tab ---------- */
function viewCards() {
  const cc = cardCounts(), total = deck().length;
  app.innerHTML = `<div class="top"><div class="wrap"><h1>Flashcards</h1><p>${total} cards · spaced repetition: cards you know come back less often</p>
    <div class="stats"><div class="stat"><b>${cc.due}</b><span>due now</span></div><div class="stat"><b>${Math.min(cc.nw, cc.newLeft)}</b><span>new today</span></div><div class="stat"><b>${cc.learned}</b><span>learned</span></div></div></div></div>
  <div class="wrap">
    <div class="sec modes">
      <button class="mode hi" id="all" ${cc.due + Math.min(cc.nw, cc.newLeft) ? "" : "disabled"}><span class="ic">🂠</span><span><b>Study all decks</b><small>${cc.due + Math.min(cc.nw, cc.newLeft) ? `${cc.due} reviews + ${Math.min(cc.nw, cc.newLeft)} new` : "All caught up. Come back tomorrow."}</small></span><span class="go">›</span></button>
      <button class="mode" id="add"><span class="ic">＋</span><span><b>Add your own card</b><small>${S.custom.length ? plural(S.custom.length, "card") + " of your own" : "Mnemonics, numbers, things you keep forgetting"}</small></span><span class="go">›</span></button>
    </div>
    <div class="sec"><h2>Decks by domain</h2><div class="dom">${DOMS.map(([c, n]) => { const k = cardCounts(c), t = deck(c).length;
      return `<button class="drow" data-d="${c}"><span class="nm">${esc(n)}</span><span class="pc">${k.due} due · ${k.learned}/${t} learned</span><span class="bar"><i class="a" style="width:${t ? k.learned / t * 100 : 0}%"></i></span></button>`; }).join("")}</div></div>
    ${S.custom.length ? `<div class="sec"><h2>Your cards</h2>${S.custom.slice().reverse().map(c => `<details class="miss"><summary>${esc(c.f)}</summary><div class="body"><p class="right">${esc(c.b)}</p><p class="small muted">${esc(DN[c.d])}</p><button class="btn sm alt" data-del="${c.id}">Delete</button></div></details>`).join("")}</div>` : ""}
    <p class="small muted">Cards come from the recall questions in your quiz bank: question on the front, answer and explanation on the back. ${S.set.newCards} new cards a day (change in Settings on the Today tab).</p>
  </div>`;
  $("#all").onclick = () => startCards(null);
  $("#add").onclick = addCard;
  app.querySelectorAll(".drow[data-d]").forEach(b => b.onclick = () => startCards(b.dataset.d));
  app.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { if (!confirm("Delete this card?")) return; S.custom = S.custom.filter(c => c.id !== b.dataset.del); delete S.cards[b.dataset.del]; save(true); route(); });
  window.scrollTo(0, 0);
}
function addCard() {
  const s = { d: "anat" };
  open(`<h3>Add a flashcard</h3>
    <label class="lab" for="ff">Front</label><textarea class="field" id="ff" placeholder="e.g. PNTML cutoff for pudendal neuropathy?"></textarea>
    <label class="lab" for="fb">Back</label><textarea class="field" id="fb" placeholder="e.g. ≥2.2 msec"></textarea>
    <div class="lab">Domain</div>${chipGroup("d", DOMS.map(d => [d[0], d[1]]), s.d)}
    <button class="btn" id="ok">Add card</button><button class="btn alt" id="x">Cancel</button>`, () => {
    bindChips(s); $("#x").onclick = close;
    $("#ok").onclick = () => { const f = $("#ff").value.trim(), b = $("#fb").value.trim(); if (!f || !b) return;
      S.custom.push({ id: "u:" + Date.now().toString(36), d: s.d, f, b }); save(true); close(); route(); };
  });
}
function startCards(code) {
  const t = today(), d = deck(code), due = [], nw = [];
  for (const c of d) { const s = S.cards[c.id]; if (!s) nw.push(c.id); else if (s.due <= t) due.push(c.id); }
  const q = shuf(due).concat(nw.slice(0, Math.max(0, S.set.newCards - (dayStat().cn || 0))));
  if (!q.length) { alert("Nothing due in this deck right now."); return; }
  fsess = { title: code ? DN[code] : "All decks", q, done: 0, shown: false, again: 0 };
  document.body.classList.add("focus");
  renderCard();
}
function renderCard() {
  const s = fsess;
  if (!s.q.length) return cardsDone();
  const c = cardBy(s.q[0]); if (!c) { s.q.shift(); return renderCard(); }
  const st0 = S.cards[c.id], isNew = !st0;
  const prev = r => ivlLabel(schedule(st0, r).ivl);
  app.innerHTML = `<div class="qbar"><div class="wrap"><button class="ib" id="quit" aria-label="Exit">✕</button><span class="ttl">${esc(s.title)}</span><span class="clock">${s.q.length} left</span></div></div>
  <div class="prog"><i style="width:${s.done / (s.done + s.q.length) * 100}%"></i></div>
  <div class="wrap"><div class="meta"><span class="tag">${esc(DN[c.d])}</span>${isNew ? '<span class="tag case">New</span>' : ""}${c.mine ? '<span class="tag">Your card</span>' : ""}</div>
  <div class="fc"><div class="fcard"><div class="front">${esc(c.f)}</div>
    ${s.shown ? `<div class="back"><div class="ans">${esc(c.a)}</div>${c.e ? `<div class="exp">${esc(c.e)}</div>` : ""}${c.v ? `<div class="verify"><b>Verify:</b> ${esc(c.v)}</div>` : ""}</div>` : `<p class="muted small" style="margin-top:auto">Say the answer to yourself, then reveal it.</p>`}
  </div></div>
  <div class="dock">${s.shown ? `<div class="rate">
      <button class="r1" data-r="1">Again<small>${prev(1)}</small></button><button class="r2" data-r="2">Hard<small>${prev(2)}</small></button>
      <button class="r3" data-r="3">Good<small>${prev(3)}</small></button><button class="r4" data-r="4">Easy<small>${prev(4)}</small></button></div>`
    : `<button class="btn" id="show" style="margin:0">Show answer</button>`}</div></div>`;
  $("#quit").onclick = () => { fsess = null; document.body.classList.remove("focus"); route(); };
  const sh = $("#show"); if (sh) sh.onclick = () => { s.shown = true; renderCard(); };
  app.querySelectorAll("[data-r]").forEach(b => b.onclick = () => rate(c.id, +b.dataset.r, isNew));
}
function rate(id, r, isNew) {
  const s = fsess;
  S.cards[id] = schedule(S.cards[id], r);
  bump("c"); if (isNew) bump("cn");
  s.q.shift(); s.shown = false;
  if (r === 1) { s.q.splice(Math.min(3, s.q.length), 0, id); s.again++; } else s.done++;
  save(); renderCard(); window.scrollTo(0, 0);
}
function cardsDone() {
  const s = fsess; fsess = null;
  app.innerHTML = `<div class="top"><div class="wrap"><div class="big">✓</div><p>${plural(s.done, "card")} reviewed${s.again ? ` · ${s.again} relearned` : ""}. Nice work.</p></div></div>
  <div class="wrap"><div class="box small" style="margin-top:20px"><p>Cards you marked Good or Easy will come back in a few days, then at longer and longer gaps. Missed ones come back sooner.</p></div><button class="btn" id="home">Done</button></div>`;
  $("#home").onclick = () => { document.body.classList.remove("focus"); route(); };
}

/* ---------- Guide tab ---------- */
let guideTerm = "";
function viewGuide(anchor) {
  app.innerHTML = `<div class="gtools"><div class="wrap">
    <input class="field" type="search" id="gs" placeholder="Search the study guide (e.g. PNTML, Nantes, POP-Q)" value="${esc(guideTerm)}" aria-label="Search the study guide">
    <div class="chips" id="toc"></div><p class="small muted hidden" id="gcount" style="margin:6px 0 0"></p></div></div>
    <div class="wrap"><h1 style="margin:18px 0 0;font-size:26px">PRPC Study Guide</h1><article class="guide" id="guide"></article></div>`;
  const g = $("#guide");
  fillGuide(g);
  $("#toc").innerHTML = [...g.querySelectorAll("h2")].map(h => `<a class="chip" href="#guide/${h.id}">${esc(h.textContent.replace(/\s*\(.*$/, "").replace(/^(\d+)\.\s*/, "$1 ").replace(/\b([A-Z])([A-Z&]+)\b/g, (m, a, b) => a + b.toLowerCase()))}</a>`).join("");
  const gs = $("#gs"); let tmr;
  gs.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { guideTerm = gs.value.trim(); searchGuide(); }, 200); };
  if (guideTerm) searchGuide();
  if (anchor) { const el = document.getElementById(anchor); if (el) { el.scrollIntoView(); return; } }
  window.scrollTo(0, 0);
}
function fillGuide(g) {
  g.innerHTML = GUIDE;
  // practice buttons under each domain heading
  for (const [c, n, , a] of DOMS) {
    const h = g.querySelector("#" + CSS.escape(a)); if (!h) continue;
    const div = document.createElement("div"); div.className = "gpractice";
    div.innerHTML = `<a class="btn sm" href="#quiz/${c}">Quiz ${esc(n)}</a><button class="btn sm alt" data-fc="${c}">Flashcards</button>`;
    h.after(div);
  }
  g.querySelectorAll("[data-fc]").forEach(b => b.onclick = () => startCards(b.dataset.fc));
}
function searchGuide() {
  const g = $("#guide"), term = guideTerm.toLowerCase(), cnt = $("#gcount");
  fillGuide(g); // reset
  if (term.length < 2) { cnt.classList.add("hidden"); return; }
  let hits = 0;
  const kids = [...g.children];
  let lastH2 = null, lastH3 = null;
  const keep = new Set();
  for (const el of kids) {
    if (el.tagName === "H2") { lastH2 = el; lastH3 = null; continue; }
    if (el.tagName === "H3") { lastH3 = el; continue; }
    if (el.textContent.toLowerCase().includes(term)) { keep.add(el); lastH2 && keep.add(lastH2); lastH3 && keep.add(lastH3); }
  }
  for (const el of kids) if (!keep.has(el)) el.classList.add("hidden");
  // highlight
  const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const reT = new RegExp(re.source, "i");
  const walker = document.createTreeWalker(g, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) if (reT.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
  for (const nd of nodes) {
    re.lastIndex = 0; const frag = document.createDocumentFragment(); let last = 0, m, v = nd.nodeValue;
    while ((m = re.exec(v))) { frag.append(v.slice(last, m.index)); const mk = document.createElement("mark"); mk.textContent = m[0]; frag.append(mk); last = m.index + m[0].length; hits++; }
    frag.append(v.slice(last)); nd.replaceWith(frag);
  }
  cnt.classList.remove("hidden");
  cnt.textContent = hits ? `${(hits === 1 ? "1 match" : hits + " matches")} for “${guideTerm}”` : `No matches for “${guideTerm}”`;
  const first = g.querySelector("mark"); if (first) first.scrollIntoView({ block: "center" });
}
function guidePeek(anchor) {
  // open the guide section in a sheet without losing the quiz
  const tmp = document.createElement("div"); tmp.innerHTML = GUIDE;
  const h = tmp.querySelector("#" + CSS.escape(anchor)); if (!h) return;
  let html = h.outerHTML, el = h.nextElementSibling;
  while (el && el.tagName !== "H2") { html += el.outerHTML; el = el.nextElementSibling; }
  open(`<div class="guide">${html}</div><button class="btn" id="x">Back to the question</button>`, () => { $("#x").onclick = close; });
}

/* ---------- boot ---------- */
document.addEventListener("visibilitychange", () => { if (document.hidden) save(true); });
Promise.all([fetch("data/questions.json").then(r => { if (!r.ok) throw 0; return r.json(); }), fetch("data/guide.html").then(r => { if (!r.ok) throw 0; return r.text(); })])
  .then(([q, g]) => {
    Q = q; BY = Object.fromEntries(Q.map(x => [x.id, x])); GUIDE = g;
    if (S.cur && !S.cur.ids.every(id => BY[id])) S.cur = null;
    route();
  })
  .catch(() => { app.innerHTML = `<div class="top"><div class="wrap"><h1>PRPC Prep</h1><p>The study content didn't load. Check your connection and reopen the app.</p></div></div>`; });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
