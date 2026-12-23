// Looks for credentials and personal data in every file git would commit. Exits 1 on any finding.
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
  ["assigned secret", /(?:SECRET|TOKEN|PASSWORD|API_KEY)\s*[=:]\s*["']?(?!test-|dev-|your-|<|\$|\{|process|env|c\.|E\.)[A-Za-z0-9+/_-]{24,}["']?/],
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
console.log(`secret scan: ${scanned} text files, ${found} finding(s)`);
process.exit(found ? 1 : 0);
