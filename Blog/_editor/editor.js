/* The writing page. Every line is rendered except the ones with the cursor. post.js decides what is what. */
"use strict";

const $ = (id) => document.getElementById(id);
const el = (tag, cls = "", text = "") => {
  const n = document.createElement(tag);
  n.className = cls; n.textContent = text;
  return n;
};
const ENTRIES = new URL("../entries/", location.href).href; // pictures in a post start from here

if (typeof CodeMirror === "undefined") {
  $("writing").textContent = "The editor could not load. It needs internet the first time you open it.";
  throw new Error("CodeMirror did not load");
}

const cm = CodeMirror($("writing"), {
  lineWrapping: true,
  viewportMargin: Infinity,
  inputStyle: "textarea", // "contenteditable" has a spelling check, but can lose letters when Enter comes quickly
  autofocus: true,
  indentWithTabs: false,
  tabSize: 2
});

/* ---------- Rendering ---------- */

const mathCache = new Map();
function mathNode(tex, display) {
  const node = el("span", display ? "mathBlock" : "mathInline");
  const key = (display ? "D" : "I") + tex;
  if (!mathCache.has(key)) {
    if (typeof katex === "undefined") return el("span", "noMath", tex);
    if (mathCache.size > 2000) mathCache.clear();
    mathCache.set(key, katex.renderToString(tex, { displayMode: display, throwOnError: false }));
  }
  node.innerHTML = mathCache.get(key); // made by KaTeX, which escapes the text
  return node;
}

let blocks = [];
const drawn = new Map(); // first line of a block -> what was added to the editor for it

function erase(record) {
  record.marks.forEach((m) => m.clear());
  record.classes.forEach(([line, cls]) => cm.removeLineClass(line, "text", cls));
  record.widget?.clear();
}

function drawBlock(block, active) {
  const record = { marks: [], classes: [], widget: null };
  const n = block.from;
  const style = (line, cls) => { record.classes.push([cm.addLineClass(line, "text", cls), cls]); };
  const mark = (from, to, options, lastLine = n) => {
    record.marks.push(cm.markText({ line: n, ch: from }, { line: lastLine, ch: to }, options));
  };
  const hide = (from, to) => { if (to > from) mark(from, to, { collapsed: true }); };
  const replace = (from, to, node, lastLine) => {
    const m = { replacedWith: node, handleMouseEvents: false };
    mark(from, to, m, lastLine);
    // A picture or a formula can change its size after it loads
    node.addEventListener("load", () => record.marks.forEach((x) => x.changed()), true);
  };
  const preview = (nodes) => {
    const box = el("div", "live");
    box.append(...nodes);
    record.widget = cm.addLineWidget(block.to, box, { coverGutter: false });
  };

  if (block.type === "math") {
    if (active) preview([mathNode(block.text, true)]);
    else replace(0, cm.getLine(block.to).length, mathNode(block.text, true), block.to);
    return record;
  }
  if (block.type === "code") {
    for (let i = block.from; i <= block.to; i++) {
      style(i, "codeLine");
      if (i === block.from || (i === block.to && block.closed)) style(i, "fence");
    }
    return record;
  }
  if (block.type === "empty") return record;

  const line = cm.getLine(n);
  if (block.type === "line") { if (!active) replace(0, line.length, el("span", "rule")); return record; }
  if (block.type === "heading") style(n, "h" + block.level);
  if (block.type === "quote") style(n, "quote");
  if (!active) style(n, "shown");
  if (block.start) {
    if (active) mark(0, block.start, { className: "mark" });
    else if (block.type === "bullet") replace(0, block.start, el("span", "mark", "  \u2022 "));
    else if (block.type === "number") mark(0, block.start, { className: "mark" });
    else hide(0, block.start);
  }

  const formulas = [];
  const decorate = (parts) => parts.forEach((p) => {
    const isMath = p.type === "math" || p.type === "mathBlock";
    if (isMath) formulas.push(mathNode(p.text, false));
    if (p.children) {
      mark(p.innerFrom, p.innerTo, { className: p.type });
      if (!active) { hide(p.from, p.innerFrom); hide(p.innerTo, p.to); }
      decorate(p.children);
    } else if (p.type === "code") {
      mark(p.from + 1, p.to - 1, { className: "code" });
      if (!active) { hide(p.from, p.from + 1); hide(p.to - 1, p.to); }
    } else if (active) mark(p.from, p.to, { className: "mark" });
    else if (isMath) replace(p.from, p.to, mathNode(p.text, p.type === "mathBlock"));
    else if (p.type === "escape") hide(p.from, p.from + 1);
    else if (p.type === "image") {
      const img = el("img", "picture");
      img.alt = p.text || p.url;
      try { img.src = /^\s*(javascript|vbscript):/i.test(p.url) ? "" : new URL(p.url, ENTRIES).href; } catch { /* unfinished address */ }
      replace(p.from, p.to, img);
    }
  });
  decorate(Post.inline(line.slice(block.start), block.start));
  if (active && formulas.length) preview(formulas); // see the formula while writing it
  return record;
}

/** Render what changed since the last time. */
function refresh() {
  if (cm.display.input.composing) return; // in the middle of an accent
  cm.operation(() => {
    const lines = cm.getValue().split("\n");
    blocks = Post.blocks(lines);
    const selections = cm.listSelections().map((s) => [s.from().line, s.to().line]);
    const seen = new Set(), todo = [];
    for (const block of blocks) {
      const active = selections.some(([from, to]) => from <= block.to && to >= block.from);
      const handle = cm.getLineHandle(block.from);
      const look = JSON.stringify([block.type, block.level, block.closed, active, lines.slice(block.from, block.to + 1)]);
      seen.add(handle);
      const old = drawn.get(handle);
      if (old && old.look === look && old.marks.every((m) => m.find())) continue;
      todo.push([block, active, handle, look, old]);
    }
    for (const [handle, record] of drawn) if (!seen.has(handle)) { erase(record); drawn.delete(handle); }
    for (const [, , , , old] of todo) if (old) erase(old);
    for (const [block, active, handle, look] of todo) drawn.set(handle, Object.assign(drawBlock(block, active), { look }));
  });
}

/* ---------- Keys inside the text ---------- */

/** Up and down stop at every hidden formula instead of jumping over it. */
function vertical(dir) {
  const cursor = cm.getCursor();
  const next = cm.findPosV(cursor, dir, "line");
  const block = blocks.find((b) => b.type === "math" && b.from <= cursor.line + dir && b.to >= cursor.line + dir);
  const inside = block && cursor.line >= block.from && cursor.line <= block.to;
  if (cm.somethingSelected() || !block || inside || next.line === cursor.line && !next.hitSide) return cm.execCommand(dir > 0 ? "goLineDown" : "goLineUp");
  const line = dir > 0 ? block.from : block.to;
  cm.operation(() => { cm.setCursor({ line, ch: dir > 0 ? 0 : cm.getLine(line).length }); });
}

/** Put marks around the selected text, or take them away if they are there. */
function wrap(before, after = before) {
  cm.operation(() => {
    const from = cm.getCursor("from"), to = cm.getCursor("to"), text = cm.getSelection();
    const around = cm.getRange({ line: from.line, ch: Math.max(0, from.ch - before.length) }, from) === before &&
      cm.getRange(to, { line: to.line, ch: to.ch + after.length }) === after;
    if (around && (text || before.length > 0)) {
      cm.replaceRange(text, { line: from.line, ch: from.ch - before.length }, { line: to.line, ch: to.ch + after.length });
      const start = { line: from.line, ch: from.ch - before.length };
      cm.setSelection(start, { line: to.line, ch: to.ch - (to.line === from.line ? before.length : 0) });
      return;
    }
    cm.replaceSelection(before + text + after);
    cm.setSelection({ line: from.line, ch: from.ch + before.length }, { line: to.line, ch: to.ch + (to.line === from.line ? before.length : 0) });
  });
}

/** Put the selected text, or an empty line, between two lines like $$ or ```. */
function wrapBlock(mark) {
  cm.operation(() => {
    const from = cm.getCursor("from"), to = cm.getCursor("to"), text = cm.getSelection();
    const above = cm.getLine(from.line).slice(0, from.ch).trim() ? "\n" : "", below = cm.getLine(to.line).slice(to.ch).trim() ? "\n" : "";
    cm.replaceSelection(`${above}${mark}\n${text}\n${mark}${below}`);
    const line = from.line + (above ? 1 : 0) + 1 + text.split("\n").length - 1;
    cm.setCursor({ line, ch: cm.getLine(line).length });
  });
}

function link() {
  const text = cm.getSelection(), from = cm.getCursor("from");
  cm.replaceSelection(`[${text}]()`);
  if (text.includes("\n")) return;
  cm.setCursor({ line: from.line, ch: from.ch + (text ? text.length + 3 : 1) }); // to the address, or to the words
}

/** Enter goes on with a list or a quote, and an empty item ends it. */
function enter() {
  const at = cm.getCursor(), line = cm.getLine(at.line);
  const block = blocks.find((b) => b.from <= at.line && b.to >= at.line);
  const m = block && ["bullet", "number", "quote"].includes(block.type) && /^(\s*)([-*]|\d+[.)]|>)(\s*)/.exec(line);
  if (!m || cm.somethingSelected() || at.ch < m[0].length) return cm.execCommand("newlineAndIndent");
  if (!line.slice(m[0].length).trim()) return cm.replaceRange("", { line: at.line, ch: 0 }, { line: at.line, ch: line.length });
  const next = /^\d/.test(m[2]) ? String(parseInt(m[2], 10) + 1) + m[2].at(-1) : m[2];
  cm.replaceSelection(`\n${m[1]}${next}${m[3] || " "}`);
}

cm.setOption("extraKeys", {
  Up: () => vertical(-1),
  Down: () => vertical(1),
  Enter: enter,
  Tab: () => cm.replaceSelection("  "),
  "Shift-Tab": false, // leaves the text
  "Ctrl-B": () => wrap("**"), "Cmd-B": () => wrap("**"),
  "Ctrl-I": () => wrap("*"), "Cmd-I": () => wrap("*"),
  "Ctrl-K": link, "Cmd-K": link,
  "Ctrl-M": () => wrap("$"),
  "Alt-M": () => wrapBlock("$$"),
  "Alt-C": () => wrapBlock("```")
});

/* ---------- Drafts ---------- */

const PREFIX = "blog.draft.";
let draft = null; // the id of the open draft
let timer = 0;

const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* storage blocked */ } },
  drafts() {
    let keys = [];
    try { keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)); } catch { /* storage blocked */ }
    return keys.map((k) => ({ id: k.slice(PREFIX.length), ...store.get(k) })).sort((a, b) => b.changed - a.changed);
  }
};
const title = () => Post.toHtml(cm.getValue()).title;

function save() {
  clearTimeout(timer);
  timer = 0;
  if (!draft) return;
  const text = cm.getValue(), old = store.get(PREFIX + draft);
  if (!text.trim() && !old) return;
  if (old?.text === text) { $("state").textContent = "saved"; return; }
  $("state").textContent = store.set(PREFIX + draft, { ...old, text, changed: Date.now() }) ? "saved" : "NOT SAVED: the browser is blocking storage, use Ctrl+S";
}

function showBar() {
  $("name").textContent = title() || "Untitled";
  const words = cm.getValue().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  $("count").textContent = `${words} ${words === 1 ? "word" : "words"}`;
}

function openDraft(id, text) {
  if (timer) save();
  draft = id;
  store.set("blog.current", id);
  cm.setValue(text);
  cm.clearHistory();
  cm.setCursor(cm.lastLine(), cm.getLine(cm.lastLine()).length);
  refresh();
  showBar();
  $("state").textContent = "";
  cm.focus();
}
const newDraft = (text = "# ") => { openDraft(Date.now().toString(36), text); };

function showDrafts() {
  save();
  const buttons = store.drafts().map((d) => {
    const b = el("button", "", `${Post.toHtml(d.text || "").title || "Untitled"} (${new Date(d.changed).toLocaleString()})`);
    b.type = "button";
    b.dataset.id = d.id;
    b.addEventListener("click", () => { $("drafts").close(); openDraft(d.id, d.text); });
    return b;
  });
  const file = el("button", "", "Open a text file...");
  file.type = "button";
  file.addEventListener("click", () => $("file").click());
  $("draftList").replaceChildren(...buttons, file);
  if (!$("drafts").open) $("drafts").showModal();
  $("draftList").firstChild.focus();
}

$("draftList").addEventListener("keydown", (e) => {
  const list = [...$("draftList").children], i = list.indexOf(document.activeElement), button = list[i];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
  } else if (e.key === "Delete" && button?.dataset.id) {
    if (!button.dataset.sure) { button.dataset.sure = "1"; button.textContent = "Press Delete again to remove: " + button.textContent; return; }
    store.remove(PREFIX + button.dataset.id);
    if (button.dataset.id === draft) { draft = null; newDraft(); }
    showDrafts();
  }
});

$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  const text = await file.text();
  $("drafts").close();
  newDraft(text.replace(/\r\n?/g, "\n"));
  save();
});

/* ---------- Preview and download ---------- */

const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const info = () => ({ date: today(), status: "DECLASSIFIED", log: store.get("blog.nextLog") ?? "004", ...store.get(PREFIX + draft)?.info });

function togglePreview() {
  const frame = $("preview"), opening = frame.hidden;
  frame.hidden = !opening;
  $("writing").hidden = opening;
  if (!opening) { frame.srcdoc = ""; cm.refresh(); cm.focus(); return; }
  frame.onload = () => {
    if (frame.hidden) return;
    frame.contentWindow.addEventListener("keydown", keys, true);
    frame.contentWindow.addEventListener("keyup", lateEscape, true);
    frame.contentWindow.focus();
  };
  frame.srcdoc = Post.page(cm.getValue(), info()).replace("<head>", `<head>\n    <base href="${ENTRIES}">`);
}

function download(name, text, type) {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function showPublish() {
  save();
  const i = info();
  $("fFile").value = i.file || Post.fileName(title());
  $("fLog").value = i.log;
  $("fDate").value = i.date;
  $("fStatus").value = i.status;
  $("fText").value = i.description || "";
  $("publishForm").hidden = false;
  $("after").hidden = true;
  $("publish").showModal();
  $("fFile").select();
}

$("publishForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const i = { file: $("fFile").value.trim(), log: $("fLog").value.trim(), date: $("fDate").value.trim(), status: $("fStatus").value.trim(), description: $("fText").value.trim() };
  store.set(PREFIX + draft, { text: cm.getValue(), changed: Date.now(), info: i }); // so the next download has the same answers
  if (/^\d+$/.test(i.log)) store.set("blog.nextLog", String(Number(i.log) + 1).padStart(i.log.length, "0"));
  download(i.file, Post.page(cm.getValue(), i), "text/html");
  $("aFile").textContent = i.file;
  $("aItem").value = Post.listItem({ title: title() || "UNTITLED", ...i });
  $("copyItem").textContent = "COPY";
  $("publishForm").hidden = true;
  $("after").hidden = false;
  $("copyItem").focus();
});
$("saveText").addEventListener("click", () => {
  download(($("fFile").value.trim() || "post.html").replace(/\.html$/, "") + ".md", cm.getValue(), "text/markdown");
  $("publish").close();
});
$("copyItem").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("aItem").value); $("copyItem").textContent = "COPIED!"; }
  catch { $("aItem").select(); $("copyItem").textContent = "PRESS CTRL+C"; }
});

/* ---------- Keys for the whole page ---------- */

let escapeSeen = false;

/** Extensions like Vimium take the first Escape, and only its keyup arrives here. */
function lateEscape(e) {
  if (e.key !== "Escape") return;
  if (!escapeSeen) {
    const open = document.querySelector("dialog[open]");
    if (open) open.close();
    else if (!$("preview").hidden) togglePreview();
    else cm.focus(); // the extension also takes the focus away
  }
  escapeSeen = false;
}

function keys(e) {
  if (e.key === "Escape" || e.isComposing) escapeSeen = true;
  const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey, key = e.key.toLowerCase();
  const open = document.querySelector("dialog[open]");
  const action = e.key === "F1" ? () => $("help").showModal() :
    ctrl && key === "s" ? showPublish :
    ctrl && key === "o" ? showDrafts :
    ctrl && key === "e" ? togglePreview :
    e.altKey && !e.ctrlKey && key === "n" ? () => { if (!$("preview").hidden) togglePreview(); newDraft(); } :
    e.key === "Escape" && open ? () => open.close() :
    e.key === "Escape" && !$("preview").hidden ? togglePreview : null;
  if (!action) return;
  e.preventDefault();
  e.stopPropagation();
  if (!open || e.key === "Escape") action();
}
document.addEventListener("keydown", keys, true);
document.addEventListener("keyup", lateEscape, true);
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("close", () => { if ($("preview").hidden) cm.focus(); else $("preview").contentWindow.focus(); });
  dialog.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dialog.close()));
}

/* ---------- Start ---------- */

cm.on("changes", () => {
  refresh();
  showBar();
  $("state").textContent = "";
  clearTimeout(timer);
  timer = setTimeout(save, 400);
});
cm.on("cursorActivity", refresh);
cm.getInputField().addEventListener("compositionend", () => setTimeout(refresh, 50));
window.addEventListener("pagehide", save);

const last = store.get("blog.current"), saved = last && store.get(PREFIX + last);
if (saved) openDraft(last, saved.text); else newDraft();
document.fonts?.ready.then(() => cm.refresh());
