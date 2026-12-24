// Looks for credentials and personal data in every file git would commit. Exits 1 on any finding.
// --history also reads every line ever added on any branch or tag, including files that were deleted since.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const RULES = [
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/],
  ["Meta token", /\bEAA[A-Za-z0-9]{40,}/],
  ["AWS key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Google key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Slack token", /\bxox[abprs]-[0-9A-Za-z-]{10,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["Anthropic or OpenAI key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ["Stripe key", /\b[rs]k_live_[0-9A-Za-z]{20,}/],
  ["npm token", /\bnpm_[A-Za-z0-9]{36}\b/],
  ["Slack or Discord webhook", /hooks\.slack\.com\/services\/T\w+|discord(?:app)?\.com\/api\/webhooks\/\d+/],
  ["password in a URL", /\b[a-z][a-z0-9+.-]*:\/\/[^\s\/:@"'`$<{]+:[^\s\/@"'`$<{]{6,}@[\w-]+\./i],
  ["assigned secret", /(?:SECRET|TOKEN|PASSWORD|API_KEY)\s*[=:]\s*["']?(?!test-|dev-|your-|replace-with-|<|\$|\{|process|env|c\.|E\.)[A-Za-z0-9+/_-]{24,}["']?/],
  ["Cloudflare database id", /"database_id":\s*"(?!00000000-)[0-9a-f-]{36}"/],
  ["personal email", /[\w.+-]+@(?:gmail|hotmail|outlook|yahoo|icloud)\.[a-z.]+|[\w.+-]+@[\w-]+\.ac\.ae/i],
];
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64e6 }).split("\0").filter(Boolean);
const files = [...new Set([...git("ls-files", "-z"), ...git("ls-files", "-z", "--others", "--exclude-standard")])];
let found = 0, scanned = 0;
for (const f of files) {
  if (/(^|\/)\.(dev\.vars|env)(\.|$)/.test(f) && !f.endsWith(".example")) { console.error(`${f}: environment file must not be committed`); found++; continue; }
  if (/\.(png|jpe?g|webp|woff2|ttf|bin|ico|pdf)$/.test(f) || f === "package-lock.json") continue;
  let text; try { if (statSync(f).size > 5e6) continue; text = readFileSync(f, "utf8"); } catch { continue; }
  scanned++;
  text.split("\n").forEach((line, i) => { for (const [name, re] of RULES) if (re.test(line)) { console.error(`${f}:${i + 1}: possible ${name}`); found++; } });
}
if (process.argv.includes("--history")) {
  if (execFileSync("git", ["rev-parse", "--is-shallow-repository"], { encoding: "utf8" }).trim() === "true") { console.error("the history is not complete: fetch it first (git fetch --unshallow)"); process.exit(1); }
  const log = execFileSync("git", ["log", "--branches", "--tags", "--remotes", "-p", "-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--format=%x00%H"], { encoding: "utf8", maxBuffer: 1e9 });
  let commit = "", file = "", commits = 0, lines = 0; const seen = new Set();
  for (const line of log.split("\n")) {
    if (line[0] === "\0") { commit = line.slice(1, 9); commits++; continue; }
    if (line.startsWith("+++ ")) { file = line.slice(6); if (/(^|\/)\.(dev\.vars|env)(\.|$)/.test(file) && !file.endsWith(".example")) { console.error(`${commit} ${file}: environment file in the history`); found++; } continue; }
    if (line[0] !== "+" || file === "package-lock.json") continue;
    lines++; for (const [name, re] of RULES) if (re.test(line)) { const k = `${file} ${name}`; if (!seen.has(k)) { seen.add(k); console.error(`${commit} ${file}: possible ${name}`); found++; } }
  }
  console.log(`history: ${commits} commits, ${lines} added lines`);
}
console.log(`secret scan: ${scanned} text files, ${found} finding(s)`);
process.exit(found ? 1 : 0);
