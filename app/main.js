// Harbor & Home Budget — single-page app with hash routing and localStorage.
// No network requests, no external libraries; charts are hand-drawn inline SVG.
import { SEED } from "./data.js";

const STORAGE_KEY = "harbor-home-budget-v1";
const view = document.getElementById("view");
const modalRoot = document.getElementById("modal-root");

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.transactions) && Array.isArray(parsed.bills)) return parsed;
    }
  } catch (e) { /* bad storage: fall back to the seed data */ }
  return structuredClone(SEED);
}
let state = loadState();
function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const usd = (n) => "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signedUsd = (n) => (n < 0 ? "−" : "") + usd(n);
const category = (id) => state.categories.find((c) => c.id === id) || { id, name: "Other", color: "#9a9a9a", budget: 0 };
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const prettyDate = (d) => { const [y, m, day] = d.split("-"); return `${MONTHS[+m - 1]} ${+day}, ${y}`; };

function monthTotals() {
  let income = 0, expenses = 0;
  for (const t of state.transactions) {
    if (t.type === "income") income += t.amount; else expenses += t.amount;
  }
  return { income, expenses, left: income - expenses, rate: income > 0 ? (income - expenses) / income : 0 };
}
function spentPerCategory() {
  const totals = {};
  for (const t of state.transactions) {
    if (t.type === "expense") totals[t.cat] = (totals[t.cat] || 0) + t.amount;
  }
  return totals;
}
function unpaidBills() {
  return state.bills.filter((b) => !b.paid).sort((a, b) => a.due.localeCompare(b.due));
}

/* ---------------- charts: inline SVG, drawn by hand ---------------- */
function incomeExpenseChart() {
  const W = 640, H = 240, pad = 34, base = H - 30;
  const peak = Math.max(...state.history.map((h) => Math.max(h.income, h.expenses))) * 1.08;
  const slot = (W - pad * 2) / state.history.length;
  let bars = "", labels = "";
  state.history.forEach((h, i) => {
    const x = pad + i * slot;
    const ih = (h.income / peak) * (H - pad - 30);
    const eh = (h.expenses / peak) * (H - pad - 30);
    bars += `<rect x="${(x + slot * 0.18).toFixed(1)}" y="${(base - ih).toFixed(1)}" width="${(slot * 0.28).toFixed(1)}" height="${ih.toFixed(1)}" rx="3" fill="#1f4d3a"><title>${h.month} income ${usd(h.income)}</title></rect>`;
    bars += `<rect x="${(x + slot * 0.52).toFixed(1)}" y="${(base - eh).toFixed(1)}" width="${(slot * 0.28).toFixed(1)}" height="${eh.toFixed(1)}" rx="3" fill="#c96f4a"><title>${h.month} expenses ${usd(h.expenses)}</title></rect>`;
    labels += `<text x="${(x + slot / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="#6f7a72">${h.month}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Monthly income and expenses, June to November 2026">
    <line x1="${pad}" y1="${base}" x2="${W - pad}" y2="${base}" stroke="#e8e0d3" stroke-width="2"/>${bars}${labels}
    <text x="${pad}" y="18" font-size="12" fill="#1f4d3a" font-weight="700">■ Income</text>
    <text x="${pad + 80}" y="18" font-size="12" fill="#c96f4a" font-weight="700">■ Expenses</text></svg>`;
}

function spendingDonut() {
  const spent = spentPerCategory();
  const rows = Object.entries(spent).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  const R = 80, r = 48, cx = 100, cy = 100;
  let angle = -Math.PI / 2, slices = "";
  for (const [cid, v] of rows) {
    const frac = v / total, end = angle + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    const x1 = cx + R * Math.cos(angle), y1 = cy + R * Math.sin(angle);
    const x2 = cx + R * Math.cos(end), y2 = cy + R * Math.sin(end);
    const x3 = cx + r * Math.cos(end), y3 = cy + r * Math.sin(end);
    const x4 = cx + r * Math.cos(angle), y4 = cy + r * Math.sin(angle);
    slices += `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${R} ${R} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} A ${r} ${r} 0 ${large} 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z" fill="${category(cid).color}"><title>${category(cid).name} ${usd(v)}</title></path>`;
    angle = end;
  }
  const legend = rows.map(([cid, v]) =>
    `<div><span class="legend-swatch" style="background:${category(cid).color}"></span>${escapeHtml(category(cid).name)} — <strong>${usd(v)}</strong> (${Math.round(v / total * 100)}%)</div>`).join("");
  return `<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center">
    <svg viewBox="0 0 200 200" width="190" height="190" role="img" aria-label="November spending by category">${slices}
    <text x="100" y="96" text-anchor="middle" font-size="13" fill="#6f7a72">Total spent</text>
    <text x="100" y="116" text-anchor="middle" font-size="16" font-weight="800" fill="#22302a">${usd(total)}</text></svg>
    <div class="donut-legend" style="flex:1;min-width:220px">${legend}</div></div>`;
}

/* ---------------- shared pieces ---------------- */
function transactionRow(t) {
  const c = category(t.cat);
  return `<tr><td>${prettyDate(t.date)}</td>
    <td><strong>${escapeHtml(t.desc)}</strong>${t.note ? `<br><span class="muted small">${escapeHtml(t.note)}</span>` : ""}</td>
    <td><span class="cat-dot" style="background:${c.color}"></span>${escapeHtml(c.name)}</td>
    <td class="num ${t.type === "income" ? "pos" : "neg"}">${t.type === "income" ? "+" : "−"}${usd(t.amount)}</td>
    <td class="num"><button class="btn small secondary" data-edit="${t.id}">Edit</button>
    <button class="btn small secondary" data-del="${t.id}">Delete</button></td></tr>`;
}
function markActiveNav(route) {
  document.querySelectorAll(".navlink").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  const due = unpaidBills().length;
  document.getElementById("bills-pill").textContent = due ? due + " due" : "";
}

/* ---------------- views ---------------- */
function dashboardView() {
  const s = monthTotals(), spent = spentPerCategory();
  const budgetRows = state.categories.filter((c) => c.budget > 0)
    .map((c) => ({ c, spent: spent[c.id] || 0 }))
    .sort((a, b) => b.spent - a.spent).slice(0, 6);
  const recent = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const bills = unpaidBills().slice(0, 3);
  const goals = [...state.goals].sort((a, b) => b.saved / b.target - a.saved / a.target).slice(0, 2);
  const due = unpaidBills();
  return `<div class="topbar"><h1>Good morning, Alvarez family</h1><span class="date">November 2026 · ${state.transactions.length} transactions this month</span></div>
  <div class="grid g4">
    <div class="card stat income"><div class="label">Income</div><div class="value">${usd(s.income)}</div><div class="sub">2 paychecks + freelance + interest</div></div>
    <div class="card stat expense"><div class="label">Expenses</div><div class="value">${usd(s.expenses)}</div><div class="sub">${state.transactions.filter((t) => t.type === "expense").length} purchases &amp; bills</div></div>
    <div class="card stat"><div class="label">Left over</div><div class="value ${s.left >= 0 ? "good" : "warn"}">${signedUsd(s.left)}</div><div class="sub">Savings rate <strong>${Math.round(s.rate * 100)}%</strong> of income</div></div>
    <div class="card stat"><div class="label">Bills due soon</div><div class="value">${due.length}</div><div class="sub">${usd(due.reduce((a, b) => a + b.amount, 0))} unpaid in December</div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>Income vs expenses <span class="muted small">Jun – Nov 2026</span></h2>${incomeExpenseChart()}
      <p class="muted small">November is the strongest month yet: spending is down from October while income held steady.</p></div>
    <div class="card"><h2>Budget vs actual <a class="small" href="#/budget">Plan →</a></h2>
      ${budgetRows.map(({ c, spent: sp }) => {
        const pct = c.budget ? Math.min(100, sp / c.budget * 100) : 0;
        const over = sp > c.budget;
        return `<div class="bar-row"><span>${escapeHtml(c.name)}</span><div class="bar-track"><div class="bar-fill ${over ? "over" : pct > 85 ? "warn" : ""}" style="width:${pct.toFixed(1)}%"></div></div><span class="amt">${usd(sp)} / ${usd(c.budget)}</span></div>`;
      }).join("")}</div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>Recent transactions <a class="small" href="#/transactions">All →</a></h2>
      <div class="table-wrap"><table><tbody>${recent.map(transactionRow).join("")}</tbody></table></div></div>
    <div>
      <div class="card"><h2>Upcoming bills <a class="small" href="#/bills">All bills →</a></h2>
        ${bills.map((b) => `<div class="bill"><div class="grow"><div class="name">${escapeHtml(b.name)}</div><div class="meta">Due ${prettyDate(b.due)} · ${escapeHtml(b.recurring)}</div></div><strong>${usd(b.amount)}</strong></div>`).join("")}</div>
      <div class="card" style="margin-top:16px"><h2>Savings goals <a class="small" href="#/goals">All goals →</a></h2>
        ${goals.map((g) => { const p = Math.min(100, g.saved / g.target * 100);
          return `<div class="goal"><div class="goal-head"><strong>${escapeHtml(g.name)}</strong><span>${usd(g.saved)} of ${usd(g.target)}</span></div><div class="progress" style="margin-top:8px"><div style="width:${p.toFixed(1)}%"></div></div></div>`; }).join("")}</div>
    </div>
  </div>`;
}

function transactionsView(q = "", fcat = "", ftype = "") {
  let list = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (q) list = list.filter((t) => (t.desc + " " + (t.note || "")).toLowerCase().includes(q.toLowerCase()));
  if (fcat) list = list.filter((t) => t.cat === fcat);
  if (ftype) list = list.filter((t) => t.type === ftype);
  const net = list.reduce((s, t) => s + (t.type === "income" ? t.amount : -t.amount), 0);
  return `<div class="topbar"><h1>Transactions</h1><button class="btn" id="add-tx">+ Add transaction</button></div>
  <div class="card"><div class="toolbar">
    <input class="search" id="q" type="search" placeholder="Search description or note…" value="${escapeHtml(q)}" aria-label="Search transactions">
    <select id="fcat" style="max-width:190px" aria-label="Filter by category"><option value="">All categories</option>
      ${state.categories.map((c) => `<option value="${c.id}" ${fcat === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select>
    <select id="ftype" style="max-width:190px" aria-label="Filter by type"><option value="">Income &amp; expenses</option>
      <option value="income" ${ftype === "income" ? "selected" : ""}>Income only</option>
      <option value="expense" ${ftype === "expense" ? "selected" : ""}>Expenses only</option></select>
    <span class="muted small">${list.length} shown · net ${signedUsd(net)}</span></div>
  <div class="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th></th></tr></thead>
  <tbody>${list.length ? list.map(transactionRow).join("") : `<tr><td colspan="5" class="muted">No transactions match. Try clearing the search or filter.</td></tr>`}</tbody></table></div></div>`;
}

function budgetView() {
  const spent = spentPerCategory();
  const planned = state.categories.reduce((s, c) => s + c.budget, 0);
  const spentTotal = Object.values(spent).reduce((s, v) => s + v, 0);
  return `<div class="topbar"><h1>Budget planner — November 2026</h1><span class="muted small">Planned ${usd(planned)} · spent ${usd(spentTotal)}</span></div>
  ${spentTotal > planned
    ? `<div class="callout" style="margin-bottom:16px"><strong>Over budget overall.</strong> Spending is ${usd(spentTotal - planned)} above the plan. Check the categories marked over below.</div>`
    : `<div class="callout green" style="margin-bottom:16px"><strong>On track.</strong> ${usd(planned - spentTotal)} of the plan is still unspent, with 4 days left in November.</div>`}
  <div class="card"><p class="muted">Set a monthly limit for each category. Change a number and press <strong>Save budget</strong> — the dashboard and reports update right away.</p>
  ${state.categories.filter((c) => c.id !== "income").map((c) => {
    const sp = spent[c.id] || 0, pct = c.budget ? sp / c.budget * 100 : 0, over = sp > c.budget;
    return `<div class="bar-row" style="grid-template-columns:150px 1fr 110px 150px">
      <span><span class="cat-dot" style="background:${c.color}"></span>${escapeHtml(c.name)}</span>
      <div><div class="progress"><div class="${over ? "over" : pct > 85 ? "warn" : ""}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>
      <div class="small muted" style="margin-top:4px">${usd(sp)} spent · ${over ? `<span class="badge red">Over by ${usd(sp - c.budget)}</span>` : pct > 85 ? `<span class="badge gold">Almost there</span>` : `${usd(c.budget - sp)} left`}</div></div>
      <span class="amt">${Math.round(pct)}%</span>
      <span><label class="small" for="b-${c.id}">Monthly budget ($)</label><input id="b-${c.id}" data-budget="${c.id}" type="number" min="0" step="5" value="${c.budget}"></span></div>`;
  }).join("")}
  <div style="margin-top:16px;display:flex;gap:10px;align-items:center"><button class="btn" id="save-budget">Save budget</button><span class="muted small" id="budget-msg"></span></div></div>`;
}

function billsView() {
  const unpaid = unpaidBills();
  const paid = state.bills.filter((b) => b.paid);
  const unpaidTotal = unpaid.reduce((s, b) => s + b.amount, 0);
  const billRow = (b) => `<div class="bill"><span class="cat-dot" style="background:${category(b.cat).color}"></span>
    <div class="grow"><div class="name">${escapeHtml(b.name)} ${b.paid ? `<span class="badge">Paid</span>` : ""}</div>
    <div class="meta">Due ${prettyDate(b.due)} · ${escapeHtml(b.recurring)} · ${escapeHtml(b.note)}</div></div>
    <strong>${usd(b.amount)}</strong>
    <button class="btn small ${b.paid ? "secondary" : ""}" data-bill="${b.id}">${b.paid ? "Mark unpaid" : "Mark paid"}</button></div>`;
  return `<div class="topbar"><h1>Bills</h1><span class="muted small">${unpaid.length} unpaid · ${usd(unpaidTotal)} still to pay</span></div>
  <div class="card"><h2>Upcoming</h2>${unpaid.length ? unpaid.map(billRow).join("") : `<p class="muted">All caught up — no unpaid bills.</p>`}</div>
  <div class="card" style="margin-top:16px"><h2>Paid</h2>${paid.length ? paid.map(billRow).join("") : `<p class="muted">Nothing marked paid yet.</p>`}</div>`;
}

function goalsView() {
  const saved = state.goals.reduce((s, g) => s + g.saved, 0);
  const target = state.goals.reduce((s, g) => s + g.target, 0);
  return `<div class="topbar"><h1>Savings goals</h1><button class="btn" id="add-goal">+ New goal</button></div>
  <div class="card" style="margin-bottom:16px"><div class="stat"><div class="label">Total saved toward goals</div>
  <div class="value good">${usd(saved)} <span class="muted small" style="font-size:15px">of ${usd(target)} (${Math.round(saved / target * 100)}%)</span></div>
  <div class="sub">At the current pace of ${usd(685)} a month, the emergency fund is fully funded in about 6 months.</div></div></div>
  <div class="grid g2">${state.goals.map((g) => { const p = Math.min(100, g.saved / g.target * 100);
    return `<div class="card"><div class="goal-head"><h2>${escapeHtml(g.name)}</h2><span class="badge ${p >= 100 ? "" : "grey"}">${Math.round(p)}%</span></div>
    <p class="muted">${escapeHtml(g.note)}</p>
    <div class="progress"><div style="width:${p.toFixed(1)}%"></div></div>
    <p style="margin-top:8px"><strong>${usd(g.saved)}</strong> saved of ${usd(g.target)} · <span class="muted">${usd(g.target - g.saved)} to go</span></p>
    <button class="btn small" data-contribute="${g.id}">Add money</button></div>`; }).join("")}</div>`;
}

function reportsView() {
  const s = monthTotals(), spent = spentPerCategory();
  const top = Object.entries(spent).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<div class="topbar"><h1>Reports — November 2026</h1><button class="btn" id="export-csv">Export transactions (CSV)</button></div>
  <div class="grid g2">
    <div class="card"><h2>Where the money went</h2>${spendingDonut()}</div>
    <div class="card"><h2>Income vs expenses</h2>${incomeExpenseChart()}
      <div class="table-wrap"><table><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Saved</th></tr></thead><tbody>
      ${state.history.map((h) => `<tr><td>${h.month} 2026</td><td class="num pos">${usd(h.income)}</td><td class="num neg">${usd(h.expenses)}</td><td class="num">${usd(h.income - h.expenses)}</td></tr>`).join("")}
      </tbody></table></div></div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Top spending categories</h2>
    <div class="table-wrap"><table><thead><tr><th>Category</th><th class="num">Spent</th><th class="num">Share</th><th class="num">Budget</th></tr></thead><tbody>
    ${top.map(([cid, v]) => `<tr><td><span class="cat-dot" style="background:${category(cid).color}"></span>${escapeHtml(category(cid).name)}</td><td class="num">${usd(v)}</td><td class="num">${Math.round(v / s.expenses * 100)}%</td><td class="num">${usd(category(cid).budget)}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="muted small" style="margin-top:12px">CSV export downloads every transaction in the file, with date, description, category, type, amount and note — ready to open in a spreadsheet.</p>
    <p class="muted small" id="csv-msg"></p></div>`;
}

/* ---------------- modal forms ---------------- */
function showModal(html) {
  modalRoot.innerHTML = `<div class="modal-back" id="modal-back"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  document.getElementById("modal-back").addEventListener("click", (e) => { if (e.target.id === "modal-back") hideModal(); });
}
function hideModal() { modalRoot.innerHTML = ""; }

function transactionForm(t) {
  const editing = Boolean(t);
  const d = t || { date: "2026-11-26", desc: "", cat: "groceries", type: "expense", amount: "", note: "" };
  showModal(`<h2>${editing ? "Edit transaction" : "Add transaction"}</h2>
  <form id="tx-form">
    <div class="field"><label for="f-desc">Description</label><input id="f-desc" required maxlength="80" value="${escapeHtml(d.desc)}" placeholder="e.g. Whole Foods Market"></div>
    <div class="form-grid">
      <div class="field"><label for="f-date">Date</label><input id="f-date" type="date" required value="${escapeHtml(d.date)}"></div>
      <div class="field"><label for="f-amount">Amount ($)</label><input id="f-amount" type="number" min="0.01" step="0.01" required value="${d.amount}"></div>
      <div class="field"><label for="f-cat">Category</label><select id="f-cat">${state.categories.map((c) => `<option value="${c.id}" ${d.cat === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="f-type">Type</label><select id="f-type"><option value="expense" ${d.type === "expense" ? "selected" : ""}>Expense</option><option value="income" ${d.type === "income" ? "selected" : ""}>Income</option></select></div>
    </div>
    <div class="field"><label for="f-note">Note (optional)</label><input id="f-note" maxlength="120" value="${escapeHtml(d.note || "")}" placeholder="What was this for?"></div>
    <div class="modal-actions"><button type="button" class="btn secondary" id="cancel">Cancel</button><button class="btn" type="submit">${editing ? "Save changes" : "Add"}</button></div>
  </form>`);
  document.getElementById("cancel").onclick = hideModal;
  document.getElementById("tx-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const rec = {
      id: t ? t.id : "t" + Date.now().toString(36),
      date: document.getElementById("f-date").value,
      desc: document.getElementById("f-desc").value.trim(),
      cat: document.getElementById("f-cat").value,
      type: document.getElementById("f-type").value,
      amount: Math.round(parseFloat(document.getElementById("f-amount").value) * 100) / 100,
      note: document.getElementById("f-note").value.trim(),
    };
    if (!rec.desc || !(rec.amount > 0) || !rec.date) return;
    if (t) { const i = state.transactions.findIndex((x) => x.id === t.id); state.transactions[i] = rec; }
    else state.transactions.push(rec);
    persist(); hideModal(); render();
  });
}

function goalForm(g) {
  showModal(`<h2>${g ? "Add money to " + escapeHtml(g.name) : "New savings goal"}</h2>
  <form id="goal-form">
    ${g ? `<div class="field"><label for="g-amount">Amount to add ($)</label><input id="g-amount" type="number" min="1" step="1" required value="100"></div>
    <p class="muted small">Currently saved: ${usd(g.saved)} of ${usd(g.target)}.</p>`
    : `<div class="field"><label for="g-name">Goal name</label><input id="g-name" required maxlength="60" placeholder="e.g. New bikes for the kids"></div>
    <div class="form-grid"><div class="field"><label for="g-target">Target amount ($)</label><input id="g-target" type="number" min="1" step="10" required value="1000"></div>
    <div class="field"><label for="g-saved">Already saved ($)</label><input id="g-saved" type="number" min="0" step="10" value="0"></div></div>
    <div class="field"><label for="g-note">Note</label><input id="g-note" maxlength="120" placeholder="Why are you saving for this?"></div>`}
    <div class="modal-actions"><button type="button" class="btn secondary" id="cancel">Cancel</button><button class="btn" type="submit">Save</button></div>
  </form>`);
  document.getElementById("cancel").onclick = hideModal;
  document.getElementById("goal-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (g) {
      g.saved = Math.round((g.saved + parseFloat(document.getElementById("g-amount").value)) * 100) / 100;
    } else {
      state.goals.push({ id: "g" + Date.now().toString(36), name: document.getElementById("g-name").value.trim(),
        target: parseFloat(document.getElementById("g-target").value),
        saved: parseFloat(document.getElementById("g-saved").value) || 0,
        note: document.getElementById("g-note").value.trim() || "A new goal for the household." });
    }
    persist(); hideModal(); render();
  });
}

function exportTransactionsCsv() {
  const quote = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const rows = [["Date", "Description", "Category", "Type", "Amount (USD)", "Note"]];
  for (const t of [...state.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([t.date, quote(t.desc), category(t.cat).name, t.type, t.amount.toFixed(2), quote(t.note || "")]);
  }
  const csv = rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "alvarez-household-transactions-nov-2026.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const msg = document.getElementById("csv-msg");
  if (msg) msg.textContent = `Exported ${state.transactions.length} transactions to alvarez-household-transactions-nov-2026.csv.`;
}

/* ---------------- router ---------------- */
let filters = { q: "", fcat: "", ftype: "" };
function render() {
  const hash = location.hash.replace(/^#\/?/, "");
  const route = hash.split("/")[0] || "";
  markActiveNav(route);
  if (route === "transactions") view.innerHTML = transactionsView(filters.q, filters.fcat, filters.ftype);
  else if (route === "budget") view.innerHTML = budgetView();
  else if (route === "bills") view.innerHTML = billsView();
  else if (route === "goals") view.innerHTML = goalsView();
  else if (route === "reports") view.innerHTML = reportsView();
  else view.innerHTML = dashboardView();
  bindView();
}
function bindView() {
  const addTx = document.getElementById("add-tx");
  if (addTx) addTx.onclick = () => transactionForm(null);
  const q = document.getElementById("q");
  if (q) q.addEventListener("input", (e) => {
    filters.q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const nq = document.getElementById("q");
    if (nq) { nq.focus(); nq.setSelectionRange(pos, pos); }
  });
  const fc = document.getElementById("fcat");
  if (fc) fc.onchange = (e) => { filters.fcat = e.target.value; render(); };
  const ft = document.getElementById("ftype");
  if (ft) ft.onchange = (e) => { filters.ftype = e.target.value; render(); };
  view.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => transactionForm(state.transactions.find((t) => t.id === b.dataset.edit)));
  view.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
    const t = state.transactions.find((x) => x.id === b.dataset.del);
    showModal(`<h2>Delete this transaction?</h2><p><strong>${escapeHtml(t.desc)}</strong> — ${usd(t.amount)} on ${prettyDate(t.date)}. This cannot be undone.</p>
      <div class="modal-actions"><button class="btn secondary" id="cancel">Keep it</button><button class="btn terra" id="confirm-del">Delete</button></div>`);
    document.getElementById("cancel").onclick = hideModal;
    document.getElementById("confirm-del").onclick = () => { state.transactions = state.transactions.filter((x) => x.id !== t.id); persist(); hideModal(); render(); };
  });
  const saveBudget = document.getElementById("save-budget");
  if (saveBudget) saveBudget.onclick = () => {
    document.querySelectorAll("[data-budget]").forEach((inp) => {
      const c = state.categories.find((x) => x.id === inp.dataset.budget);
      if (c) c.budget = Math.max(0, parseFloat(inp.value) || 0);
    });
    persist(); render();
    const m = document.getElementById("budget-msg");
    if (m) m.textContent = "Budget saved.";
  };
  view.querySelectorAll("[data-bill]").forEach((b) => b.onclick = () => {
    const bill = state.bills.find((x) => x.id === b.dataset.bill);
    bill.paid = !bill.paid; persist(); render();
  });
  view.querySelectorAll("[data-contribute]").forEach((b) => b.onclick = () => goalForm(state.goals.find((g) => g.id === b.dataset.contribute)));
  const addGoal = document.getElementById("add-goal");
  if (addGoal) addGoal.onclick = () => goalForm(null);
  const exportBtn = document.getElementById("export-csv");
  if (exportBtn) exportBtn.onclick = exportTransactionsCsv;
}
window.addEventListener("hashchange", render);
render();
