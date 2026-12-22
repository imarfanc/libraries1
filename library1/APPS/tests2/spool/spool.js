(() => {
"use strict";
const $ = id => document.getElementById(id);
const api = "https://backend1.arfanc.com/stt";
const native = navigator.userAgent.includes("ArfanHtml2-Spool/1");
const audio = $("audio"), seek = $("seek"), wave = $("wave"), rate = 16000;
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function showTheme() {
  const theme = document.documentElement.dataset.theme;
  $("theme").setAttribute("aria-checked", theme ? theme === "dark" : systemDark.matches);
}
$("theme").onclick = () => {
  const theme = $("theme").getAttribute("aria-checked") === "true" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("library1.spool.theme", theme); } catch {}
  showTheme();
};
systemDark.addEventListener("change", showTheme);
showTheme();

let token, clip, recording, request, loading = false, generation = 0;
let authError = "", currentRow, rows = [], next, models = [], legacy = false;
const changed = () => currentRow && currentRow.text !== $("text").value;
function status(message, error = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", error);
}
function ready() {
  if (authError) return status(authError, true);
  if (token && legacy) return status("This backend still supports Whisper only. Copy transcripts before leaving; they won’t be saved.");
  if (!token) return status("Preview the sample, then sign in to record, open a file or transcribe.");
  status(clip ? "Ready to transcribe. Listen to the clip or choose another." : "Record, open a file or load the sample.");
}
function controls() {
  const busy = !!(request || loading || recording);
  $("record").disabled = !token || !!request || loading || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder;
  $("open").disabled = !token || busy;
  $("sample").hidden = !!clip?.sample;
  $("sample").disabled = busy;
  $("play").disabled = seek.disabled = !clip || !!recording || loading;
  $("native").hidden = !native || !!token;
  $("submit").hidden = native && !token;
  $("submit").disabled = token ? busy || !clip : !window.Shoo;
  $("submit").textContent = !token ? "Continue with Google" : request ? "Working…" : "Transcribe";
  $("text").readOnly = busy || !token || !currentRow;
  $("engineChoice").disabled = busy || !models.length;
  $("history").inert = busy;
  $("save").disabled = busy || !$("text").value.trim();
  $("recordLabel").textContent = recording ? "Stop" : "Record";
  $("record").classList.toggle("active", !!recording);
}
function count() {
  const words = $("text").value.match(/\S+/gu)?.length || 0;
  $("stats").textContent = `${words} word${words === 1 ? "" : "s"}`;
  $("copy").disabled = !words;
  $("save").hidden = !currentRow?.id || !changed();
  $("save").disabled = !words || !!request;
}
$("text").oninput = count;
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("text").value); status("Transcript copied."); }
  catch { $("text").select(); status("Press ⌘C or Ctrl+C to copy the selected text."); }
};
function clearText() {
  currentRow = null; drawList();
  $("text").value = "";
  $("language").textContent = "Auto-detect language";
  count();
}
function replaceText() {
  return (!changed() && (!currentRow || currentRow.id)) || confirm("Discard this unsaved text? Copy or save your changes first.");
}

// Measure peaks once per clip, then redraw only the playback position and bars.
function peaks(samples) {
  const bars = new Float32Array(180);
  for (let i = 0; i < samples.length; i++) {
    const bar = Math.floor(i * bars.length / samples.length);
    bars[bar] = Math.max(bars[bar], Math.abs(samples[i]));
  }
  const peak = Math.max(0.001, ...bars);
  return bars.map(v => v / peak);
}
function draw() {
  const ctx = wave.getContext("2d"), w = wave.clientWidth, h = wave.clientHeight;
  if (!w || !h) return;
  const ratio = devicePixelRatio || 1;
  wave.width = w * ratio; wave.height = h * ratio;
  ctx.scale(ratio, ratio);
  const bars = recording?.bars || clip?.bars;
  if (!bars) return;
  const x = recording ? w : w * seek.value / seek.max;
  const step = w / bars.length;
  bars.forEach((value, i) => {
    const height = Math.max(2, value * h * .84);
    ctx.fillStyle = step * i < x ? "#ffe08a" : "#c5e4ff";
    ctx.fillRect(step * i, (h - height) / 2, step * .64, height);
  });
  ctx.fillStyle = "white";
  ctx.fillRect(x, 0, 2, h);
}
new ResizeObserver(draw).observe(wave);
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
function position() {
  if (recording) return;
  seek.value = audio.currentTime || 0;
  $("elapsed").textContent = clock(audio.currentTime || 0);
  $("total").textContent = " / " + clock(clip?.seconds || 0);
  $("clip").textContent = clip?.name || "No audio selected";
  draw();
}
seek.oninput = () => { audio.currentTime = +seek.value; position(); };
audio.ontimeupdate = position;
audio.onplay = audio.onpause = () => {
  $("playIcon").setAttribute("d", audio.paused ? "M6 3 21 12 6 21Z" : "M5 4h5v16H5zM14 4h5v16h-5z");
  $("play").setAttribute("aria-label", audio.paused ? "Play" : "Pause");
  document.querySelector(".spools").classList.toggle("playing", !audio.paused);
};
$("play").onclick = () => audio.paused ? audio.play().catch(() => status("Can’t play this clip. Try another.", true)) : audio.pause();

// Decode and downmix locally. Send exactly one fixed WAV format regardless of browser codec.
async function encode(blob) {
  if (blob.size > 25000000) throw new Error("Choose a file smaller than 25 MB.");
  const decoder = new OfflineAudioContext(1, 1, rate);
  const data = await decoder.decodeAudioData(await blob.arrayBuffer());
  if (!data.length || data.duration > 120) throw new Error("Choose a clip up to two minutes long.");
  const context = new OfflineAudioContext(1, data.length, rate);
  const source = context.createBufferSource();
  source.buffer = data; source.connect(context.destination); source.start();
  const mono = (await context.startRendering()).getChannelData(0);
  const buffer = new ArrayBuffer(44 + mono.length * 2), v = new DataView(buffer);
  const word = (pos, n) => v.setUint16(pos, n, true);
  const num = (pos, n) => v.setUint32(pos, n, true);
  const tag = (pos, text) => new Uint8Array(buffer, pos, 4).set(new TextEncoder().encode(text));
  tag(0, "RIFF"); num(4, buffer.byteLength - 8); tag(8, "WAVE"); tag(12, "fmt ");
  num(16, 16); word(20, 1); word(22, 1); num(24, rate); num(28, rate * 2);
  word(32, 2); word(34, 16); tag(36, "data"); num(40, mono.length * 2);
  mono.forEach((s, i) => v.setInt16(44 + i * 2, Math.round(Math.min(1, Math.max(-1, s)) * 32767), true));
  return { wav: new Blob([buffer], { type: "audio/wav" }), seconds: data.duration, bars: peaks(mono) };
}
function clearClip() {
  audio.pause(); audio.removeAttribute("src"); audio.load();
  if (clip) URL.revokeObjectURL(clip.url);
  clip = null;
  clearText();
}
async function load(blob, name = "Sample recording") {
  audio.pause();
  const current = ++generation;
  loading = true; controls(); status("Preparing audio…");
  try {
    const data = await encode(blob || await (await fetch("sample.mp3")).blob());
    if (generation !== current) return;
    clearClip();
    clip = { ...data, url: URL.createObjectURL(data.wav), name, sample: !blob };
    audio.src = clip.url;
    seek.max = clip.seconds;
    ready();
  } catch (e) {
    if (generation === current) status(e instanceof DOMException || e instanceof TypeError ? "Couldn’t read this audio. Try a WAV or MP3 file." : e.message, true);
  } finally {
    if (generation === current) { loading = false; controls(); position(); }
  }
}
$("sample").onclick = () => { if (replaceText()) load(); };
$("open").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (file && replaceText()) load(file, file.name);
};

function microphoneError(error) {
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return native
        ? "Allow ArfanHtml2 in System Settings → Privacy & Security → Microphone, then reopen the app and try Record again."
        : "Allow microphone access for this site in your browser and check the browser’s microphone permission in system settings.";
    case "NotFoundError": return "No microphone found. Connect one or choose an input in Sound settings.";
    case "NotReadableError":
    case "AbortError": return "Couldn’t open the microphone. Check the selected input, close other recording apps and try again.";
    case "NotSupportedError": return "This recorder doesn’t support the selected audio format. Try a different input or open a file.";
    default: return `Couldn’t start recording (${error.name || "audio error"}). Try another input or open a file.`;
  }
}
function stopMic() {
  if (!recording) return;
  const { recorder, stream, timer, context } = recording;
  clearInterval(timer);
  if (recorder.state !== "inactive") recorder.stop();
  stream.getTracks().forEach(t => t.stop());
  context.close();
  recording = null; controls(); position();
}
$("record").onclick = async () => {
  if (recording) return stopMic();
  if (!replaceText()) return;
  audio.pause();
  const current = ++generation;
  loading = true; controls(); status("Allow microphone access to record.");
  let stream, context;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current !== generation) { stream.getTracks().forEach(t => t.stop()); return; }
    context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const recorder = new MediaRecorder(stream), chunks = [], bars = new Float32Array(120);
    const samples = new Float32Array(analyser.fftSize);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onerror = event => {
      if (current !== generation) return;
      generation++; stopMic(); status(microphoneError(event.error || event), true);
    };
    recorder.onstop = () => {
      if (current !== generation) return;
      stopMic(); load(new Blob(chunks, { type: recorder.mimeType }), "Microphone recording");
    };
    recorder.start();
    const start = performance.now();
    const timer = setInterval(() => {
      const seconds = (performance.now() - start) / 1000;
      if (seconds >= 119) return stopMic(); // allow for codec padding
      $("elapsed").textContent = clock(seconds);
      analyser.getFloatTimeDomainData(samples);
      bars.copyWithin(0, 1); bars[bars.length - 1] = Math.min(1, Math.max(...samples) * 3);
      draw();
    }, 80);
    recording = { recorder, stream, context, timer, bars };
    $("clip").textContent = "Recording…"; $("elapsed").textContent = "0:00"; $("total").textContent = " / 2:00";
    status("Recording on this device. Press Stop to review before sending.");
  } catch (error) {
    stream?.getTracks().forEach(t => t.stop()); context?.close();
    if (current === generation) status(microphoneError(error), true);
  } finally { if (current === generation) { loading = false; controls(); } }
};
window.addEventListener("pagehide", () => { stopMic(); request?.abort(); });

function session(newToken) {
  if (newToken === token) return;
  if (token) {
    generation++; loading = false; request?.abort(); request = null;
    stopMic(); clearClip(); position();
  }
  token = newToken;
  rows = []; models = []; next = null; legacy = false;
  $("engineChoice").replaceChildren(new Option("Cloudflare · Whisper Large V3 Turbo", "@cf/openai/whisper-large-v3-turbo"));
  $("model").textContent = $("engineChoice").value;
  $("storage").textContent = "";
  $("history").hidden = !token;
  $("list").replaceChildren();
  if (token) library();
  let label;
  if (token) {
    // Display only. The Worker verifies the identity and the Spool audience.
    try {
      const payload = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
      const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0))));
      label = claims.email || claims.name;
    } catch {}
  }
  $("account").hidden = !token;
  $("user").textContent = token ? label || "Signed in" : "";
  controls(); ready();
}
function signOut() {
  // The viewer intercepts this fixed local navigation; no token goes in a URL.
  if (native && navigator.userAgent.includes("ArfanHtml2-Session/1")) location.replace("native-signout");
  if (!native) window.Shoo?.clearIdentity();
  session(undefined);
}
$("out").onclick = signOut;
function showRow(row) {
  currentRow = row;
  $("text").value = row.text;
  $("model").textContent = row.model;
  $("language").textContent = row.language ? `Language: ${row.language.toUpperCase()}` : "Language unknown";
  count(); controls(); drawList();
}
function drawList() {
  $("list").replaceChildren();
  $("more").hidden = !next;
  $("empty").hidden = !!rows.length;
  for (const row of rows) {
    const line = document.createElement("div"), open = document.createElement("button"), del = document.createElement("button");
    const snippet = document.createElement("span"), meta = document.createElement("small");
    line.className = "row";
    snippet.textContent = row.text; snippet.dir = "auto";
    meta.textContent = new Date(row.created).toLocaleString() + " · " + (models.find(m => m.model === row.model)?.label || row.model);
    open.append(snippet, meta); open.setAttribute("aria-current", String(currentRow?.id === row.id));
    open.onclick = () => {
      if (!replaceText()) return;
      showRow(row); $("text").focus();
      status("Saved transcript. Audio isn’t stored; the player shows your current local clip.");
    };
    del.textContent = "Delete";
    del.onclick = () => {
      if (!confirm("Delete this saved transcript and any edits?")) return;
      run("Deleting…", async send => {
        await send("/" + row.id, "DELETE");
        if (currentRow?.id === row.id) clearText();
        rows = rows.filter(r => r.id !== row.id); drawList(); status("Transcript deleted.");
      });
    };
    line.append(open, del); $("list").append(line);
  }
}
async function run(message, action) {
  if (request || !token) return;
  const active = request = new AbortController();
  controls(); status(message);
  try {
    await action(async (path, method = "GET", body) => {
      const headers = { Authorization: "Bearer " + token };
      if (body) headers["Content-Type"] = method === "POST" ? "audio/wav" : "application/json";
      const res = await fetch(api + path, { method, redirect:"error", body, headers, signal:active.signal });
      const result = await res.json();
      active.signal.throwIfAborted();
      if (!res.ok) throw Object.assign(new Error(result.error), { status:res.status });
      return result;
    });
  } catch (e) {
    if (request !== active) return;
    if (e.status === 405 && !models.length) {
      legacy = true;
      $("history").hidden = true;
      $("storage").textContent = "This backend doesn’t save audio or text.";
      return ready();
    }
    if (e.status === 401) { signOut(); return status("Session expired. Sign in again.", true); }
    status(e.status ? e.message : "Couldn’t reach backend1. Check your connection and retry.", true);
  } finally { if (request === active) { request = null; controls(); } }
}
function library(after) {
  return run("Loading saved transcripts…", async send => {
    const page = await send(after ? "?after=" + encodeURIComponent(after) : "");
    if (!after) rows = [];
    rows.push(...page.transcripts); next = page.next;
    models = page.models;
    $("storage").textContent = "Backend1 saves the transcript to your account, not the audio.";
    const selected = $("engineChoice").value;
    $("engineChoice").replaceChildren(...models.map(m => {
      const option = new Option(m.label + (m.configured ? "" : " · needs key"), m.model);
      option.disabled = !m.configured; return option;
    }));
    if (models.some(m => m.model === selected && m.configured)) $("engineChoice").value = selected;
    drawList(); ready();
  });
}
$("refresh").onclick = () => library();
$("more").onclick = () => library(next);
$("save").onclick = () => run("Saving edits…", async send => {
  const row = await send("/" + currentRow.id, "PUT", JSON.stringify({ text:$("text").value, version:currentRow.version }));
  rows = rows.map(r => r.id === row.id ? row : r);
  showRow(row); status("Edits saved to backend1.");
});
$("submit").onclick = () => {
  if (!token) return window.Shoo?.startSignIn();
  if (!clip || request || !replaceText()) return;
  const model = $("engineChoice").value;
  const path = model.startsWith("@cf/") ? "" : "?model=" + encodeURIComponent(model);
  run("Transcribing…", async send => {
    const result = await send(path, "POST", clip.wav);
    if (!result.text) return status("No speech detected. Try a clearer recording.");
    if (result.id) rows.unshift(result);
    showRow(result);
    status(result.id ? "Saved to backend1. Edit or copy the transcript below." : "Transcript not saved. Copy it before leaving.");
  });
};
if (native) {
  $("native").onclick = () => status("Finish signing in in the macOS browser window.");
  window.addEventListener("spool-login", ({ detail }) => detail.token ? session(detail.token) : status(detail.error, true));
} else if (location.origin === "http://localhost:26359" && /^\/(?:index\.html)?$/.test(location.pathname)) {
  const script = document.createElement("script");
  script.src = "https://shoo.dev/shoo.js"; script.dataset.shooScope = "profile email";
  const show = () => { session(Shoo.getIdentity().token); controls(); };
  script.onload = () => { Shoo.subscribe(show); show(); };
  script.onerror = () => { authError = "Couldn’t load Google sign-in. Reload to try again."; ready(); };
  document.head.append(script);
} else authError = "Open in ArfanHtml2 0.7.5 or later, or run pnpm spool and visit http://localhost:26359/.";
load();
})();
