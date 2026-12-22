// The app and Shoo callback run on this Mac. All library and generation requests use production.
const API = "https://backend1.arfanc.com";
const $ = id => document.getElementById(id);
const native = navigator.userAgent.includes("ArfanHtml2-Cadence/1");
const draft = "library1.cadence";
let session, next, playing;

const systemDark = matchMedia("(prefers-color-scheme: dark)");
function showTheme() {
  const theme = document.documentElement.dataset.theme;
  $("theme").setAttribute("aria-checked", theme ? theme === "dark" : systemDark.matches);
}
$("theme").onclick = () => {
  const theme = $("theme").getAttribute("aria-checked") === "true" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("library1.cadence.theme", theme); } catch {}
  showTheme();
};
systemDark.addEventListener("change", showTheme);
showTheme();

// Decorative waveform on the cover, not a playback timeline.
for (let i = 0; i < 77; i++) {
  const bar = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const h = 1 + Math.sin(i / 76 * Math.PI) * (6 + 40 * Math.cos(i / 7) ** 2) * (0.2 + 0.8 * Math.cos(i * 4) ** 2);
  bar.setAttribute("d", `M${22 + 6 * i} ${137 - h}v${2 * h}`);
  $("wave").append(bar);
}
function message(text, error = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", error);
}
// Profile text is for display only. backend1 verifies the token before returning /tts.
function profile(token) {
  try {
    if (!native) return Shoo.decodeIdentityClaims(token) || {};
    const payload = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    const bytes = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) || {};
  } catch { return {}; }
}
function account(token) {
  const { name, email } = token ? profile(token) : {};
  const label = typeof name === "string" ? name.trim() : "";
  const address = typeof email === "string" ? email.trim() : "";
  const initials = (label || address).split(/\s+/).slice(0, 2).map(word => [...word][0]).join("");
  $("avatar").textContent = token ? initials.toUpperCase() || "G" : "";
  $("name").textContent = token ? label || "Signed in" : "";
  $("email").textContent = address;
  $("account").hidden = !token;
}
function engine({ provider, model } = {}) {
  $("provider").textContent = provider === "gemini" ? "Google Gemini API" : provider || "Speech API";
  $("model").textContent = model || "";
  $("endpoint").textContent = `POST ${API}/tts`;
  $("upstream").hidden = provider !== "gemini";
  $("engine").hidden = !model;
  if (!model) $("engine").open = false;
}
const originalVoices = new Map(Array.from($("voice").options, o => [o.value, o.text]));
function choose(model, voice) {
  const entry = session.models?.find(m => m.model === model && m.configured) || session.models?.find(m => m.configured);
  if (!entry) return;
  $("engineChoice").value = session.model = entry.model;
  $("voice").replaceChildren(...entry.voices.map(id => new Option(originalVoices.get(id) || id.replace(/^multi_\w+?_(\w+)_v3_uranus_bigtts$/, "$1"), id)));
  if (entry.voices.includes(voice)) $("voice").value = voice;
  $("style").disabled = $("style").hidden = document.querySelector('label[for="style"]').hidden = !entry.style;
  engine(entry);
}
$("engineChoice").onchange = () => choose($("engineChoice").value, $("voice").value);
function count() {
  const n = [...$("text").value.trim()].length;
  $("count").textContent = `${n.toLocaleString()} / 2,000`;
  $("count").classList.toggle("error", n > 2000);
  $("submit").disabled = (!native && !window.Shoo) || (Boolean(session?.token) && (!n || n > 2000));
}
function fill({ text, voice, style, model }) {
  if (model) choose(model, voice);
  $("text").value = text;
  if (Array.from($("voice").options).some(o => o.value === voice)) $("voice").value = voice;
  $("style").value = style;
  count();
}
$("text").oninput = count;
$("sample").onclick = () => {
  if ($("text").value && !confirm("Replace your script with a sample?")) return;
  fill({ text: "For a moment, just before sunrise, the whole city fell quiet. Then a single bicycle bell rang out across the square.", voice: "Aoede", style: "Like a storyteller, soft and unhurried" });
};

function clearPlayer() {
  $("audio").pause();
  $("audio").removeAttribute("src");
  $("audio").load();
  if (playing) URL.revokeObjectURL(playing.url);
  playing = null;
  $("download").removeAttribute("href");
  $("player").hidden = true;
}
function listen({ audio, id }, voice, model) {
  clearPlayer();
  playing = { id, url: URL.createObjectURL(audio) };
  $("audio").src = $("download").href = playing.url;
  $("download").download = `cadence-${voice}-${id}.wav`;
  $("now").textContent = voice + " · AI voice";
  $("playedModel").textContent = model || "";
  $("player").hidden = false;
  $("player").scrollIntoView({ block: "nearest" });
  // Browsers may require a second tap after waiting for the provider.
  $("audio").play().catch(() => {});
}

// Pin every action to one Shoo session. Don't render late answers after a sign-out or account switch.
async function call(method, path, body) {
  const { token, controller } = session;
  const res = await fetch(API + path, { method, redirect: "error", signal: controller.signal,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body) });
  const data = res.ok && res.headers.get("Content-Type") === "audio/wav"
    ? { audio: await res.blob(), id: res.headers.get("X-Recording-Id"), hit: res.headers.get("X-Cache") === "HIT" }
    : await res.json();
  controller.signal.throwIfAborted();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}
async function run(action, status = "") {
  const active = session;
  if (active.busy) return;
  active.busy = true;
  message(status);
  $("fields").disabled = $("more").disabled = $("refresh").disabled = true;
  $("list").inert = true;
  try {
    await action();
  } catch (e) {
    if (session !== active) return;
    if (e.status === 401) {
      signOut();
      message("Sign in again. If this keeps happening, check the site's address in backend1.", true);
    } else message(e instanceof TypeError ? "Can’t reach backend1.arfanc.com. Check your connection and try again." : e.message, true);
  } finally {
    active.busy = false;
    if (session === active) {
      $("fields").disabled = $("more").disabled = $("refresh").disabled = false;
      $("list").inert = false;
      $("action").textContent = active.token ? "Generate speech" : "Continue with Google";
    }
  }
}
function recording(row) {
  const li = $("recording").content.firstElementChild.cloneNode(true);
  const find = selector => li.querySelector(selector);
  const path = "/tts/" + row.id;
  find("strong").textContent = row.voice;
  find("small").textContent = new Date(row.created).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  find("p").textContent = row.text;
  find(".direction").textContent = [row.model, row.style].filter(Boolean).join(" · ");
  find(".play").onclick = () => run(async () => listen(await call("GET", path), row.voice, row.model));
  find(".reuse").onclick = () => { fill(row); $("text").focus(); };
  find(".delete").onclick = () => {
    if (!confirm("Delete this recording and its script? This cannot be undone.")) return;
    run(async () => {
      await call("DELETE", path);
      if (playing?.id === row.id) clearPlayer();
      li.remove();
      $("empty").hidden = Boolean($("list").childElementCount || next);
    });
  };
  return li;
}
async function load(after) {
  const page = await call("GET", "/tts" + (after ? "?after=" + encodeURIComponent(after) : ""));
  if (page.models) {
    session.models = page.models;
    $("engineChoice").replaceChildren(...page.models.map(m => {
      const o = new Option(m.label + (m.configured ? "" : " · needs key"), m.model);
      o.disabled = !m.configured;
      return o;
    }));
    $("engineChoice").disabled = !page.models.some(m => m.configured);
    choose(session.model || page.model, $("voice").value);
  } else { engine(page); session.model = page.model; }
  if (!after) $("list").replaceChildren();
  $("list").append(...page.recordings.map(recording));
  $("empty").textContent = "No recordings yet. Generate speech to save your first one.";
  $("empty").hidden = Boolean($("list").childElementCount);
  $("setup").hidden = page.models ? page.models.some(m => m.configured) : page.configured;
  next = page.next;
  $("more").hidden = !next;
}
$("more").onclick = () => run(() => load(next));
$("refresh").onclick = () => run(() => load());
$("editor").onsubmit = event => {
  event.preventDefault();
  const input = { text: $("text").value.trim(), voice: $("voice").value, style: $("style").disabled ? "" : $("style").value.trim(), model: session.model };
  if (!session.token) {
    if (native) return;
    // Keep an unsigned draft only for the trip to Google, not in a permanent browser history.
    sessionStorage.setItem(draft, JSON.stringify(input));
    Shoo.startSignIn();
    return;
  }
  run(async () => {
    $("action").textContent = "Generating…";
    const answer = await call("POST", "/tts", input);
    listen(answer, input.voice, session.model);
    message(answer.hit ? "Reused your existing recording." : "Saved to your recordings.");
    await load();
  });
};

function show() {
  render(Shoo.getIdentity().token);
}
function render(token) {
  if (session && session.token === token) return;
  session?.controller.abort();
  session = { token, controller: new AbortController() };
  clearPlayer();
  message("");
  if (!native || !token) $("editor").reset();
  if (!token) {
    $("engineChoice").replaceChildren(new Option("Google · Gemini 3.8 Flash Lite"));
    $("engineChoice").disabled = true;
    $("voice").replaceChildren(...Array.from(originalVoices, ([id, name]) => new Option(name, id)));
    $("style").disabled = $("style").hidden = document.querySelector('label[for="style"]').hidden = false;
  }
  $("native").hidden = !native || Boolean(token);
  $("submit").hidden = native && !token;
  $("list").replaceChildren();
  $("fields").disabled = false;
  $("setup").hidden = $("more").hidden = true;
  $("empty").hidden = Boolean(token);
  $("empty").textContent = "Sign in to generate speech and see your saved recordings here.";
  account(token);
  engine();
  $("refresh").hidden = !token;
  $("google").toggleAttribute("hidden", Boolean(token));
  $("action").textContent = token ? "Generate speech" : "Continue with Google";
  if (!native) {
    const saved = sessionStorage.getItem(draft);
    sessionStorage.removeItem(draft);
    if (saved) fill(JSON.parse(saved));
  }
  count();
  if (token) run(() => load());
}
function signOut() {
  // The viewer intercepts this fixed local navigation; no token goes in a URL.
  if (native && navigator.userAgent.includes("ArfanHtml2-Session/1")) location.replace("native-signout");
  if (!native) Shoo.clearIdentity();
  render(undefined);
}
$("out").onclick = signOut;
const cadenceRoot = /^\/(?:index\.html)?$/.test(location.pathname);
if (native) {
  // The system browser handles Google. No remote scripts or persistent tokens in the viewer.
  render(undefined);
  $("native").onclick = () => message("Finish signing in in the macOS browser window.");
  window.addEventListener("cadence-login", ({ detail }) => {
    if (detail.token) render(detail.token);
    else message(detail.error, detail.error !== "Sign-in cancelled.");
  });
} else if (location.origin !== "http://localhost:26355" || !cadenceRoot) {
  $("fields").disabled = true;
  message("Open Cadence in ArfanHtml2 0.7.2 or later, or run pnpm speech and open http://localhost:26355/ for Google sign-in.");
} else {
  const script = document.createElement("script");
  script.src = "https://shoo.dev/shoo.js";
  script.dataset.shooScope = "profile email";
  script.onload = () => { Shoo.subscribe(show); show(); };
  script.onerror = () => message("Can’t load Shoo for sign-in. Reload to try again.", true);
  document.head.append(script);
}
