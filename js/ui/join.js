// Join screen, host code gate, loading screen and the projector page.
import { esc, cls, cleanName, nameTaken, NAME_MAX } from "./util.js";
import * as Sounds from "../sounds.js";
import * as E from "../engine.js";
import { tn, stage } from "./stage.js";

const logo = `<div class="join-logo"><span class="brand-xmas">Christmas</span><span class="brand-j">JEOPARDY!</span></div>`;

export function renderJoin(G) {
  const name = cleanName(G.ui.joinName);
  const team = G.ui.joinTeam;
  // Two "Mike"s would be confusing on the board ("Mike buzzed in"), so the second one has
  // to add a last name or an initial. One name on its own is fine.
  const taken = nameTaken(name, G.P.filter((p) => p.id !== G.deviceId));
  const ok = !!name && !!team && !taken;
  return `<div class="join">
    <div class="join-card">
      ${logo}
      ${G.ui.kicked ? `<div class="note">Your name was removed from the game — enter your name to join again.</div>` : ""}
      <label class="join-label" for="jn-name">Your name</label>
      <input id="jn-name" class="join-input" maxlength="${NAME_MAX}" autocomplete="name" placeholder="e.g. Grandma Jo" value="${esc(G.ui.joinName || "")}" data-input="join-name" data-sticky>
      ${taken ? `<div class="note dupnote">🎅 Santa already has someone called <b>${esc(taken.name)}</b> on his list (${esc(tn(G, taken.team))}). Add your last name or an initial (like “${esc(taken.name)} B.”) so the elves can tell you apart.
        <button class="btn small backbtn" data-action="claim" data-pid="${esc(taken.id)}">👋 That's me — I'm back on this phone</button></div>` : ""}
      <div class="join-label">Pick your team</div>
      <div class="teampick">${E.TEAMS.map((t) => {
        const n = G.P.filter((p) => p.team === t).length;
        return `<button class="${cls("teambtn", t, team === t && "on")}" data-action="join-team" data-team="${t}" aria-pressed="${team === t}">
          <span class="tb-name">${esc(tn(G, t))}</span><span class="tb-count">${n} player${n === 1 ? "" : "s"}</span></button>`;
      }).join("")}</div>
      <div class="warn">🔒 Choose carefully — once you join, your name and team are locked in.</div>
      <button class="btn primary big" data-action="join"${ok ? "" : " disabled"}>Join the game 🎄</button>
    </div>
    ${rejoinCard(G)}
    <div class="join-foot"><a href="#/admin">Host login</a><span>·</span><a href="#/board">Projector board</a></div>
  </div>`;
}

// Phones lose their place: a browser clears its storage, someone scans the code in a
// different app, or a phone that was asleep all night comes back as a stranger. Rather
// than being locked out of the drawing and the vote, they tap their own name and this
// phone picks their player back up, with everything they've done tonight still on it.
function rejoinCard(G) {
  const list = (G.P || []).filter((p) => p.id !== G.deviceId);
  if (!list.length) return "";
  if (!G.ui.rejoin) return `<button class="btn ghost rejoin-link" data-action="rejoin-open">Already joined on another phone? Tap here 👋</button>`;
  return `<div class="join-card rejoin">
    <div class="join-label">Tap your name to pick up where you left off</div>
    <div class="rejoin-list">${list.map((p) => `<button class="btn rejoin-pick ${esc(p.team)}" data-action="claim" data-pid="${esc(p.id)}">${esc(p.name)}<small>${esc(tn(G, p.team))}</small></button>`).join("")}</div>
    <div class="warn">Only tap your own name — this phone becomes that player.</div>
    <button class="btn ghost" data-action="rejoin-open">← Never mind, I'm new</button>
  </div>`;
}

export function renderGate(G, target) {
  return `<div class="join">
    <div class="join-card">
      ${logo}
      <h2 class="gate-title">🔒 ${target === "remote" ? "Host remote" : target === "questions" ? "Question library" : "Jaren's View"}</h2>
      <p class="muted">Enter the host code.</p>
      <input id="gate-code" class="join-input code" type="password" inputmode="numeric" maxlength="8" placeholder="••••" autocomplete="off" data-sticky>
      <div class="err" role="alert">${esc(G.ui.gateErr || "")}</div>
      <button class="btn primary big" data-action="gate" data-p='{"target":"${target}"}'>Enter</button>
      <a class="muted backlink" href="#/">← Back</a>
    </div>
  </div>`;
}

export function renderLoading(G) {
  if (G.fsError) {
    return `<div class="join"><div class="join-card">${logo}
      <h2 class="gate-title">Can't reach the game database</h2>
      <p>Publish the Firestore security rules from the README in the Firebase console (Firestore Database → Rules → Publish), then reload this page.</p>
      <button class="btn primary big" data-action="reload">Reload</button>
    </div></div>`;
  }
  return `<div class="join"><div class="join-card loading">${logo}<div class="spinner"></div><p class="muted">Connecting to the North Pole…</p></div></div>`;
}

export function renderBoardPage(G) {
  // Every screen showing the board makes the noise — but a browser won't make a sound
  // until the page has been tapped once, and a TV or a laptop plugged into the projector
  // often never is. So the board says so across the whole screen until it has been.
  const gate = G.soundOn && Sounds.blocked() ? `<div class="soundgate">
      <div class="sg-card"><div class="sg-ico">🔊</div>
        <div class="sg-title">Tap anywhere to turn the sound on</div>
        <div class="sg-sub">Your browser won't play a sound until this screen has been tapped once. Every screen showing the board plays it — tap each one.</div>
      </div></div>` : "";
  return `<div class="boardpage">
    ${stage(G, { pick: false })}
    <div class="board-tools">
      <button class="${cls("hbtn sound-btn", G.soundOn && !Sounds.blocked() && "on", G.soundOn && Sounds.blocked() && "wake")}" data-action="${G.soundOn && Sounds.blocked() ? "wake-sound" : "toggle-sound"}" title="Sound on this screen">${!G.soundOn ? "🔇 Sound off" : Sounds.blocked() ? "👆 Tap to start sound" : "🔊 Sound on"}</button>
      ${G.soundOn && !Sounds.blocked() ? `<button class="hbtn" data-action="test-sound" title="Play a sound to check this screen">🔔 Test</button>` : ""}
      <button class="hbtn" data-action="fullscreen" title="Fullscreen">⛶</button>
    </div>
    ${gate}
  </div>`;
}
