(() => {
"use strict";
const $ = id => document.getElementById(id);
const API = "https://backend1.arfanc.com/images";
const native = navigator.userAgent.includes("ArfanHtml2-Prism/1");
const sample = "Generate one square image of a tiny orange cabin in a lavender field at dusk, sweeping indigo hills under a golden moon, vintage screen print with subtle paper grain. No text.";
const system = matchMedia("(prefers-color-scheme: dark)");
function theme() {
  const t = document.documentElement.dataset.theme;
  $("theme").setAttribute("aria-checked", t ? t === "dark" : system.matches);
}
$("theme").onclick = () => {
  const t = $("theme").getAttribute("aria-checked") === "true" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("library1.prism.theme", t); } catch {}
  theme();
};
system.addEventListener("change", theme); theme();
let session, page, selected;
function message(text, error = false) {
  $("status").textContent = text; $("status").classList.toggle("error", error);
}
function controls() {
  const n = [...$("prompt").value.trim()].length;
  $("count").textContent = `${n.toLocaleString()} / 2,000`;
  $("submit").textContent = session ? "Generate image" : "Continue with Google";
  $("submit").disabled = session ? !n || !$("model").value || $("model").disabled : !window.Shoo;
  $("native").hidden = !native || !!session;
  $("submit").hidden = native && !session;
  $("account").hidden = $("gallery").hidden = !session;
  $("fields").disabled = $("actions").inert = $("gallery").inert = !!session?.busy;
}
function fill(text) { $("prompt").value = text; controls(); $("prompt").focus(); }
$("prompt").oninput = controls;
$("sample").onclick = () => fill(sample);
$("reuse").onclick = () => {
  if (page.models.some(m => m.model === selected.model && m.configured)) $("model").value = selected.model;
  fill(selected.prompt);
};
function preview(row) {
  selected = row;
  $("preview").src = row?.url || "poster.jpg";
  $("preview").alt = $("caption").textContent = row?.prompt || sample;
  $("title").textContent = row ? page.models.find(m => m.model === row.model)?.label || row.model : "Sample · Nano Banana 3";
  $("size").textContent = row ? `${row.mime.split("/")[1].toUpperCase()} · ${Math.ceil(row.size/1024)} KB` : "";
  $("actions").hidden = !row;
  if (row) {
    $("download").href = row.url;
    $("download").download = `prism-${row.id}.${row.mime.split("/")[1]}`;
  } else $("download").removeAttribute("href");
  for (const button of $("list").children) button.setAttribute("aria-current", String(row?.id === button.dataset.id));
}
$("download").hidden = native; // the library viewer blocks file downloads
$("copy").hidden = !window.ClipboardItem || !navigator.clipboard?.write;
$("copy").onclick = async () => {
  const image = $("preview"), canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  try {
    canvas.getContext("2d").drawImage(image, 0, 0);
    const png = new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png":png })]);
    message("Image copied.");
  } catch { message("Can’t copy yet. Wait for the image or open the browser preview to download it.", true); }
};
function clearGallery() {
  for (const row of page?.images || []) if (row.url) URL.revokeObjectURL(row.url);
  page = null; $("list").replaceChildren(); preview();
}
async function send(active, method, path = "", body) {
  const signal = active.controller.signal;
  const res = await fetch(API + path, { method, signal, redirect:"error", headers: {
    Authorization: "Bearer " + active.token, ...(body && {"Content-Type":"application/json"})
  }, body: body && JSON.stringify(body) });
  const data = res.ok && res.headers.get("Content-Type")?.startsWith("image/") ? await res.blob() : await res.json();
  signal.throwIfAborted();
  if (!res.ok) throw Object.assign(new Error(data.error), { status:res.status });
  return data;
}
async function run(text, fn) {
  const active = session;
  if (!active || active.busy) return;
  active.busy = true; controls(); message(text);
  try { await fn(active); }
  catch (e) {
    if (active !== session) return;
    if (e.status === 401) {
      signOut();
      return message("Prism couldn’t verify your login. Check that backend1 has the Prism site enabled, then sign in again.", true);
    }
    message(e.status ? e.message : "Couldn’t reach backend1. Refresh your gallery before trying again.", true);
  } finally { if (session === active) { active.busy = false; controls(); } }
}
async function show(active, row, tile) {
  if (!row.url) {
    const blob = await send(active, "GET", "/" + row.id);
    if (session !== active || !page?.images.includes(row)) return;
    row.url = URL.createObjectURL(blob);
    tile.src = row.url;
  }
}
const visible = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    visible.unobserve(entry.target);
    const row = page?.images.find(r => r.id === entry.target.dataset.id);
    if (row) show(session, row, entry.target.firstChild).catch(() => {}); // click retries with a visible error
  }
});
function tile(row) {
  const button = document.createElement("button"), img = document.createElement("img"), label = document.createElement("span");
  button.dataset.id = row.id; button.title = row.prompt;
  img.alt = ""; label.textContent = row.prompt; label.dir = "auto";
  button.append(img, label);
  button.onclick = () => run("Opening…", async active => {
    await show(active, row, img); preview(row); message(""); $("preview").scrollIntoView({block:"nearest"});
  });
  return button;
}
async function load(active, after, openId) {
  const result = await send(active, "GET", after ? "?after=" + encodeURIComponent(after) : "");
  if (!after) {
    visible.disconnect(); clearGallery(); page = result;
    const previous = $("model").value;
    $("model").replaceChildren(...page.models.map(m => {
      const option = new Option(m.label + (m.configured ? "" : " · needs key"), m.model);
      option.disabled = !m.configured; return option;
    }));
    const enabled = page.models.filter(m => m.configured);
    $("model").disabled = !enabled.length;
    $("model").value = enabled.find(m => m.model === previous)?.model || enabled[0]?.model || "";
  } else { page.images.push(...result.images); page.next = result.next; }
  $("empty").hidden = !!page.images.length;
  $("more").hidden = !page.next;
  const first = after ? null : result.images.find(r => r.id === openId) || result.images[0];
  for (const row of result.images) {
    const button = tile(row); $("list").append(button);
    if (row === first) { await show(active, row, button.firstChild); preview(row); }
    else visible.observe(button);
  }
  message($("model").disabled ? "Set a provider key on backend1 to generate images." : openId ? "Image saved to your gallery." : "");
}
$("refresh").onclick = () => run("Loading…", active => load(active));
$("more").onclick = () => run("Loading…", active => load(active, page.next));
$("delete").onclick = () => {
  if (!confirm("Delete this image and its saved prompt from backend1?")) return;
  run("Deleting…", async active => {
    await send(active, "DELETE", "/" + selected.id);
    visible.disconnect(); clearGallery(); await load(active);
  });
};
$("form").onsubmit = e => {
  e.preventDefault();
  if (!session) return window.Shoo?.startSignIn();
  const prompt = $("prompt").value.trim(), model = $("model").value;
  if (!prompt || !model) return;
  run("Generating your image…", async active => {
    const row = await send(active, "POST", "", { prompt, model });
    message("Saved. Opening image…"); await load(active, null, row.id);
  });
};
function login(token) {
  if (session?.token === token) return;
  session?.controller.abort(); visible.disconnect(); clearGallery();
  if (session) $("prompt").value = "";
  session = token ? { token, controller:new AbortController() } : null;
  $("user").textContent = token ? "Signed in" : "";
  $("model").disabled = true;
  message(""); controls();
  if (session) run("Loading gallery…", active => load(active));
}
function signOut() {
  if (native) location.replace("native-signout"); else window.Shoo?.clearIdentity();
  login(undefined);
}
$("out").onclick = signOut;
preview(); controls();
if (native) {
  $("native").onclick = () => message("Complete sign-in in the macOS browser window.");
  window.addEventListener("prism-login", ({detail}) => detail.token ? login(detail.token) : message(detail.error, true));
} else if (location.origin === "http://localhost:26360" && /^\/(?:index\.html)?$/.test(location.pathname)) {
  const script = document.createElement("script");
  script.src = "https://shoo.dev/shoo.js"; script.dataset.shooScope = "profile email";
  const sync = () => { login(Shoo.getIdentity().token); controls(); };
  script.onload = () => { Shoo.subscribe(sync); sync(); };
  script.onerror = () => message("Can’t load Google sign-in. Reload to try again.", true);
  document.head.append(script);
} else message("Open Prism in ArfanHtml2 0.7.5 or visit http://localhost:26360/ after running pnpm prism.");
})();
