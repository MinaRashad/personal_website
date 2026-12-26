// Run with: node --test Blog/_editor/post.test.js
const test = require("node:test");
const assert = require("node:assert");
const Post = require("./post.js");
/** The body on one line, without the indentation. */
const html = (s) => Post.toHtml(s).body.replace(/\s*\n\s*/g, " ").replace(/&emsp;/g, "").trim();

test("text formatting", () => {
  assert.equal(html("a **b *c* d** `e<f`"), "<p> a <b>b <i>c</i> d</b> <code>e&lt;f</code> </p>");
  assert.equal(html("*a **b** c*"), "<p> <i>a <b>b</b> c</i> </p>");
  assert.equal(html("2 * 3 * 4 and snake_case_name"), "<p> 2 * 3 * 4 and snake_case_name </p>");
  assert.equal(html("\\*not italic\\*"), "<p> *not italic* </p>");
});

test("links and pictures", () => {
  assert.equal(html("[me](../a.html)"), '<p> <a href="../a.html">me</a> </p>');
  assert.match(html("[w](https://en.wikipedia.org/wiki/A_(b))"), /href="https:\/\/en.wikipedia.org\/wiki\/A_\(b\)" target="_blank"/);
  assert.match(html("[x](javascript:alert(1))"), /href="#"/);
  assert.match(html('![a "cat"](cat.png)'), /<img src="cat.png" alt="a &quot;cat&quot;"/);
});

test("math keeps its LaTeX, with nothing else touched", () => {
  assert.equal(html("so $a_1 * b * c < d$ ok"), "<p> so \\(a_1 * b * c &lt; d\\) ok </p>");
  assert.equal(html("$$\nf(x)\n= x^2\n$$"), "<p>\\[f(x) = x^2\\]</p>");
  assert.equal(html("$$ a $$"), "<p>\\[a\\]</p>");
  assert.equal(html("$\\{x\\}$"), "<p> \\(\\{x\\}\\) </p>");
});

test("money is not math", () => {
  assert.equal(html("it costs $5 or $10 today"), "<p> it costs <span>$</span>5 or <span>$</span>10 today </p>");
  assert.equal(html("\\$x\\$"), "<p> <span>$</span>x<span>$</span> </p>");
});

test("blocks", () => {
  assert.equal(html("- a\n- b\n\n1. c\n2. d"), "<ul> <li>a</li> <li>b</li> </ul> <ol> <li>c</li> <li>d</li> </ol>");
  assert.equal(html("> a\n> b"), "<blockquote>a<br> b</blockquote>");
  assert.equal(html("one\ntwo\n\nthree"), "<p> one two </p> <p> three </p>");
  assert.equal(html("## A\n### B\n---"), "<h2>A</h2> <h3>B</h3> <hr>");
});

test("code is copied exactly", () => {
  const body = Post.toHtml("```js\nif (a < b) {\n\n    $x$ **no**\n}\n```\nafter").body;
  assert.ok(body.includes("<pre><code>if (a &lt; b) {\n\n    $x$ **no**\n}</code></pre>"));
  assert.match(body, /after/);
});

test("unfinished code or math does not lose text", () => {
  assert.match(html("```\nstill typing"), /still typing/);
  const body = html("$$\nx + 1\n\nnext paragraph");
  assert.match(body, /x \+ 1/);
  assert.match(body, /next paragraph/);
});

test("HTML in the text is shown, not run", () => {
  assert.equal(html("<script>alert(1)</script>"), "<p> &lt;script&gt;alert(1)&lt;/script&gt; </p>");
});

test("the page has the title, date and number", () => {
  const page = Post.page("# RACE // $5 & more\n\nHi", { date: "2026-12-26", log: "004" });
  assert.match(page, /<title>DEVLOG_004: RACE \/\/ \$5 &amp; more \| Terminal Logs<\/title>/);
  assert.match(page, /DATE: 2026-12-26 \| STATUS: DECLASSIFIED/);
  assert.equal(page.match(/<h1/g).length, 1);
  assert.equal(Post.fileName("ULTRA_POKER // Goodbye, XOR!"), "ultra-poker-goodbye-xor.html");
  assert.equal(Post.fileName("مرحبا"), "post.html");
});

test("positions match the text, so the editor hides the right letters", () => {
  const line = "x **a $b$ [c](d)** y";
  const check = (parts) => parts.forEach((p) => {
    if (p.children) { assert.equal(line.slice(p.innerFrom, p.innerTo), p.text); check(p.children); }
    else assert.ok(line.slice(p.from, p.to).includes(p.text));
  });
  check(Post.inline(line));
  assert.deepEqual(Post.inline(line)[0].children.map((p) => p.type), ["math", "link"]);
});
