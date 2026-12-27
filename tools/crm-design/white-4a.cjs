// The CRM's whites by what they are (2026-12-27, IR's own look — .claude/rules/revenue/revenue-app.md › IR'S OWN LOOK):
// a `#fff` a surface is drawn in → var(--crm-card), one lettering or an icon on a filled button is drawn in →
// var(--crm-on). Both are #FFFFFF everywhere but in IR's dark mode (globals.css), so nothing else moves.
//   white(code) → the code with each `#fff` named by the property it is the value of; one it cannot place is left.
// Run by every generator last of all (the patches match `#fff`), and over the hand-written screens:
//   node tools/crm-design/white-4a.cjs --apply <file…>
const ON = /^(color|colour|fg|\w*Fg|stroke|fill|\w*Color)$/i;
const CARD = /^(background|backgroundColor|bg|\w*Bg|\w*Background|dot|border\w*|boxShadow|outline|sbg|stbg|tbg)$/;

function white(code) {
  return code.split("\n").map(line => /palette:keep|^\s*(\*|\/\/)/.test(line) ? line : line.replace(/#fff(?![0-9A-Za-z])/gi, (hex, at) => {
    const keys = [...line.slice(Math.max(0, at - 400), at).matchAll(/([A-Za-z-]\w*)["']?\s*(?::|===|!==|=(?!>))\s*/g)].reverse();
    for (const [, key] of keys) {
      if (ON.test(key)) return "var(--crm-on)";
      if (CARD.test(key)) return "var(--crm-card)";
    }
    return hex;
  })).join("\n");
}

module.exports = white;

if (require.main === module) {
  const fs = require("fs");
  const [flag, ...files] = process.argv.slice(2);
  if (flag !== "--apply" || !files.length) { console.error("usage: node tools/crm-design/white-4a.cjs --apply <file…>"); process.exit(1); }
  for (const f of files) {
    const before = fs.readFileSync(f, "utf8"), after = white(before);
    if (after !== before) fs.writeFileSync(f, after);
  }
}
