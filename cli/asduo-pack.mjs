#!/usr/bin/env node
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

const canonical = (value) => value === null || typeof value !== "object" ? JSON.stringify(value) : Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const dangerousKeys = new Set(["route", "routes", "dependencies", "scripts", "build_hook", "network", "reviewer", "approval", "approved", "xp", "mastery", "credential", "feature_flag", "release_state", "canonical_skill"]);
const executable = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|sh|bash|zsh|ps1|wasm|exe|dll|dylib|so|class|jar)$/i;
const activeOrPersonal = /(?:[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b(?:\+47|0047)[\s-]*(?:\d[\s-]*){8}\b|\b(?:personnummer|social security number|home address)\b|<script\b|<iframe\b|\bon\w+\s*=|(?:fetch|XMLHttpRequest|WebSocket)\s*\()/i;
const textMedia = /^(text\/|application\/(json|xml|yaml|ld\+json))/i;
const inspectKeys = (value, at = "root", issues = []) => { if (!value || typeof value !== "object") return issues; for (const [key, item] of Object.entries(value)) { if (dangerousKeys.has(key.toLowerCase())) issues.push(`authority:${at}.${key}`); inspectKeys(item, `${at}.${key}`, issues); } return issues; };
const safePath = (value) => typeof value === "string" && value.length > 0 && !value.includes("\\") && !value.includes("\0") && !path.isAbsolute(value) && path.posix.normalize(value) === value && !value.split("/").some((part) => !part || part === "." || part === ".." || part.startsWith(".")) && !/\.(zip|tar|tgz|gz|7z|rar)$/i.test(value);
const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const readPack = async (directory) => JSON.parse(await readFile(path.join(directory, "asduo-pack.json"), "utf8"));

async function validate(directory) {
  const root = await realpath(directory), pack = await readPack(root), issues = inspectKeys(pack);
  if (pack.format_version !== "asduo.community-pack.v1") issues.push("format_version");
  if (!/^[a-z][a-z0-9.-]+$/.test(pack.pack_id ?? "")) issues.push("pack_id");
  if (!/^\d+\.\d+\.\d+$/.test(pack.version ?? "")) issues.push("version");
  for (const key of ["title", "description", "contributor", "audience", "languages", "why_asduo", "attestations"]) if (!pack[key] || typeof pack[key] !== "object") issues.push(`required:${key}`);
  for (const key of ["outcomes", "sources", "files", "activities", "corrections"]) if (!Array.isArray(pack[key])) issues.push(`required:${key}`);
  if (!Array.isArray(pack.activities) || pack.activities.length < 1) issues.push("activities");
  if (pack.attestations?.ownership !== true || pack.attestations?.child_safety !== true || pack.attestations?.no_personal_data !== true || pack.attestations?.no_arbitrary_code_or_network !== true || pack.attestations?.license_accuracy !== true) issues.push("attestations");
  for (const file of pack.files ?? []) {
    if (!safePath(file.path)) { issues.push(`unsafe_path:${file.path}`); continue; }
    if (executable.test(file.path)) { issues.push(`executable:${file.path}`); continue; }
    try {
      const candidate = path.join(root, file.path), stat = await lstat(candidate), resolved = await realpath(candidate);
      if (!stat.isFile() || stat.isSymbolicLink() || !resolved.startsWith(`${root}${path.sep}`)) issues.push(`unsafe_file:${file.path}`);
      const bytes = await readFile(resolved);
      if (bytes.length !== file.size) issues.push(`size:${file.path}`);
      if (sha256(bytes) !== file.sha256) issues.push(`digest:${file.path}`);
      if (textMedia.test(file.media_type ?? "") && activeOrPersonal.test(bytes.toString("utf8"))) issues.push(`unsafe_content:${file.path}`);
    } catch { issues.push(`missing:${file.path}`); }
  }
  if (issues.length) throw new Error(issues.join("\n"));
  return { pack, digest: sha256(canonical(pack)) };
}

const [command, input] = process.argv.slice(2);
if (command === "scaffold") {
  if (!input || !/^[a-z][a-z0-9-]+$/.test(input)) throw new Error("Use: scaffold <lowercase-pack-id>");
  const target = path.resolve("packs", input); await mkdir(target, { recursive: false });
  await writeFile(path.join(target, "asduo-pack.json"), `${JSON.stringify({ format_version: "asduo.community-pack.v1", pack_id: input, version: "0.1.0", activities: [], files: [], attestations: { ownership: true, child_safety: true, no_personal_data: true, no_arbitrary_code_or_network: true, license_accuracy: true } }, null, 2)}\n`);
  console.log(target); process.exit(0);
}
if (command === "validate-all") {
  const root = path.resolve(input ?? "packs"), entries = await readdir(root, { withFileTypes: true });
  const results = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) results.push(await validate(path.join(root, entry.name)));
  if (!results.length) throw new Error("No pack directories found.");
  console.log(JSON.stringify({ ok: true, packs: results.map(({ pack, digest }) => ({ pack_id: pack.pack_id, version: pack.version, digest })) }, null, 2)); process.exit(0);
}
const directory = path.resolve(input ?? "."), result = await validate(directory);
if (command === "validate" || command === "digest") console.log(JSON.stringify({ ok: true, pack_id: result.pack.pack_id, version: result.pack.version, digest: result.digest }, null, 2));
else if (command === "preview") {
  const output = path.join(directory, "evidence", "author-preview.html"); await mkdir(path.dirname(output), { recursive: true });
  const activities = result.pack.activities.map((activity) => { const controls = activity.interaction?.kind === "choice" ? `<fieldset><legend>${escapeHtml(activity.prompt?.en)}</legend>${activity.interaction.options.map((item) => `<label><input type="checkbox" name="${escapeHtml(activity.id)}"> ${escapeHtml(item.label?.en)}</label>`).join("")}</fieldset>` : `<p>${escapeHtml(activity.prompt?.en)}</p><label>Your answer<textarea></textarea></label>`; return `<article><h2>${escapeHtml(activity.title?.en ?? activity.id)}</h2>${controls}<p role="note">${escapeHtml(activity.hints?.[0]?.en)}</p><p>${escapeHtml(activity.accessibility?.semantic_alternative?.en)}</p></article>`; }).join("");
  await writeFile(output, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{max-width:48rem;margin:auto;padding:1rem;font:1rem/1.5 system-ui}article{border:2px solid;border-radius:1rem;padding:1rem;margin:1rem 0}label{display:block;margin:.75rem 0}textarea{display:block;width:100%;min-height:8rem}:focus-visible{outline:4px solid #e78b00}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style><title>${escapeHtml(result.pack.title?.en ?? result.pack.pack_id)}</title><main><h1>${escapeHtml(result.pack.title?.en ?? result.pack.pack_id)}</h1>${activities}</main></html>`); console.log(output);
} else throw new Error("Use: scaffold <id> | validate|digest|preview <pack-directory>");
