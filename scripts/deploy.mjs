// Cloudflare'e yayınlar. İlk seferde yayın anahtarını üretip .prod.vars'a yazar.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
process.chdir(new URL("..", import.meta.url).pathname);
if (!existsSync(".prod.vars")) writeFileSync(".prod.vars", `APP_KEY=${randomBytes(24).toString("hex")}\n`, { mode: 0o600 });
const key = readFileSync(".prod.vars", "utf8").match(/^APP_KEY=(\w+)$/m)[1];
const run = (args, options) => { const r = spawnSync("npx", ["wrangler", ...args], { stdio: "inherit", ...options }); if (r.status) process.exit(r.status ?? 1); };
run(["deploy"]);
run(["secret", "put", "APP_KEY"], { input: key, stdio: ["pipe", "inherit", "inherit"] });
console.log("Yayında. Giriş anahtarın .prod.vars dosyasında.");
