import { readFile } from "node:fs/promises";

const files = [
  "client/src/index.css",
  "client/src/pages/Landing/sections/LandingNavbar.tsx",
  "client/src/pages/Hero/sections/HeroHeader.tsx",
];

let staticPixelCount = 0;
let anyCount = 0;
const findings = [];

for (const file of files) {
  let source = await readFile(file, "utf8");
  if (file === "client/src/index.css") {
    const headerStart = source.indexOf(".landing-header__inner");
    const headerEnd = source.indexOf(".hero-header__inner");
    const heroEnd = headerEnd >= 0 ? source.indexOf("}", headerEnd) + 1 : source.length;
    source = [
      headerStart >= 0 ? source.slice(headerStart, headerEnd) : "",
      headerEnd >= 0 ? source.slice(headerEnd, heroEnd) : "",
    ].join("\n");
  }

  for (const match of source.matchAll(/([0-9]+(?:\.[0-9]+)?px)/gi)) {
    const line = source.slice(0, match.index).split("\n").length;
    const lineText = source.split("\n")[line - 1] ?? "";
    const allowedBorder = /^1px$/.test(match[1]) && /border|outline/.test(lineText);
    if (!allowedBorder) {
      staticPixelCount++;
      findings.push(`${file}:${line}: ${match[1]}`);
    }
  }

  for (const match of source.matchAll(/\bany\b/g)) {
    const line = source.slice(0, match.index).split("\n").length;
    anyCount++;
    findings.push(`${file}:${line}: any`);
  }
}

const css = await readFile("client/src/index.css", "utf8");
const requiredTokens = [
  "--header-height",
  "--header-padding-x",
  "--header-action-gap",
  "--header-logo-font-size",
  "--header-action-height",
  "--header-icon-button-size",
];
const missingTokens = requiredTokens.filter((token) => !css.includes(token));

console.log(`Header audit: ${staticPixelCount} static px finding(s), ${anyCount} any finding(s), ${missingTokens.length} missing token(s).`);
for (const finding of findings) console.log(`- ${finding}`);
for (const token of missingTokens) console.log(`- missing token: ${token}`);

if (staticPixelCount > 0 || anyCount > 0 || missingTokens.length > 0) process.exit(1);
