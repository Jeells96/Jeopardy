// Host console ("Jaren's View"): the stage (safe to mirror on the projector) plus a
// guided control dock, a settings drawer, and modals.
import { esc, money, cls } from "./util.js";
import * as E from "../engine.js";
import { stage, tn, roundLabel } from "./stage.js";
import { hostSteps, renderButtons } from "./dock.js";
import { minisTab, miniModal } from "./minis.js";

export function renderHost(G) {
  const S = G.S;
  const steps = hostSteps(G);
  const last = (S.history || [])[S.history.length - 1];
  const undoTip = last ? `${last.delta > 0 ? "+" : "−"}${money(Math.abs(last.delta)).replace("-", "")} ${tn(G, last.team)}` : "";
  return `<div class="host">
    <header class="hbar">
      <div class="hbrand">🎅 <span>Jaren's Control</span></div>
      <div class="hround">${esc(roundLabel(S))}</div>
      <div class="hspacer"></div>
      <button class="hbtn" data-action="act" data-p='{"name":"undo","p":{}}'${last ? "" : " disabled"} title="Undo the last score change">↶ Undo${last ? ` <small>${esc(undoTip)}</small>` : ""}</button>
      <button class="${cls("hbtn", G.soundOn && "on")}" data-action="toggle-sound" title="Sound on this screen">${G.soundOn ? "🔊 Sound on" : "🔇 Sound off"}</button>
      <a class="hbtn" href="#/board" target="_blank" rel="noopener" title="Open the projector board in a new tab">📺 Board</a>
      <a class="hbtn" href="#/remote" target="_blank" rel="noopener" title="Open the host remote (answers + controls) on your phone">📱 Remote</a>
      <button class="hbtn" data-action="fullscreen" title="Fullscreen">⛶</button>
      <button class="hbtn" data-action="drawer" data-p='{"tab":"game"}' title="Settings">⚙ Settings</button>
    </header>
    ${stage(G, { host: true, pick: true })}
    <div class="dock">
      <div class="dock-status">${steps.status}</div>
      ${steps.panel ? `<div class="dock-panel">${steps.panel}</div>` : ""}
      <div class="dock-buttons">${renderButtons(steps.buttons)}</div>
    </div>
    ${drawer(G)}
    ${modal(G)}
  </div>`;
}

// ---------------- settings drawer ----------------
export function drawer(G) {
  const open = !!G.ui.drawer;
  const tab = G.ui.drawerTab || "game";
  const nMinis = E.minisOf(G.S).list.length;
  const tabs = [["game", "Game"], ["minis", `Mini games${nMinis ? ` (${nMinis})` : ""}`], ["questions", "Questions"], ["players", `Players (${G.P.length})`], ["help", "Help"]];
  let body = "";
  if (tab === "game") body = gameTab(G);
  else if (tab === "minis") body = minisTab(G);
  else if (tab === "questions") body = questionsTab(G);
  else if (tab === "players") body = playersTab(G);
  else body = helpTab();
  return `<div class="${cls("scrim", open && "open")}" data-action="drawer-close"></div>
  <aside class="${cls("drawer", open && "open")}" aria-hidden="${!open}"${open ? "" : " inert"}>
    <div class="drawer-head"><span>⚙ Settings</span><button class="iconbtn" data-action="drawer-close" title="Close">✕</button></div>
    <nav class="tabs">${tabs.map(([k, l]) => `<button class="${cls("tab", tab === k && "on")}" data-action="drawer" data-p='{"tab":"${k}"}'>${l}</button>`).join("")}</nav>
    <div class="drawer-body">${body}</div>
  </aside>`;
}

function num(id, label, value, min, max, hint) {
  return `<label class="field"><span>${label}</span>
    <input type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}" data-change="setting" data-key="${id}">
    ${hint ? `<small>${hint}</small>` : ""}</label>`;
}
function toggle(id, label, on, hint) {
  return `<label class="field field--toggle"><input type="checkbox" data-change="setting-bool" data-key="${id}"${on ? " checked" : ""}>
    <span>${label}${hint ? `<small>${hint}</small>` : ""}</span></label>`;
}

function gameTab(G) {
  const S = G.S;
  const st = S.settings || E.DEFAULT_SETTINGS;
  const fq = E.finalClue(G.Q);
  return `
  <section class="sect"><h4>Teams</h4>
    ${E.TEAMS.map((t) => `<label class="field"><span class="dot ${t}"></span><input value="${esc(tn(G, t))}" maxlength="24" data-change="team-name" data-team="${t}" aria-label="Team name"></label>`).join("")}
  </section>
  <section class="sect"><h4>Timers <small>(seconds)</small></h4>
    <div class="grid2">
      ${num("answerSeconds", "Answer time", st.answerSeconds, 3, 120, "After someone buzzes")}
      ${num("ddSeconds", "Daily Double", st.ddSeconds || 30, 5, 180, "The team has longer — it's their wager")}
      ${num("finalSeconds", "Final Jeopardy", st.finalSeconds, 10, 300, "Think time — 62 s is the song played twice")}
      ${num("questionSeconds", "Question clock", st.questionSeconds === undefined ? 60 : st.questionSeconds, 0, 600, "A clock on the big screen from when a question goes up (0 = off). Nothing happens when it ends.")}
      ${num("buzzWindowSeconds", "Buzz-in window", st.buzzWindowSeconds, 0, 120, "0 = unlimited")}
      ${num("reboundSeconds", "Steal time", st.reboundSeconds || 30, 5, 120, "After a miss or time-out, the other team gets this long to buzz in")}
      ${num("readSeconds", "Auto-open buzzers", st.readSeconds, 0, 30, "0 = I'll open them")}
    </div>
  </section>
  <section class="sect"><h4>Rules</h4>
    ${toggle("autoRebound", "Auto-rebound", st.autoRebound, "After a miss, the other team can buzz in right away")}
    ${toggle("finalNeedsPositive", "Official Final Jeopardy rule", st.finalNeedsPositive, "Only teams above $0 can play Final")}
    ${toggle("playersRename", "Teams can rename themselves", st.playersRename !== false, "From their phones, until Jeopardy starts")}
    ${toggle("teamBuzzers", "One buzzer per team", st.teamBuzzers, "Instead of everybody's phone: give each team's buzzer to one phone in Settings → Players. The awards that come from buzzing in aren't given.")}
  </section>
  <section class="sect"><h4>🌟 North Pole Awards <small>on the final-scores screen</small></h4>
    <div class="awlist">${E.AWARDS.map((a) => {
      const on = E.awardOn(S, a.id);
      return `<div class="awrow${on ? "" : " off"}" data-key="aw-${a.id}">
        <label class="awtick" title="Give this award"><input type="checkbox"${on ? " checked" : ""} data-change="award-on" data-id="${a.id}"><span class="aw-ico">${a.icon}</span><span class="aw-name">${esc(a.title)}<small>${esc(a.about)}</small></span></label>
        <label class="awprize${E.awardPrize(S, a.id) ? " on" : ""}" title="The winner gets a scratch-it"><input type="checkbox"${E.awardPrize(S, a.id) ? " checked" : ""}${on ? "" : " disabled"} data-change="award-prize" data-id="${a.id}"><span>🎟</span></label>
      </div>`;
    }).join("")}</div>
    <small class="muted">Untick an award to leave it out. Tick 🎟 and the winner gets a <b>scratch-it</b> — the board, their phone and your controls all say who to hand one to. The same person can win as many awards as they earn.</small>
  </section>
  <section class="sect"><h4>Scores</h4>
    ${E.TEAMS.map((t) => `<div class="field-row"><span class="dot ${t}"></span><span class="grow">${esc(tn(G, t))}</span><b>${money(S.scores[t])}</b><button class="btn ghost sm" data-action="score-panel" data-team="${t}">Adjust</button></div>`).join("")}
  </section>
  <section class="sect"><h4>Jump to</h4>
    <div class="btnrow">
      ${S.phase === "board" || S.phase === "lobby" ? `<button class="btn ghost sm" data-action="act" data-p='{"name":"minisStart","p":{},"then":"drawer"}'>🎯 Mini games</button>` : ""}
      ${S.phase !== "lobby" && fq && S.phase !== "final" ? `<button class="btn ghost sm" data-action="confirm" data-p='{"what":"finalStart"}'>Final Jeopardy</button>` : ""}
      ${S.phase !== "lobby" && S.phase !== "over" ? `<button class="btn ghost sm" data-action="confirm" data-p='{"what":"endGame"}'>End game</button>` : ""}
    </div>
  </section>
  <section class="sect danger"><h4>Start over</h4>
    <div class="btnrow">
      <button class="btn bad sm" data-action="confirm" data-p='{"what":"newGame"}'>New game</button>
      <button class="btn bad sm" data-action="confirm" data-p='{"what":"clearPlayers"}'>Remove all players</button>
    </div>
    <small class="muted">New game resets scores and the board but keeps players, team names, settings and questions.</small>
  </section>`;
}

function questionsTab(G) {
  const r1 = E.boardClues(G.Q, 1), fq = E.finalClue(G.Q);
  const cats = (list) => [...new Set(list.map((q) => q.category))];
  const dd = (list) => list.filter((q) => q.dailyDouble).length;
  const mc = (list) => list.filter((q) => q.type === "mcq").length;
  const row = (label, list) => list.length
    ? `<div class="qstat"><b>${label}</b><span>${list.length} questions · ${cats(list).length} categor${cats(list).length === 1 ? "y" : "ies"} · ${dd(list)} Daily Double${dd(list) === 1 ? "" : "s"} · ${mc(list)} multiple choice</span><small>${cats(list).map(esc).join(" · ")}</small></div>` : "";
  const testOn = G.S.loaded && G.S.loaded.id === "test-game";
  return `
  <section class="sect"><h4>🧪 Test run <small>practice without spoiling the real game</small></h4>
    ${testOn
      ? `<div class="qstat warn"><b>The test game is on the board.</b><span>When you're done practising, open the question library and tap <b>▶ Use in the game</b> on your real set.</span></div>`
      : `<p class="muted"><small>One non-Christmas category (5 questions: typed answers, multiple choice and a Daily Double) plus a multiple-choice Final. Nothing from your real questions is shown.</small></p>`}
    <button class="btn ${testOn ? "ghost" : "primary"} sm" data-action="confirm" data-p='{"what":"loadTest"}'>🧪 ${testOn ? "Reload the test game" : "Put the test game on the board"}</button>
  </section>
  <section class="sect"><h4>Your questions</h4>
    ${G.Q.length ? `${row("Jeopardy!", r1)}${fq ? `<div class="qstat"><b>Final Jeopardy!</b><span>${esc(fq.category)}</span></div>` : `<div class="qstat warn">No Final Jeopardy tab found.</div>`}` : `<p class="muted">No questions loaded yet.</p>`}
    <div class="import-msg" role="status">${esc(G.ui.importMsg || "")}</div>
  </section>
  <section class="sect"><h4>Question library</h4>
    ${G.S.loaded ? `<p class="muted">On the board: <b>${esc(G.S.loaded.name)}</b></p>` : ""}
    <a class="btn primary" href="#/questions">📚 Open the question library</a>
    <p class="muted"><small>Type or paste questions in bulk, mark the hard ones multiple choice, and keep every year's set to look back on.</small></p>
  </section>
  <section class="sect"><h4>Spreadsheet <small>optional</small></h4>
    <div class="btnrow">
      <button class="btn ghost sm" data-action="download-template">⬇ Template</button>
      <label class="btn ghost sm file">⬆ Import straight into the game<input type="file" accept=".xlsx,.xls" hidden data-change="import"></label>
    </div>
  </section>
  <section class="sect"><h4>Board</h4>
    <button class="btn ghost sm" data-action="confirm" data-p='{"what":"resetBoard"}'>Put every question back on the board</button>
  </section>`;
}

function playersTab(G) {
  // Couples: each pair gets a number — the husband is 1a, his wife 1b. Head-to-head mini
  // games then put a couple against each other and summon them to the table together.
  const pairs = {};
  for (const p of G.P) { const n = E.pairNo(p); if (n) (pairs[n] = pairs[n] || []).push(p); }
  const warn = (p) => {
    const n = E.pairNo(p);
    if (!n) return "";
    const mates = pairs[n].filter((x) => x.id !== p.id);
    if (!mates.length) return `Nobody is ${n}${p.team === "team2" ? "a" : "b"} yet`;
    if (mates.some((x) => x.team === p.team)) return `Two people are ${E.pairTag(p)}`;
    return "";
  };
  const couples = Math.floor(G.P.filter((p) => E.pairNo(p) && !warn(p)).length / 2);
  const st = G.S.settings || E.DEFAULT_SETTINGS;
  const on = st.pairUp !== false;
  const mode = E.teamMode(G.S);
  const left = E.unpaired(G.P, G.S);
  const buzzers = st.teamBuzzers;
  const body = E.TEAMS.map((t) => {
    const ps = G.P.filter((p) => p.team === t);
    return `<section class="sect"><h4><span class="dot ${t}"></span> ${esc(tn(G, t))} <small>(${ps.length})</small></h4>
      ${ps.length ? ps.map((p) => {
        const w = warn(p);
        return `<div class="prow" data-key="pr-${esc(p.id)}">
        <label class="pairf${w ? " warn" : ""}" title="${w || `Couple number — ${E.pairTag(p) || "1a"} and their partner play each other`}">
          <input type="number" inputmode="numeric" min="1" max="99" value="${E.pairNo(p) || ""}" placeholder="–" aria-label="Couple number for ${esc(p.name)}" data-change="player-pair" data-id="${esc(p.id)}">
          <span class="ptag">${E.pairNo(p) ? esc(E.pairTag(p)) : "pair"}</span></label>
        <input value="${esc(p.name)}" maxlength="32" data-change="player-name" data-id="${esc(p.id)}" aria-label="Player name">
        ${buzzers ? `<button class="${cls("btn sm bzpick", E.buzzerFor(G.S, t) === p.id && "on")}" data-action="act" data-p='${esc(JSON.stringify({ name: "setBuzzer", p: { team: t, pid: p.id } }))}' title="Give this phone the team's buzzer">🔔</button>` : ""}
        <button class="btn ghost sm" data-action="player-team" data-id="${esc(p.id)}" data-team="${E.otherTeam(t)}" title="Move to the other team">⇄</button>
        <button class="btn bad sm" data-action="player-remove" data-id="${esc(p.id)}" title="Remove (they can rejoin)">✕</button>
      </div>`;
      }).join("") : `<p class="muted">Nobody yet.</p>`}
      <div class="prow add"><input id="add-player-${t}" maxlength="32" placeholder="Add someone without a phone" aria-label="Add a player to ${esc(tn(G, t))}" data-sticky>
        <button class="btn ghost sm" data-action="player-add" data-team="${t}">+ Add</button></div>
    </section>`;
  }).join("");
  const bad = G.P.filter((p) => warn(p)).map((p) => `${esc(p.name)}: ${esc(warn(p))}`);
  const modes = `<section class="sect"><h4>👫 Teams</h4>
    <div class="modelist">${E.TEAM_MODES.map((m) => `<label class="${cls("moderow", mode === m.id && "on")}" data-key="tm-${m.id}">
      <input type="radio" name="teammode" value="${m.id}"${mode === m.id ? " checked" : ""} data-change="team-mode">
      <span><b>${esc(m.title)}</b><small>${esc(m.about)}</small></span></label>`).join("")}</div>
    ${mode === "couples" ? "" : `<div class="btnrow"><button class="btn primary sm" data-action="shuffle-teams">🎲 Draw the teams${mode === "shuffle" ? " (couples together)" : ""}</button></div>
      <small class="muted">Everyone signs up as a husband or a wife as usual — this draws who plays for which team once they're all in.${mode === "shuffle" ? " Mini games still put husbands against husbands and wives against wives." : ""}</small>`}
  </section>`;
  return modes + `<section class="sect"><h4>💍 Couples</h4>
    ${toggle("pairUp", "Couples face each other", on, "Head-to-head mini games put a couple against each other and summon them to the table together")}
    <p class="muted"><small>Number each couple: the ${esc(tn(G, "team1"))} half is <b>1a</b>, the ${esc(tn(G, "team2"))} half is <b>1b</b>, then 2a / 2b, and so on. ${couples ? `<b>${couples}</b> couple${couples === 1 ? "" : "s"} set up so far.` : "Nobody is paired up yet."}</small></p>
    ${bad.length ? `<div class="qstat warn"><b>Check these:</b><span>${bad.join(" · ")}</span></div>` : ""}
    ${on && mode !== "random" && left.length ? `<div class="qstat warn"><b>${left.length} still to pair up</b><span>Nothing starts until everyone has a partner: ${left.slice(0, 8).map((p) => esc(p.name)).join(", ")}${left.length > 8 ? "…" : ""}</span></div>` : ""}
  </section>${body}<small class="muted">Players can't change their own name or team — fix it here and their phone updates instantly. People you add by hand can be drawn for mini games too.</small>`;
}

function helpTab() {
  return `<section class="sect"><h4>Running the game</h4>
    <ol class="howto">
      <li>Put <b>📺 Board</b> on the projector — that's the screen the sound comes out of. Turn 🔊 on there once (browsers need one tap).</li>
      <li>This host screen and <b>📱 Remote</b> are the same private view: the answers and every control. Keep them to yourself.</li>
      <li>Players scan the QR code in the lobby and join a team. Pair the couples up in <b>Players</b>.</li>
      <li><b>Mini games</b> (optional) come first: set them up in the Mini games tab. Their points carry into Jeopardy.</li>
      <li>Just follow the gold button. It always shows the next step — everything is a tap, there's nothing to remember.</li>
    </ol></section>`;
}

// ---------------- modals ----------------
const CONFIRMS = {
  newGame: ["Start a new game?", "Scores and the board reset. Players, team names, settings and questions stay.", "Start new game"],
  clearPlayers: ["Remove all players?", "Everyone will need to rejoin from their phone.", "Remove everyone"],
  voteReveal: ["Reveal the sweater vote now?", "Not everyone has voted yet — anyone who hasn't won't get a say.", "Reveal now"],
  loadTest: ["Put the test game on the board?", "The questions on the board are swapped for the 1-category test game, and scores and mini-game results reset. Your question library isn't touched — load your real set again when you're done.", "Load test game"],
  resetBoard: ["Put every question back?", "All questions become available again. Scores don't change.", "Reset board"],
  finalStart: ["Jump to Final Jeopardy?", "Any questions left on the board are skipped.", "Start Final Jeopardy"],
  endGame: ["End the game now?", "Shows the final scores.", "End game"],
  startGame: ["Start Jeopardy now?", "The mini games you haven't played yet will be skipped (you can come back to them any time from the board).", "Start Jeopardy"],
};

export function modal(G) {
  const m = G.ui.modal;
  if (!m) return "";
  if (String(m.type).startsWith("mini")) return miniModal(G, m);
  if (m.type === "confirm") {
    const [title, text, cta] = CONFIRMS[m.what] || ["Are you sure?", "", "Yes"];
    return `<div class="modal-scrim" data-action="modal-close"></div><div class="modal" role="dialog">
      <h3>${title}</h3><p>${text}</p>
      <div class="btnrow end"><button class="btn ghost" data-action="modal-close">Cancel</button><button class="btn primary" data-action="confirm-yes" data-p='${esc(JSON.stringify({ what: m.what }))}'>${cta}</button></div></div>`;
  }
  if (m.type === "score") {
    const t = m.team;
    const sc = G.S.scores[t] || 0;
    const deltas = [-500, -200, -100, 100, 200, 500];
    return `<div class="modal-scrim" data-action="modal-close"></div><div class="modal" role="dialog">
      <h3><span class="dot ${t}"></span> ${esc(tn(G, t))}: ${money(sc)}</h3>
      <div class="deltas">${deltas.map((d) => `<button class="btn ${d < 0 ? "bad" : "good"}" data-action="act" data-p='${JSON.stringify({ name: "adjustScore", p: { team: t, delta: d } })}'>${d > 0 ? "+" : "−"}${money(Math.abs(d))}</button>`).join("")}</div>
      <label class="field"><span>Set exact score</span><div class="inline"><input id="exact-score" type="number" inputmode="numeric" value="${sc}" data-sticky><button class="btn primary" data-action="set-exact" data-team="${t}">Set</button></div></label>
      <div class="btnrow end"><button class="btn ghost" data-action="modal-close">Done</button></div></div>`;
  }
  return "";
}
