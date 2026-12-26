/**
 * Turns the text of a blog post into a page like the ones in Blog/entries.
 * The editor uses the same functions to decide what to render.
 *
 * What you can write:
 *   # Title            ## Section        ### Smaller section
 *   **bold**  *italic*  `code`  [link](address)  ![description](picture)
 *   - list             1. numbered list  > quote          ---
 *   $x^2$ math in a sentence             $$ x^2 $$ math on its own, also over many lines
 *   ``` before and after code            \$ \* \` for the plain character
 */
const Post = (() => {
  const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /** Only addresses that are safe to put in a page. */
  const safeUrl = (url) => (/^\s*(javascript|data|vbscript):/i.test(url) ? "#" : url.trim());

  const RULES = [
    ["escape", /^\\([\\`*_$[\]!#>-])/],
    ["code", /^`([^`]+)`/],
    ["mathBlock", /^\$\$(.+?)\$\$/],
    ["math", /^\$(?!\s)((?:\\.|[^$\\])*?[^\s\\]|(?:\\.|[^$\\])*?\\[^\s])\$(?!\d)/],
    ["image", /^!\[([^\]]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/],
    ["link", /^\[([^\]]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/],
    ["bold", /^\*\*(?!\s)(.+?)(?<!\s)\*\*(?!\*)/],
    ["italic", /^\*(?![\s*])((?:\*\*.+?\*\*|[^*])+?)(?<!\s)\*(?!\*)/]
  ];
  const OPENING = { bold: 2, italic: 1, link: 1 };

  /**
   * Find the formatted parts of one line.
   * @returns {{type: string, from: number, to: number, text: string, url?: string,
   *   innerFrom?: number, innerTo?: number, children?: object[]}[]}
   */
  function inline(line, offset = 0) {
    const found = [];
    for (let i = 0; i < line.length;) {
      let part = null;
      if ("\\`$![*".includes(line[i])) {
        for (const [type, rule] of RULES) {
          const m = rule.exec(line.slice(i));
          if (!m) continue;
          part = { type, from: offset + i, to: offset + i + m[0].length, text: m[1] };
          if (m[2] !== undefined) part.url = m[2];
          if (OPENING[type]) {
            part.innerFrom = part.from + OPENING[type];
            part.innerTo = part.innerFrom + m[1].length;
            part.children = inline(m[1], part.innerFrom);
          }
          break;
        }
      }
      if (part) { found.push(part); i = part.to - offset; } else i++;
    }
    return found;
  }

  /**
   * Split the text into blocks. `from` and `to` are line numbers, `to` is included.
   * @param {string[]} lines
   */
  function blocks(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;
      if ((m = /^\s*(```+)\s*([\w-]*)\s*$/.exec(line))) {
        let end = i + 1;
        while (end < lines.length && lines[end].trim() !== m[1]) end++;
        const closed = end < lines.length;
        out.push({ type: "code", from: i, to: closed ? end : lines.length - 1, closed, text: lines.slice(i + 1, end).join("\n") });
        i = out.at(-1).to;
      } else if (/^\s*\$\$/.test(line)) {
        // Math on its own: ends at the next $$, on this line or a later one
        let end = i, rest = line.trim().slice(2), text = null;
        const same = rest.indexOf("$$");
        if (same >= 0 && !rest.slice(same + 2).trim()) text = rest.slice(0, same);
        else if (same < 0) {
          const inside = [rest];
          for (end = i + 1; end < lines.length; end++) {
            const at = lines[end].indexOf("$$");
            if (at >= 0) { if (!lines[end].slice(at + 2).trim()) { inside.push(lines[end].slice(0, at)); text = inside.join("\n"); } break; }
            if (!lines[end].trim() && !inside.at(-1).trim() && inside.length > 1) break;
            inside.push(lines[end]);
          }
        }
        if (text !== null) { out.push({ type: "math", from: i, to: end, text: text.trim() }); i = end; }
        else out.push({ type: "text", from: i, to: i, start: 0 });
      } else if (!line.trim()) out.push({ type: "empty", from: i, to: i });
      else if ((m = /^(#{1,3})\s+/.exec(line))) out.push({ type: "heading", level: m[1].length, from: i, to: i, start: m[0].length });
      else if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) out.push({ type: "line", from: i, to: i });
      else if ((m = /^\s*[-*]\s+/.exec(line))) out.push({ type: "bullet", from: i, to: i, start: m[0].length });
      else if ((m = /^\s*(\d+)[.)]\s+/.exec(line))) out.push({ type: "number", number: Number(m[1]), from: i, to: i, start: m[0].length });
      else if ((m = /^\s*>\s?/.exec(line))) out.push({ type: "quote", from: i, to: i, start: m[0].length });
      else out.push({ type: "text", from: i, to: i, start: 0 });
    }
    return out;
  }

  /** The formatted parts of one line as HTML. Math stays LaTeX, KaTeX renders it in the post. */
  function inlineHtml(line) {
    const render = (text, parts, offset) => {
      let html = "", at = 0;
      for (const p of parts) {
        html += plain(text.slice(at, p.from - offset));
        const inner = p.children ? render(p.text, p.children, p.innerFrom) : "";
        html += p.type === "escape" ? plain(p.text) :
          p.type === "code" ? `<code>${escapeHtml(p.text)}</code>` :
          p.type === "math" ? `\\(${escapeHtml(p.text)}\\)` :
          p.type === "mathBlock" ? `\\[${escapeHtml(p.text)}\\]` :
          p.type === "image" ? `<img src="${escapeHtml(safeUrl(p.url))}" alt="${escapeHtml(p.text)}" style="max-width: 100%">` :
          p.type === "link" ? `<a href="${escapeHtml(safeUrl(p.url))}"${/^https?:/i.test(p.url) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${inner}</a>` :
          p.type === "bold" ? `<b>${inner}</b>` : `<i>${inner}</i>`;
        at = p.to - offset;
      }
      return html + plain(text.slice(at));
    };
    return render(line, inline(line), 0);
  }
  // Two characters that KaTeX would take for math are kept apart
  const plain = (s) => escapeHtml(s).replace(/\$/g, "<span>$</span>").replace(/\\(?=[([])/g, "<span>\\</span>");

  /** The words of a line without any formatting. */
  function plainText(line) {
    let out = "", at = 0;
    for (const p of inline(line)) { out += line.slice(at, p.from) + (p.children ? plainText(p.text) : p.text); at = p.to; }
    return out + line.slice(at);
  }

  /** @returns {{title: string, body: string}} the title is the first "# " line */
  function toHtml(source) {
    const lines = source.replace(/\r\n?/g, "\n").split("\n"), all = blocks(lines);
    const pad = " ".repeat(16);
    let title = "", body = [], i = 0;
    const content = (b) => inlineHtml(lines[b.from].slice(b.start));
    /** Blocks of the same type that follow each other */
    const group = (type) => { const g = []; while (i < all.length && all[i].type === type) g.push(all[i++]); return g; };
    while (i < all.length) {
      const b = all[i];
      if (b.type === "heading") {
        if (b.level === 1 && !title) title = plainText(lines[b.from].slice(b.start)).trim();
        else body.push(`${body.length ? "\n" : ""}${pad}<h${Math.max(2, b.level)}>${content(b)}</h${Math.max(2, b.level)}>`);
        i++;
      } else if (b.type === "code") {
        // KaTeX and the browser both leave the inside of <pre> alone
        body.push(`${pad}<pre><code>${escapeHtml(b.text)}</code></pre>`); i++;
      } else if (b.type === "math") { body.push(`${pad}<p>\\[${escapeHtml(b.text)}\\]</p>`); i++; }
      else if (b.type === "line") { body.push(`${pad}<hr>`); i++; }
      else if (b.type === "bullet" || b.type === "number") {
        const tag = b.type === "bullet" ? "ul" : "ol", start = tag === "ol" && b.number !== 1 ? ` start="${b.number}"` : "";
        body.push(`${pad}<${tag}${start}>\n${group(b.type).map((x) => `${pad}    <li>${content(x)}</li>`).join("\n")}\n${pad}</${tag}>`);
      } else if (b.type === "quote") body.push(`${pad}<blockquote>${group("quote").map(content).join("<br>\n" + pad)}</blockquote>`);
      else if (b.type === "text") {
        const g = group("text"), onlyImage = g.length === 1 && /^!\[[^\]]*\]\(\S*\)\s*$/.test(lines[g[0].from]);
        body.push(`${pad}<p>\n${pad}    ${onlyImage ? "" : "&emsp;&emsp;&emsp;"}${g.map(content).join("\n" + pad + "    ")}\n${pad}</p>`);
      } else i++;
    }
    return { title, body: body.join("\n") };
  }

  /**
   * The whole page.
   * @param {string} source
   * @param {{date: string, status?: string, log?: string}} info log is the devlog number, like "004"
   */
  function page(source, { date, status = "DECLASSIFIED", log = "" }) {
    const { title, body } = toHtml(source), name = title || "UNTITLED";
    const katex = "https://cdn.jsdelivr.net/npm/katex@0.11.1/dist/";
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(`${log ? `DEVLOG_${log}: ` : ""}${name}`)} | Terminal Logs</title>
    <link rel="stylesheet" href="../../fonts.css">
    <link rel="stylesheet" href="../blog.css">
    <link rel="stylesheet" href="${katex}katex.min.css" integrity="sha384-zB1R0rpPzHqg7Kpt0Aljp8JPLqbXI3bhnPWROx27a9N0Ll6ZP/+DiW/UqRcLbRjq" crossorigin="anonymous">
    <script defer src="${katex}katex.min.js" integrity="sha384-y23I5Q6l+B6vatafAwxRu/0oK/79VlbSz7Q9aiSZUvyWYIYsd+qj+o24G5ZU2zJz" crossorigin="anonymous"></script>
    <script defer src="${katex}contrib/auto-render.min.js" integrity="sha384-kWPLUVMOks5AQFrykwIup5lo0m3iMkkHrD0uJ4H5cjeGihAutqP0yW0J6dpFiVkI" crossorigin="anonymous" onload="renderMathInElement(document.body);"></script>
</head>
<body>
    <div class="terminal-container">
        <a href="../index.html" class="back-link">&lt; BACK TO LOGS</a>

        <article>
            <header>
                <h1 class="prompt">${plain(name)}<span class="cursor"></span></h1>
                <div class="post-meta">DATE: ${escapeHtml(date)}${status ? ` | STATUS: ${escapeHtml(status)}` : ""}</div>
            </header>

            <section class="content">

${body}

            </section>
        </article>
    </div>
</body>
</html>
`;
  }

  /** The entry for the list in Blog/index.html. */
  function listItem({ title, date, log, file, description }) {
    return `            <li class="post-item">
                <span class="date">${escapeHtml(date)}</span>
                <a href="entries/${escapeHtml(file)}">${escapeHtml(`${log ? `DEVLOG_${log}: ` : ""}${title}`)}</a>
                <p style="font-size: 0.9em; margin-top: 5px; color: var(--text-dim);">${escapeHtml(description)}</p>
            </li>`;
  }

  /** "ULTRA_POKER // Goodbye" becomes "ultra-poker-goodbye.html" */
  const fileName = (title) => (title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "post") + ".html";

  return { inline, blocks, toHtml, page, listItem, fileName, plainText };
})();

if (typeof module !== "undefined") module.exports = Post;
