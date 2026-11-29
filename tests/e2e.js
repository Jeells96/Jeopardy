// End-to-end test: a full game across host, board, remote and four phones.
//
//   node tests/server.js &          (local site + in-memory database)
//   node tests/e2e.js [shotsDir]    (optional: save screenshots there)
//
const { chromium } = require("playwright");

const URL = process.env.URL || "http://localhost:8123/";
const SHOTS = process.argv[2] || null;
const TEMPLATE = require("path").resolve(__dirname, "..", "christmas-jeopardy-template.xlsx");

let passed = 0, failed = 0;
const ok = (cond, name) => { if (cond) { passed++; console.log("  ✓ " + name); } else { failed++; console.log("  ✗ " + name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__G.S)));
async function until(page, fn, arg, timeout = 8000) {
  try {
    const r = await page.waitForFunction(fn, arg, { timeout, polling: 50 });
    // The app repaints on the next animation frame — wait for it so DOM reads are never stale.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return r;
  }
  catch (e) {
    const S = await page.evaluate(() => window.__G && window.__G.S).catch(() => null);
    const txt = await page.evaluate(() => document.querySelector("#app").innerText.slice(0, 600)).catch(() => "");
    throw new Error(`[${page.name}] waited for: ${fn.toString().slice(0, 140)}\n  phase=${S && S.phase} clue=${S && S.clue ? JSON.stringify({ stage: S.clue.stage, locked: S.clue.locked && S.clue.locked.name, blocked: S.clue.blocked, dd: S.clue.dd }) : null}\n  screen: ${txt.replace(/\n+/g, " | ")}`);
  }
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); }

(async () => {
  await fetch(URL + "__fs/reset", { method: "POST" });
  const browser = await chromium.launch();
  const errors = [];
  async function device(name, viewport) {
    const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 600 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[${name}] ${e.message}`));
    // 409 = a losing transaction attempt (e.g. the 49 phones that didn't win a buzz) — expected.
    // 404 on an .mp3 = an optional sound file that isn't there (its built-in sound is used).
    page.on("console", (m) => { const url = (m.location() && m.location().url) || ""; if (m.type() === "error" && !/favicon|409/.test(m.text()) && !url.endsWith(".mp3")) errors.push(`[${name}] ${m.text()}`); });
    page.name = name;
    return page;
  }
  async function hostLogin(page, path) {
    await page.goto(URL + path);
    await page.fill("#gate-code", "2325");
    await page.press("#gate-code", "Enter");
  }
  // Everything is a tap now: the old keyboard shortcuts map onto the dock's buttons.
  const BTN = { Space: ".btn.primary", "1": ".btn.t1", "2": ".btn.t2", t: 'button:has-text("Tie")', T: 'button:has-text("Tie")',
    c: ".btn.good", C: ".btn.good", w: ".btn.bad", W: ".btn.bad", s: 'button:has-text("Skip")', S: 'button:has-text("Skip")',
    n: 'button:has-text("Nobody")', N: 'button:has-text("Nobody")', p: 'button:has-text("Pause")', P: 'button:has-text("Pause")',
    r: 'button:has-text("Show answer")', R: 'button:has-text("Show answer")', b: ".btn.oops", B: ".btn.oops", h: ".btn.fifty", H: ".btn.fifty",
    k: 'button:has-text("the timer")', K: 'button:has-text("the timer")' };
  const key = async (page, k) => {
    if (k === "Escape") { await page.keyboard.press("Escape"); await sleep(120); return; }
    const sel = BTN[k];
    if (!sel) { await page.keyboard.press(k); await sleep(120); return; }
    await page.locator(`.r-buttons ${sel}, .dock-buttons ${sel}`).first().click();
    await sleep(160);
  };
  const clickText = (page, sel, text) => page.locator(sel, { hasText: text }).first().click();

  // ---------------- setup ----------------
  console.log("Setup");
  const host = await device("host", { width: 1440, height: 900 });
  await hostLogin(host, "#/admin");
  await host.waitForSelector(".remote");
  ok(true, "host opens with code 2325 (same view as the remote)");
  await host.click('[data-action="drawer"][data-p*="game"]');
  await host.click('.tab:has-text("Questions")');
  await host.setInputFiles('input[data-change="import"]', TEMPLATE);
  await until(host, () => (document.querySelector(".import-msg") || {}).textContent?.includes("Imported"));
  ok((await host.textContent(".import-msg")).includes("30 questions in 6 categories") && (await host.textContent(".import-msg")).includes("Final Jeopardy ✓"), "template imports 6 categories + Final");
  await key(host, "Escape");

  const board = await device("board", { width: 1920, height: 1080 });
  await board.goto(URL + "#/board");
  await board.waitForSelector(".stage");

  const remote = await device("remote", { width: 390, height: 844 });
  await hostLogin(remote, "#/remote");
  await remote.waitForSelector(".remote");
  ok(true, "host remote opens");

  // Everyone joins with a first AND last name — that's the rule on the join screen.
  const people = [["Jo Frost", "team1"], ["Amy Holly", "team1"], ["Rick Snow", "team2"], ["Bea Noel", "team2"]];
  const P = {};
  for (const [full, t] of people) {
    const n = full.split(" ")[0];
    const p = await device(n, { width: 390, height: 844 });
    await p.goto(URL);
    await p.fill("#jn-name", full);
    await p.click(`.teambtn.${t}`);
    await p.click('[data-action="join"]');
    await p.waitForSelector(".phone");
    p.team = t;
    P[n] = p;
  }
  await until(board, () => document.querySelectorAll(".roster-list .chip").length === 4);
  ok(true, "4 players appear on the projector lobby");
  await host.click('[data-action="drawer"][data-p*="game"]');
  await host.locator('input[data-change="setting"][data-key="answerSeconds"]').fill("6");
  await host.locator('input[data-change="setting"][data-key="answerSeconds"]').dispatchEvent("change");
  await key(host, "Escape");
  await until(host, () => window.__G.S.settings.answerSeconds === 6);
  ok(true, "settings change from the drawer");
  await shot(board, "01-board-lobby");

  // ---------------- start ----------------
  console.log("Round 1");
  // these four aren't couples
  await host.evaluate(async () => { const D = await import("/js/data.js"); await D.act("setSettings", { patch: { pairUp: false } }); });
  await host.click('[data-action="first-pick"][data-v="team1"]');
  await key(host, "Space");
  await until(board, () => document.querySelectorAll(".jcell .val").length === 30);
  ok((await board.textContent(".ctrl")).includes("Husbands pick next"), "game starts, Husbands have control");
  ok((await P.Jo.textContent(".ph-card h2")).includes("Your team picks next"), "Husbands' phones say they pick next");
  await sleep(1200);
  await shot(board, "02-board-grid");
  await shot(host, "03-host-board");

  // ---------------- buzz race / puns / rebound ----------------
  const q = async (cat, pts, round = 1) => host.evaluate(([c, p, r]) => window.__G.Q.find((x) => x.category === c && x.points === p && (x.round || 1) === r), [cat, pts, round]);
  const pick = async (cat, pts, round) => {
    const x = await q(cat, pts, round);
    await host.click(`.r-cell[data-id="${x.id}"]`);
    await until(host, (id) => window.__G.S.clue && window.__G.S.clue.id === id, x.id);
    return x;
  };

  const q1 = await pick("Christmas Movies", 100);
  await until(board, () => !!document.querySelector(".clue .clue-text"));
  ok((await board.textContent(".clue-text")).includes("Kevin McCallister"), "clue shows on the board");
  ok(await P.Rick.isVisible(".buzz.wait"), "phones show a WAIT buzzer while the clue is read");
  ok((await remote.textContent(".s-ans")).includes("Home Alone"), "remote shows the secret answer");
  ok(!(await board.textContent(".stage")).includes("Home Alone"), "answer is NOT on the projector");
  // the minute on the clock sits in its own slot in the header — never over the value,
  // and the holly hangs off the bottom corner, clear of the category name
  const head = await board.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel); return e && e.getBoundingClientRect(); };
    const cat = box(".clue-cat"), clock = box(".qclock"), val = box(".clue-val");
    const cs = getComputedStyle(document.querySelector(".stage-main"), "::after");
    return { ok: !!(cat && clock && val), clear: cat && clock && val && cat.right < clock.left && clock.right < val.left, holly: cs.top === "auto" || parseFloat(cs.top) > 100 };
  });
  ok(head.ok && head.clear, "the question clock has its own place in the header — it isn't on top of the value");
  ok(head.holly, "the holly sprig is off the category name");
  await key(host, "Space"); // open buzzers
  await until(P.Jo, () => !!document.querySelector(".buzz.live"));
  await Promise.all(Object.values(P).map((p) => p.dispatchEvent('[data-action="buzz"]', "pointerdown")));
  await until(board, () => window.__G.S.clue && window.__G.S.clue.stage === "answering");
  let S = await state(board);
  const winner = S.clue.locked;
  ok(!!winner, `exactly one winner of a 4-way simultaneous buzz (${winner.name})`);
  await until(board, () => document.querySelectorAll(".bo-row").length === 4);
  ok(true, "buzz order lists all 4 presses");
  const wp = P[winner.name.split(" ")[0]];
  ok(await wp.isVisible(".youup"), "the winner's phone says You're up");
  const mates = Object.values(P).filter((p) => p.team === winner.team && p !== wp);
  const opps = Object.values(P).filter((p) => p.team !== winner.team);
  await until(opps[0], () => !!document.querySelector(".punbox"));
  const oppLines = await Promise.all(opps.map((p) => p.textContent(".pun-line")));
  ok(oppLines[0] === oppLines[1] && oppLines[0].includes(winner.name), "both opponents see the same pun with the name");
  ok(await opps[0].isVisible(".punbox.theirs"), "opponents get the 'hope they miss' pun");
  if (mates.length) ok(await mates[0].isVisible(".punbox.ours"), "teammate gets the 'rooting for you' pun");
  await shot(board, "04-board-answering");
  await shot(opps[0], "05-phone-pun-theirs");
  if (mates.length) await shot(mates[0], "06-phone-pun-ours");
  await shot(remote, "07-remote-answering");

  await key(host, "w");
  await until(board, () => window.__G.S.clue.stage === "open");
  S = await state(board);
  ok(S.scores[winner.team] === -100, "wrong answer subtracts $100");
  ok(S.clue.blocked.includes(winner.team), "auto-rebound blocks the team that missed");
  await until(wp, () => !!document.querySelector(".ph-note"));
  ok((await wp.textContent(".ph-note")).includes("already had a go"), "blocked team's phones explain why");
  const stealer = opps[0];
  await until(stealer, () => !!document.querySelector(".buzz.live"));
  await stealer.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(board, () => window.__G.S.clue.stage === "answering");
  await key(host, "c");
  await until(board, () => window.__G.S.clue.stage === "done");
  S = await state(board);
  ok(S.scores[stealer.team] === 100 && S.control === stealer.team, "steal is correct: +$100 and takes control");
  ok((await board.textContent(".answer-reveal")).includes("Home Alone"), "answer revealed on the board");
  await shot(board, "08-board-correct");
  await key(host, "Space");
  await until(board, () => window.__G.S.phase === "board");
  ok(await board.$eval(`.jgrid .jcell:nth-child(7)`, (el) => el.classList.contains("used")), "the played clue is gone from the board");

  // ---------------- multiple choice ----------------
  let base = (await state(board)).scores;
  const q2 = await pick("Christmas Movies", 200);
  await until(P.Rick, () => document.querySelectorAll(".ph-clue .ph-opt").length >= 2);
  ok(true, "multiple choice: every phone shows the options with the question — no need to look at the TV");
  await shot(P.Rick, "08b-phone-mcq-options");
  await key(host, "Space");
  await until(P.Jo, () => !!document.querySelector(".buzz.live"));
  await P.Jo.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(P.Jo, () => document.querySelectorAll(".mcqbtn").length >= 2);
  await shot(P.Jo, "09-phone-mcq");
  const correctIdx = q2.correctIndex;
  const wrongIdx = correctIdx === 0 ? 1 : 0;
  await P.Jo.click(`.mcqbtn[data-i="${wrongIdx}"]`);
  await until(board, () => window.__G.S.clue.stage === "open");
  S = await state(board);
  ok(S.scores.team1 === base.team1 - 200, "wrong multiple-choice auto-scores −$200");
  ok(S.clue.eliminated.includes(wrongIdx), "wrong option is crossed off for the rebound");
  await until(P.Rick, () => !!document.querySelector(".buzz.live"));
  await P.Rick.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(P.Rick, () => document.querySelectorAll(".mcqbtn").length >= 2);
  ok(await P.Rick.isDisabled(`.mcqbtn[data-i="${wrongIdx}"]`), "eliminated choice is disabled on the rebound");
  await P.Rick.click(`.mcqbtn[data-i="${correctIdx}"]`);
  await until(board, () => window.__G.S.clue.stage === "done");
  S = await state(board);
  ok(S.scores.team2 === base.team2 + 200, "correct multiple-choice auto-scores +$200");
  await key(host, "Space");
  await until(board, () => window.__G.S.phase === "board");

  // ---------------- Daily Double ----------------
  const dd = await pick("Christmas Movies", 400); // DD + multiple choice in the template
  await until(board, () => !!document.querySelector(".dd .dd-title"));
  ok(true, "Daily Double splash on the board");
  await sleep(700);
  await shot(board, "10-board-dd");
  const ddS = await state(board);
  const ddScore = ddS.scores[ddS.clue.dd.team];
  const ddMax = ddScore > 0 ? ddScore : 500;
  const ddMaxTxt = "$" + ddMax.toLocaleString("en-US");
  ok((await host.textContent(".hint")).includes("Allowed $5 – " + ddMaxTxt), "DD limit is everything the team has (or the top value at $0 or less): " + ddMaxTxt);
  // Anyone on the team can enter the wager on their phone (no need for Jaren to).
  const team = Object.values(P).filter((p) => p.team === ddS.clue.dd.team);
  await Promise.all(team.map((p) => until(p, () => !!document.getElementById("ph-dd-wager"))));
  ok(true, `every phone on the team gets the wager box (${team.length} phones)`);
  const wagerer = team[team.length - 1];
  ok(!(await Object.values(P).find((p) => p.team !== ddS.clue.dd.team).$("#ph-dd-wager")) && (await Object.values(P).find((p) => p.team !== ddS.clue.dd.team).textContent(".dd-card")).includes("choosing a wager"), "the other team just sees that they're choosing a wager");
  await wagerer.fill("#ph-dd-wager", "9999");
  await wagerer.click('[data-action="ph-dd-lock"]');
  await until(wagerer, () => document.getElementById("toast").classList.contains("show"));
  ok((await wagerer.textContent("#toast")).includes("between $5 and " + ddMaxTxt), "over-limit DD wager is rejected on the phone");
  await wagerer.locator('.dd-card .chipbtn', { hasText: ddScore > 0 ? "All in" : "Max" }).click();
  await shot(wagerer, "11-phone-dd-wager");
  await wagerer.click('[data-action="ph-dd-lock"]');
  await until(board, () => window.__G.S.clue.stage === "answering");
  const ddc = (await state(board)).clue;
  const [ddMs, baseSecs] = await host.evaluate(async (c) => [(await import("/js/engine.js")).answerMs(c, window.__G.S.settings), window.__G.S.settings.answerSeconds || 15], ddc);
  ok(ddMs === 30000, `30 seconds to answer a Daily Double (normal questions get ${baseSecs}s)`);
  ok((await board.textContent(".clue-val")).includes(ddMaxTxt), "DD wager shown on the question");
  const ddTeam = (await state(board)).clue.dd.team;
  const ddPlayer = Object.values(P).find((p) => p.team === ddTeam);
  const ddOther = Object.values(P).find((p) => p.team !== ddTeam);
  await until(ddPlayer, () => document.querySelectorAll(".mcqbtn").length >= 2);
  ok((await ddOther.$$(".mcqbtn")).length === 0, "the other team can't answer the Daily Double");
  const before = (await state(board)).scores[ddTeam];
  await ddPlayer.click(`.mcqbtn[data-i="${dd.correctIndex}"]`);
  await until(board, () => window.__G.S.clue.stage === "done");
  ok((await state(board)).scores[ddTeam] === before + ddMax, "correct Daily Double adds the wager");
  await key(host, "Space");
  await until(board, () => window.__G.S.phase === "board");

  // ---------------- spoken timeout + nobody ----------------
  base = (await state(board)).scores;
  await pick("Holiday Songs", 100);
  await key(host, "Space");
  await until(P.Amy, () => !!document.querySelector(".buzz.live"));
  await P.Amy.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(board, () => window.__G.S.clue.stage === "answering");
  await until(P.Amy, () => document.body.innerText.includes("You're up"));
  ok((await P.Amy.textContent(".youup")).includes("Say it out loud"), "winning the buzz says to answer out loud — nothing to type");
  ok(!(await P.Amy.$("#typed-answer")) && !(await P.Amy.$('[data-action="enable-mic"]')), "no text box and no microphone");
  ok((await host.textContent(".r-status")).includes("your call"), "the host judges what he hears");
  await key(host, "s"); // skip (no penalty) → rebound to team 2
  await until(board, () => window.__G.S.clue.stage === "open");
  ok((await state(board)).scores.team1 === base.team1, "skip has no penalty");
  await key(host, "n");
  await until(board, () => window.__G.S.clue.stage === "done");
  ok((await state(board)).clue.result === "nobody", "Nobody → answer revealed");
  await key(host, "Space");

  // ---------------- buzz window ----------------
  await host.evaluate(async () => { const D = await import("/js/data.js"); await D.act("setSettings", { patch: { buzzWindowSeconds: 3 } }); });
  await until(board, () => window.__G.S.phase === "board");
  await pick("Holiday Songs", 300);
  await key(host, "Space");
  await until(board, () => window.__G.S.clue.stage === "done", null, 7000);
  ok((await state(board)).clue.result === "nobody", "buzz-in window closes the clue when nobody buzzes");
  await host.evaluate(async () => { const D = await import("/js/data.js"); await D.act("setSettings", { patch: { buzzWindowSeconds: 0 } }); });
  await key(host, "Space");

  // ---------------- undo + manual score ----------------
  const s0 = await state(board);
  await host.click('.hbtn[data-p*="undo"], .r-tools [data-action="act"][data-p*="undo"]');
  await until(board, (n) => window.__G.S.history.length === n - 1, s0.history.length);
  ok(true, "U undoes the last score change");
  const t1before = (await state(board)).scores.team1;
  await host.click('.r-score.team1');
  await host.click('.modal .btn.good:has-text("$500")');
  await until(board, (v) => window.__G.S.scores.team1 === v + 500, t1before);
  ok(true, "host adjusts a score from the podium");
  await key(host, "Escape");

  // ---------------- player management ----------------
  await host.click('[data-action="drawer"][data-p*="game"]');
  await host.click('.tab:has-text("Players")');
  const amyId = await P.Amy.evaluate(() => window.__G.deviceId);
  await host.fill(`input[data-change="player-name"][data-id="${amyId}"]`, "Aunt Amy");
  await host.locator(`input[data-change="player-name"][data-id="${amyId}"]`).dispatchEvent("change");
  await until(P.Amy, () => document.querySelector(".me b")?.textContent === "Aunt Amy");
  ok(true, "host renames a player and their phone updates");
  await host.click(`[data-action="player-remove"][data-id="${amyId}"]`);
  await until(P.Amy, () => !!document.querySelector("#jn-name"));
  ok((await P.Amy.textContent(".note")).includes("removed from the game"), "removed player goes back to the join screen");
  await P.Amy.fill("#jn-name", "Amy Holly");
  await P.Amy.click(".teambtn.team1");
  await P.Amy.click('[data-action="join"]');
  await P.Amy.waitForSelector(".phone");
  await key(host, "Escape");

  // ---------------- the phone remote ----------------
  console.log("Remote");
  ok(!(await host.$('[data-p*="startRound2"]')), "there's no Double Jeopardy anywhere");
  await shot(remote, "13-remote-board");
  const djq = await q("Santa & Reindeer", 300);
  await remote.click(`.r-cell[data-id="${djq.id}"]`);
  await until(board, () => window.__G.S.phase === "clue");
  ok(true, "host can pick clues from the phone remote");
  await remote.locator('.r-buttons .btn', { hasText: "Open buzzers" }).click();
  await until(P.Bea, () => !!document.querySelector(".buzz.live"));
  await P.Bea.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(remote, () => document.querySelector(".r-buttons .btn.good"));
  await remote.locator('.r-buttons .btn.good').click();
  await until(board, () => window.__G.S.clue.stage === "done");
  ok((await state(board)).clue.result === "correct", "host judges from the remote");
  await remote.locator('.r-buttons .btn.primary').click();
  await until(board, () => window.__G.S.phase === "board");

  // ---------------- Final Jeopardy ----------------
  console.log("Final Jeopardy");
  await host.evaluate(async () => { const D = await import("/js/data.js"); await D.act("setScore", { team: "team1", value: 800 }); await D.act("setScore", { team: "team2", value: 1200 }); await D.act("setSettings", { patch: { finalSeconds: 10 } }); });
  await host.click('[data-action="drawer"][data-p*="game"]');
  await host.click('[data-action="confirm"][data-p*="finalStart"]');
  await host.click('[data-action="confirm-yes"]');
  await until(board, () => window.__G.S.phase === "final");
  await until(P.Jo, () => !!document.getElementById("fw-input"));
  await sleep(500);
  await shot(board, "14-board-final-category");
  await until(host, () => document.querySelectorAll(".scorefix .chipbtn").length === 2);
  ok(true, "while Final wagers are made, Jaren can adjust either team's score");
  await host.click('.scorefix .chipbtn.team1');
  await host.waitForSelector(".modal #exact-score");
  await host.fill("#exact-score", "800");
  await host.click('.modal [data-action="set-exact"]');
  await until(board, () => window.__G.S.scores.team1 === 800);
  await P.Jo.fill("#fw-input", "900");
  await P.Jo.click('[data-action="final-wager"]');
  await until(P.Jo, () => document.getElementById("toast").classList.contains("show"));
  ok((await P.Jo.textContent("#toast")).includes("between $0 and $800"), "can't wager more than your score");
  await P.Jo.click('.chipbtn:has-text("All in")');
  await P.Jo.click('[data-action="final-wager"]');
  await until(P.Amy, () => document.querySelector(".sent-note")?.textContent.includes("$800"));
  ok(true, "teammate's phone shows the locked team wager");
  ok(!(await P.Rick.$(".sent-note")) && !/Wager \$/.test(await board.textContent(".final")), "other team and the board can't see the wager");
  await P.Amy.click('[data-action="final-wager-undo"]');
  await until(P.Jo, () => !!document.getElementById("fw-input"));
  ok(true, "a teammate can undo the locked wager — it opens for editing on every teammate's phone");
  await P.Amy.fill("#fw-input", "800");
  await P.Amy.click('[data-action="final-wager"]');
  await until(P.Jo, () => document.querySelector(".sent-note")?.textContent.includes("Amy"));
  ok(true, "…and lock it in again");
  await shot(P.Amy, "15-phone-final-wager");
  await P.Rick.fill("#fw-input", "300");
  await P.Rick.click('[data-action="final-wager"]');
  await until(board, () => !!window.__G.S.final.wagers.team2);
  await until(remote, () => document.querySelector(".secret")?.textContent.includes("$300"));
  ok(true, "remote shows the wagers privately");
  await key(host, "Space");
  await until(board, () => window.__G.S.final.stage === "clue");
  await until(P.Jo, () => !!document.getElementById("fa-input"));
  await P.Jo.fill("#fa-input", "A Visit from St. Nicholas");
  await P.Rick.fill("#fa-input", "The Night Before Christmas");
  await P.Rick.click('[data-action="final-answer"]');
  await until(board, () => window.__G.S.final.answers.team1 && window.__G.S.final.answers.team2);
  ok(true, "answers save from phones (typing auto-saves)");
  await until(P.Bea, () => !!document.querySelector(".sent-note"));
  ok((await P.Bea.textContent(".sent-note")).includes("Rick"), "one teammate submits for the whole team — the others see it");
  await P.Bea.click('[data-action="final-undo"]');
  await until(P.Rick, () => !!document.getElementById("fa-input"));
  ok(true, "any teammate can undo it, and it opens for editing on every phone");
  await P.Bea.fill("#fa-input", "Twas the Night Before Christmas");
  await P.Bea.click('[data-action="final-answer"]');
  await until(board, () => window.__G.S.final.answers.team2.done && window.__G.S.final.answers.team2.by.startsWith("Bea"));
  ok(true, "…and re-submit a changed answer");
  await sleep(300);
  await shot(board, "16-board-final-clue");
  await shot(P.Jo, "17-phone-final-answer");
  await until(board, () => window.__G.S.final.stage === "reveal", null, 14000);
  ok(true, "answers lock automatically when the Final timer ends");
  S = await state(board);
  ok(S.final.order[0] === "team1", "reveal order starts with the lowest score");
  // Jaren reads each answer on his own screen and makes the call — that's what puts it on
  // the board, one team at a time.
  ok((await host.evaluate(() => document.body.innerText)).includes("Visit"), "the host reads the first team's answer on his private screen");
  ok(!(await board.textContent(".rpanel.team1 .rp-ans")).includes("Visit"), "…and the board is still hiding it");
  ok((await board.textContent(".final-next")).includes("Husbands"), "the board says whose answer he's reading");
  await key(host, "c");
  await until(board, () => window.__G.S.final.results.team1 === "correct");
  await until(board, () => document.querySelector(".rpanel.team1 .rp-ans")?.textContent.includes("Visit"));
  ok(!!(await board.$(".rpanel.team2 .rp-hidden")), "the other team's answer stays hidden until it's their turn");
  await key(host, "w");
  await until(board, () => window.__G.S.final.results.team2 === "wrong");
  S = await state(board);
  ok(S.scores.team1 === 1600 && S.scores.team2 === 900, "Final wagers applied (+$800 / −$300)");
  await shot(board, "18-board-final-reveal");
  await key(host, "Space");
  await until(board, () => window.__G.S.phase === "over");
  ok((await board.textContent(".over-title")).includes("Husbands win!"), "winner announced (with the right grammar)");
  await sleep(800);
  await shot(board, "19-board-winner");
  await shot(P.Jo, "20-phone-winner");

  // ---------------- ugly sweater vote ----------------
  console.log("Ugly sweater vote");
  await host.locator('.r-buttons .btn', { hasText: "Ugly sweater vote" }).click();
  await until(host, () => document.querySelectorAll(".vchip.on").length === 4);
  ok(true, "host sees everyone, all eligible to start");
  await until(P.Jo, () => document.body.textContent.includes("checking who's in the running"));
  ok(true, "phones wait while the host checks the list");
  await host.locator(".vchip", { hasText: "Bea" }).click();
  await until(host, () => window.__G.S.vote.candidates.length === 3);
  ok(true, "host removes someone who isn't eligible");
  await host.locator('.r-buttons .btn', { hasText: "Start voting" }).click();
  await until(P.Jo, () => document.querySelectorAll('[data-action="vote-cast"]').length === 2);
  ok((await P.Bea.$$('[data-action="vote-cast"]')).length === 3, "people who aren't in the running can still vote");
  ok((await P.Jo.$$eval('[data-action="vote-cast"]', (b) => b.map((x) => x.textContent))).every((t) => !t.includes("Jo")), "you can't vote for yourself");
  const voteFor = async (page, name) => { await page.locator('[data-action="vote-cast"]', { hasText: name }).click(); };
  await voteFor(P.Jo, "Rick");
  await voteFor(P.Amy, "Rick");
  await voteFor(P.Rick, "Jo");
  await until(board, () => Object.keys(window.__G.S.vote.votes).length === 3);
  ok(!(await board.textContent(".stage")).includes("👑") && !(await board.$(".vote-rows")), "nothing is revealed until everyone votes");
  ok((await board.textContent(".stage")).includes("3 of 4"), "board shows how many votes are in");
  await shot(board, "21-board-vote");
  await voteFor(P.Bea, "Rick");
  await until(board, () => window.__G.S.vote.stage === "reveal");
  await until(board, () => !!document.querySelector(".vote-rows"));
  ok((await board.textContent(".over-title")).includes("Rick"), "winner revealed once everyone voted");
  await sleep(600);
  await shot(board, "22-board-vote-winner");
  await shot(P.Rick, "23-phone-vote-winner");
  await host.locator('.r-buttons .btn', { hasText: "Back to final scores" }).click();
  await until(board, () => window.__G.S.vote.stage === "off");

  // ---------------- new game ----------------
  await host.click('[data-action="confirm"][data-p*="newGame"]');
  await host.click('[data-action="confirm-yes"]');
  await until(board, () => window.__G.S.phase === "lobby" && window.__G.S.scores.team1 === 0);
  await until(board, () => window.__G.Q.every((x) => !x.used));
  ok(true, "New game resets scores and the board, keeps players");
  ok((await state(board)).settings.answerSeconds === 6, "settings survive a new game");

  console.log(errors.length ? "\nPage errors:\n" + errors.join("\n") : "\nNo page errors.");
  console.log(`\n${passed} passed, ${failed} failed`);
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.error("E2E crashed:", e.message); process.exit(2); });
