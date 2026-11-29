// End-to-end test for the little things that make the night smoother:
// a warning for a name that's already taken, the board on the phones while a team picks,
// "Ho ho ho — you got it!" / "Brrr — not quite" on the answering phone (and who missed, for everyone else),
// scores that float up when they change, a banner when a phone loses its connection, and
// the North Pole Awards (board and phones) — including the ugly sweater crown.
//
//   node tests/server.js &
//   node tests/e2e-ux.js [shotsDir]
//
const { chromium } = require("playwright");

const URL = process.env.URL || "http://localhost:8123/";
const SHOTS = process.argv[2] || null;
let passed = 0, failed = 0;
const ok = (cond, name) => { if (cond) { passed++; console.log("  ✓ " + name); } else { failed++; console.log("  ✗ " + name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(page, fn, arg, timeout = 8000) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 50 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  } catch (e) {
    const txt = await page.evaluate(() => document.querySelector("#app").innerText.slice(0, 500)).catch(() => "");
    throw new Error(`[${page.name}] waited for: ${fn.toString().slice(0, 140)}\n  screen: ${txt.replace(/\n+/g, " | ")}`);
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
    page.on("console", (m) => { const url = (m.location() && m.location().url) || ""; if (m.type() === "error" && !/favicon|409|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text()) && !url.endsWith(".mp3")) errors.push(`[${name}] ${m.text()}`); });
    page.name = name;
    page.ctx = ctx;
    return page;
  }
  const act = (page, name, p = {}) => page.evaluate(async ([n, x]) => { const D = await import("/js/data.js"); await D.act(n, x); }, [name, p]);
  const S = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__G.S)));

  console.log("Setup");
  const host = await device("host", { width: 430, height: 900 });
  await host.goto(URL + "#/admin");
  await host.fill("#gate-code", "2325");
  await host.press("#gate-code", "Enter");
  await host.waitForSelector(".remote");
  await host.evaluate(async () => { const D = await import("/js/data.js"); await D.loadTestGame(); });
  await until(host, () => window.__G.Q.length === 6);
  const board = await device("board", { width: 1600, height: 900 });
  await board.goto(URL + "#/board");
  await board.waitForSelector(".stage");

  const P = {};
  const join = async (name, team, viewport = { width: 390, height: 844 }, full = name + " Bell") => {
    const p = await device(name, viewport);
    await p.goto(URL);
    await p.fill("#jn-name", full);
    await p.click(`.teambtn.${team}`);
    await p.click('[data-action="join"]');
    await p.waitForSelector(".phone");
    p.team = team;
    P[name] = p;
    return p;
  };
  await join("Ann", "team1");
  await join("Cy", "team1");
  await join("Bob", "team2");
  await until(host, () => window.__G.P.length === 3);

  // ---- one name is plenty, as long as nobody has it ----
  const newbie = await device("Newbie", { width: 390, height: 844 });
  await newbie.goto(URL);
  await newbie.fill("#jn-name", "Dave");
  await newbie.click(".teambtn.team1");
  await newbie.waitForTimeout(300);
  ok(!(await newbie.$eval('[data-action="join"]', (b) => b.disabled)) && !(await newbie.$(".dupnote")), "a first name on its own is fine when nobody else has it");
  await newbie.ctx.close();

  // ---- a name that's already taken ----
  const dup = await device("Ann2", { width: 390, height: 844 });
  await dup.goto(URL);
  await dup.fill("#jn-name", "ann bell");
  await until(dup, () => !!document.querySelector(".dupnote"));
  ok((await dup.textContent(".dupnote")).includes("Santa already has someone called Ann Bell"), "typing a name someone already has warns you (names aren't case-sensitive)");
  ok((await dup.textContent(".dupnote")).includes("last name or an initial"), "…and asks for a last name or initial");
  ok(await dup.$eval('[data-action="join"]', (b) => b.disabled) || !(await dup.$('.teambtn.on')), "…and they can't join until they change it");
  await shot(dup, "u01-join-duplicate-name");
  await dup.fill("#jn-name", "Ann Kringle");
  await until(dup, () => !document.querySelector(".dupnote"));
  ok(true, "a different name clears the warning");
  await dup.click(".teambtn.team2");
  await dup.click('[data-action="join"]');
  await dup.waitForSelector(".phone");
  dup.team = "team2";
  P["Ann K"] = dup;
  await until(host, () => window.__G.P.length === 4);

  // ---- lost your place? tap your own name and this phone picks it back up ----
  {
    const lost = await device("lost-phone", { width: 390, height: 844 });
    await lost.goto(URL);
    await lost.waitForSelector(".join");
    await lost.click('[data-action="rejoin-open"]');
    await lost.waitForSelector(".rejoin-list");
    const names = await lost.$$eval(".rejoin-pick", (es) => es.map((e) => e.textContent));
    ok(names.some((n) => n.startsWith("Ann Bell")), "a phone that lost its place can see everyone who's already joined");
    await shot(lost, "u01b-phone-rejoin");
    const annId = await P.Ann.evaluate(() => window.__G.deviceId);
    await lost.click(`.rejoin-pick[data-pid="${annId}"]`);
    await until(lost, () => !!document.querySelector(".phone"));
    const same = await lost.evaluate(() => window.__G.deviceId);
    ok(same === annId, "tapping her own name puts her back in as herself — same player, everything she's done kept");
    ok((await lost.textContent(".phone")).includes("Ann"), "…and her phone is hers again");
    await lost.close();
    await until(host, () => window.__G.P.length === 4);
    ok(true, "nobody new was added to the game");
  }

  // ---- the board on the phones ----
  console.log("Jeopardy");
  await act(host, "setSettings", { patch: { answerSeconds: 20 } });
  await act(host, "setSettings", { patch: { pairUp: false } }); // this lot aren't couples
  await act(host, "startGame", { control: "team1" });
  await until(P.Ann, () => !!document.querySelector(".ph-board .r-grid"));
  ok((await P.Ann.textContent(".ph-board")).includes("5 questions"), "phones show what's left on the board while a team picks");
  ok((await P.Ann.$$(".ph-board .r-cell:not(.used)")).length === 5 && !(await P.Ann.textContent(".ph-board")).includes("DD"), "…every value still up, and no Daily Double marks (those are secret)");
  ok((await P.Bob.$(".ph-board")) !== null, "the other team sees it too");
  await shot(P.Ann, "u02-phone-board");
  await shot(host, "u03-host-status-holly");

  const qid = async (pts) => host.evaluate((p) => window.__G.Q.find((q) => q.points === p && !q.isFinal).id, pts);
  const buzzIn = async (page) => {
    await until(page, () => !!document.querySelector(".buzz.live"));
    await page.dispatchEvent('[data-action="buzz"]', "pointerdown");
    await until(host, (n) => window.__G.S.clue && window.__G.S.clue.stage === "answering" && window.__G.S.clue.locked.name.startsWith(n), page.name);
  };

  // picked the wrong question: back out (even after the buzzers opened and someone buzzed)
  await act(host, "pickClue", { qid: await qid(100) });
  await act(host, "openBuzzers");
  await until(host, () => !!document.querySelector('.r-buttons .btn.oops'));
  ok((await host.textContent(".r-buttons .btn.oops")).includes("put it back"), "with the buzzers open, the host still has “↩ Oops — wrong question, put it back”");
  await until(P.Cy, () => !!document.querySelector(".buzz.live"));
  await P.Cy.dispatchEvent('[data-action="buzz"]', "pointerdown");
  await until(P.Cy, () => !!document.querySelector(".buzz.sent") || (window.__G.S.clue && window.__G.S.clue.stage === "answering"));
  await shot(host, "u02b-host-oops");
  await host.click(".r-buttons .btn.oops");
  await until(board, () => window.__G.S.phase === "board" && !window.__G.S.clue);
  ok(!(await host.evaluate((p) => window.__G.Q.find((q) => q.points === p && !q.isFinal).used, 100)), "…the question goes back on the board, unplayed");
  ok((await S(host)).scores.team1 === 0 && (await S(host)).scores.team2 === 0, "…and nobody's score changed");
  await until(P.Cy, () => !!document.querySelector(".ph-board"));
  ok(true, "phones go back to the board too");

  // multiple choice: Jaren takes away a wrong answer, down to the last two
  await act(host, "pickClue", { qid: await qid(200) });
  await until(P.Ann, () => document.querySelectorAll(".ph-opts .ph-opt").length === 4);
  ok(true, "a 4-option question shows all four options on every phone");
  await until(host, () => !!document.querySelector(".r-buttons .btn.fifty"));
  ok((await host.textContent(".r-buttons .btn.fifty")).includes("4 left"), "the host has “🎁 Take away a wrong answer (4 left)”");
  await host.click(".r-buttons .btn.fifty");
  await until(board, () => document.querySelectorAll(".bchoice.elim").length === 1);
  await until(P.Ann, () => document.querySelectorAll(".ph-opts .ph-opt.out").length === 1);
  ok(true, "one wrong option is crossed off — on the board and on every phone");
  await shot(board, "u02c-board-5050");
  await host.click(".r-buttons .btn.fifty");
  await until(board, () => document.querySelectorAll(".bchoice.elim").length === 2);
  const rightIdx = await host.evaluate((p) => window.__G.Q.find((x) => x.points === p && !x.isFinal).correctIndex, 200);
  ok(!(await S(host)).clue.eliminated.includes(rightIdx), "the right answer is never the one taken away");
  ok(!(await host.$(".r-buttons .btn.fifty")), "with two options left, the button is gone");
  ok((await host.textContent(".s-mcq")).includes("crossed off"), "the host's private view lists what's been crossed off");
  await act(host, "openBuzzers");
  await buzzIn(P.Ann);
  const off = await P.Ann.$$eval(".mcqbtn", (b) => b.map((x) => x.disabled));
  ok(off.filter(Boolean).length === 2 && off.length === 4, "the answering phone can only tap the two that are left");
  await shot(P.Ann, "u02d-phone-5050");
  await act(host, "unpickClue");
  await until(board, () => window.__G.S.phase === "board");
  await act(host, "pickClue", { qid: await qid(200) });
  await until(board, () => document.querySelectorAll(".bchoice").length === 4 && !document.querySelector(".bchoice.elim"));
  ok(true, "picked again, all four options are back");
  await act(host, "unpickClue");
  await until(board, () => window.__G.S.phase === "board");

  // wrong → everyone knows who missed
  await act(host, "pickClue", { qid: await qid(100) });
  await act(host, "openBuzzers");
  await buzzIn(P.Ann);
  await act(host, "judge", { result: "wrong" });
  await until(P.Ann, () => !!document.querySelector(".ph-missed"));
  ok(/not quite/i.test(await P.Ann.textContent(".ph-missed")) && (await P.Ann.textContent(".ph-missed")).includes("$100"), "the answering phone says “Brrr — not quite! (−$100)”");
  await until(P.Cy, () => !!document.querySelector(".ph-missed"));
  ok((await P.Cy.textContent(".ph-missed")).includes("Ann Bell missed"), "teammates see who missed");
  await until(P.Bob, () => !!document.querySelector(".ph-missed.theirs"));
  ok((await P.Bob.textContent(".ph-missed")).includes("steal"), "the other team is told it's their turn to steal");
  await until(board, () => !!document.querySelector(".spop.down"), null, 3000);
  ok((await board.textContent(".spop.down")).includes("$100"), "the board's score floats “−$100” up when it changes");
  await shot(P.Bob, "u04-phone-steal");
  await shot(P.Ann, "u05-phone-not-quite");
  await sleep(150);
  await shot(board, "u06-board-score-pop");

  // steal → "You got it!" on that phone, the right words everywhere else
  await buzzIn(P.Bob);
  await act(host, "judge", { result: "correct" });
  await until(P.Bob, () => !!document.querySelector(".ph-result"));
  ok((await P.Bob.textContent(".ph-result")).includes("Ho ho ho — you got it!"), "the phone that answered says “Ho ho ho — you got it!”");
  await until(P["Ann K"], () => !!document.querySelector(".ph-result"));
  ok((await P["Ann K"].textContent(".ph-result")).includes("Bob Bell got it for your team"), "teammates: “Bob got it for your team!”");
  await until(P.Cy, () => !!document.querySelector(".ph-result"));
  ok((await P.Cy.textContent(".ph-result")).includes("Bob Bell got it — Wives"), "the other team: “Bob got it — Wives +$100”");
  await until(P.Ann, () => !!document.querySelector(".spop.up"), null, 3000);
  ok(true, "phones' score chips float “+$100” up too");
  await shot(P.Bob, "u07-phone-you-got-it");
  await act(host, "closeClue");

  // more questions, for the awards
  const playMcq = async (pts, page, right) => {
    await act(host, "pickClue", { qid: await qid(pts) });
    await act(host, "openBuzzers");
    await buzzIn(page);
    const q = await host.evaluate((p) => window.__G.Q.find((x) => x.points === p && !x.isFinal), pts);
    await until(page, () => document.querySelectorAll(".mcqbtn:not([disabled])").length >= 2);
    const pick = right ? q.correctIndex : await page.evaluate((ci) => [...document.querySelectorAll(".mcqbtn")].map((b) => ({ i: +b.dataset.i, off: b.disabled })).find((b) => b.i !== ci && !b.off).i, q.correctIndex);
    await page.click(`.mcqbtn[data-i="${pick}"]`);
    await until(host, () => window.__G.S.clue && window.__G.S.clue.stage !== "answering");
  };
  await playMcq(200, P.Ann, true);                         // Ann right (+200)
  await act(host, "closeClue");
  await playMcq(400, P.Cy, false);                         // Cy wrong
  await playMcq(400, P.Bob, false);                        // Bob wrong → nobody
  ok((await S(host)).clue.result === "nobody", "both teams missed: nobody got it");
  await until(P.Bob, () => document.querySelector(".ph-result") && /not quite/i.test(document.querySelector(".ph-result").textContent));
  ok(true, "the last one to miss sees “Brrr — not quite … Nobody got it!”");
  await act(host, "closeClue");
  await act(host, "pickClue", { qid: await qid(500) });
  await act(host, "openBuzzers");
  await buzzIn(P.Bob);
  await act(host, "judge", { result: "wrong" });          // Bob wrong again
  await act(host, "nobody");
  await act(host, "closeClue");

  // ---- losing the connection ----
  console.log("Connection");
  await P.Bob.ctx.setOffline(true);
  await until(P.Bob, () => document.querySelector("#netbar.show"), null, 6000);
  ok(/North Pole — reconnecting/.test(await P.Bob.textContent("#netbar")) && (await P.Bob.textContent("#netbar")).includes("won't count"), "a phone that loses its connection says so (and that buzzes won't count)");
  await shot(P.Bob, "u08-phone-offline");
  await P.Bob.ctx.setOffline(false);
  await until(P.Bob, () => document.querySelector("#netbar") && document.querySelector("#netbar").textContent.includes("Back online"), null, 15000);
  ok(true, "…and “Back online” when it's back");

  // ---- the host picks which awards he's giving, and which come with a scratch-it ----
  console.log("Awards");
  await host.click('[data-action="drawer"]');
  await until(host, () => document.querySelectorAll(".awlist .awrow").length === 8);
  ok(true, "Settings lists every award with its own tick box");
  await host.uncheck('input[data-change="award-on"][data-id="art"]');
  await until(host, () => (window.__G.S.settings.awardsOff || []).includes("art"));
  ok(await host.$eval('.awrow[data-key="aw-art"] input[data-change="award-prize"]', (e) => e.disabled), "an award that's switched off can't have a scratch-it on it");
  await host.check('input[data-change="award-prize"][data-id="brain"]');
  await host.check('input[data-change="award-prize"][data-id="fast"]');
  await host.check('input[data-change="award-prize"][data-id="minis"]');
  await until(host, () => (window.__G.S.settings.awardPrize || []).length === 3);
  ok(true, "the host ticks the awards he's handing a scratch-it to");
  await shot(host, "u08b-settings-awards");
  await host.keyboard.press("Escape");
  // two people win a mini game each → a tie for 🏆 North Pole Champ, which has a 🎟 on it
  const pid = (n) => host.evaluate((x) => window.__G.P.find((p) => p.name.startsWith(x)).id, n);
  for (const [name, who] of [["Snow Shovel", "Ann Bell"], ["Cocoa Chug", "Bob"]]) {
    await act(host, "miniAdd", { game: { name, type: "all", points: 100 } });
    const gid = await host.evaluate((n) => window.__G.S.minis.list.find((g) => g.name === n).id, name);
    await act(host, "miniPlay", { id: gid });
    await act(host, "miniFinish", { id: gid, winner: who === "Bob" ? "team2" : "team1", pid: await pid(who) });
  }
  await until(host, () => window.__G.S.minis.list.every((g) => g.status === "done"));
  await act(host, "endGame");
  await until(board, () => document.querySelectorAll(".awards .award").length >= 3);
  const awardsTxt = await board.textContent(".awards");
  ok(/Head Elf[\s\S]*Ann/.test(awardsTxt), "🧝 Head Elf: Ann (most right answers; ties go to whoever won more)");
  ok(awardsTxt.includes("Fastest Reindeer") && awardsTxt.includes("s buzz"), "🦌 Fastest Reindeer with the reaction time");
  ok(/🪨\s*Naughty List[\s\S]*Bob[\s\S]*2 wrong/.test(awardsTxt), "🪨 Naughty List: a lump of coal for Bob (most wrong or unanswered)");
  ok((await board.textContent(".awards-wrap")).includes("The North Pole Awards"), "under a “🌟 The North Pole Awards 🌟” heading");
  await sleep(3500); // let the awards finish appearing
  await shot(board, "u09-board-awards");
  const fits = await board.evaluate(() => { const m = document.querySelector(".stage-main").getBoundingClientRect(); return [...document.querySelectorAll(".award, .aw-head, .over-title, .os")].every((el) => { const r = el.getBoundingClientRect(); return r.top >= m.top - 1 && r.bottom <= m.bottom + 1; }); });
  ok(fits, "winner, scores and awards all fit on the board");
  ok(!awardsTxt.includes("Sketch Artist"), "an award the host switched off isn't given");
  ok((await board.$$(".award .aw-prize")).length === 3, "every award he ticked says so on the board");
  const dupe = await board.evaluate(() => {
    const names = [...document.querySelectorAll(".award .aw-name")].map((el) => el.textContent.trim());
    return names.length !== new Set(names).size;
  });
  ok(dupe, "one person can win more than one award");
  // worst case: all 8 awards, long names — the screen the host photographed was cut off
  const fits8 = await board.evaluate(() => {
    const box = document.querySelector(".awards");
    const one = box.querySelector(".award");
    box.classList.add("many");
    const names = ["Elizabeth Eells", "Christopher Bell", "Jonathan Frost", "Samantha Kringle", "Bartholomew Snow", "Margaret Holly", "Nathaniel Pine", "Alexandra Winters"];
    while (box.children.length < 8) box.appendChild(one.cloneNode(true));
    [...box.children].forEach((el, i) => { el.style.animation = "none"; el.style.opacity = "1"; el.querySelector(".aw-name").textContent = names[i]; });
    const m = document.querySelector(".stage-main").getBoundingClientRect();
    return [...document.querySelectorAll(".award, .aw-head, .over-title, .os")].every((el) => { const r = el.getBoundingClientRect(); return r.top >= m.top - 1 && r.bottom <= m.bottom + 1; });
  });
  ok(fits8, "all 8 awards with long names still fit — nothing runs off the bottom");
  await shot(board, "u09b-board-awards-all-8");
  ok((await host.textContent(".r-panel")).includes("Scratch-its to hand out"), "the host's controls list who to hand a scratch-it to");
  await until(P.Ann, () => !!document.querySelector(".night .night-stats"));
  const night = await P.Ann.textContent(".night");
  ok(night.includes("Nice List report") && night.includes("right answer") && night.includes("+$200") && night.includes("fastest buzz"), "each phone gets a “Nice List report”: right answers, money won, fastest buzz");
  ok(night.includes("You made the North Pole Awards") && (await P.Ann.textContent(".night-won .nw-tag")).includes("Head Elf"), "…with a gold tag for each award that player won (one per line)");
  ok((await P.Ann.$$(".ph-awards .pa-row")).length >= 3, "phones list all of the night's awards");
  ok((await P.Ann.textContent(".ph-card.ticket")).includes("scratch-it"), "a winner's phone tells them they've got a scratch-it coming");

  // ---- a tie for a scratch-it waits for Jaren, in front of everybody ----
  const tie = await host.evaluate(async () => {
    const E2 = await import("/js/engine.js");
    const t = E2.scratchIts(window.__G.S).find((x) => x.tied);
    return t ? { key: t.key, among: t.among.map((w) => w.name) } : null;
  });
  ok(tie && tie.among.length === 2, `two people tied for the 🏆 North Pole Champ scratch-it (${tie && tie.among.join(" & ")})`);
  ok((await board.textContent(".awards")).includes("Tied"), "the board says they tied — the website doesn't quietly pick one");
  ok((await P.Ann.textContent(".ph-card.ticket.tied")).includes("It's a tie"), "a tied player's phone says Jaren is drawing for it");
  await shot(board, "u09b-board-tied");
  ok((await host.textContent(".r-panel")).includes("Draw for it"), "the host gets a 🎲 Draw for it button");
  await host.locator('.tk-row.tied .btn:has-text("Draw for it")').click();
  await until(board, (k) => !!(window.__G.S.draws || {})[k], tie.key, 8000);
  const won = await host.evaluate((k) => window.__G.S.draws[k].name, tie.key);
  ok(tie.among.includes(won), `🎲 the draw lands on one of them (${won})`);
  await until(board, () => !!document.querySelector(".aw-prize.won"));
  await sleep(2800);
  ok((await board.textContent(".aw-prize.won")).includes(won), "…and the board lands on their name after the drum roll");
  await shot(board, "u09c-board-tie-drawn");
  const after = await host.textContent(".r-panel");
  ok(after.includes(won) && !after.includes("Draw for it"), "the host's list now says who to hand that one to");
  const loser = tie.among.find((n) => n !== won);
  const loserPage = Object.values(P).find((pg) => pg.name && loser.startsWith(pg.name));
  if (loserPage) ok((await loserPage.textContent(".ph-card.ticket.lost")).includes(won), "the one who missed out is told where it went");
  await shot(P.Ann, "u10-phone-your-night");
  await P.Ann.evaluate(() => window.scrollTo(0, 9999));
  await shot(P.Ann, "u11-phone-awards");

  // the ugly sweater winner keeps the crown on the final scores
  await act(host, "voteSetup");
  await act(host, "voteOpen");
  const ids = await host.evaluate(() => Object.fromEntries(window.__G.P.map((p) => [p.name === "Ann Kringle" ? "Ann K" : p.name.split(" ")[0], p.id])));
  for (const [voter, pick] of [["Ann", "Cy"], ["Bob", "Cy"], ["Ann K", "Cy"], ["Cy", "Ann"]]) await P[voter].evaluate(async ([v, p]) => { const D = await import("/js/data.js"); await D.act("castVote", { voter: v, pick: p }); }, [ids[voter], ids[pick]]);
  await until(host, () => window.__G.S.vote.stage === "reveal");
  await act(host, "voteBack");
  await until(board, () => document.querySelector(".awards") && document.querySelector(".awards").textContent.includes("Ugliest Sweater"));
  ok(/Ugliest Sweater[\s\S]*Cy/.test(await board.textContent(".awards")), "after the sweater vote, the winner's crown joins the awards");
  await until(P.Cy, () => document.querySelector(".night-won") && document.querySelector(".night-won").textContent.includes("Ugliest Sweater"));
  ok(true, "…and their phone says they won it");

  console.log(errors.length ? "\nPage errors:\n" + errors.join("\n") : "\nNo page errors.");
  console.log(`\n${passed} passed, ${failed} failed`);
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.error("E2E crashed:", e.message); process.exit(2); });
