// SideStore kaynağını (source.json) üretir: node scripts/source.mjs <ipa> <sürüm> <derleme no> <depo>
import { statSync, writeFileSync } from "node:fs";
const [ipa, version, buildVersion, repo] = process.argv.slice(2);
const files = `https://github.com/${repo}/releases/download/v${version}`, bundleIdentifier = "com.derskronometre.app";
writeFileSync("source.json", JSON.stringify({
  name: "Study Stopwatch", subtitle: "Synced study timer", iconURL: `${files}/icon.png`, website: `https://github.com/${repo}`, tintColor: "#FF6250",
  apps: [{
    name: "Stopwatch", bundleIdentifier, developerName: repo.split("/")[0], subtitle: "Synced study timer",
    localizedDescription: "A study stopwatch that stays in sync with the web, with tasks, stats and Home Screen widgets.",
    iconURL: `${files}/icon.png`, tintColor: "#FF6250", category: "utilities",
    versions: [{ version, buildVersion, date: new Date().toISOString().replace(/\.\d+Z$/, "Z"), downloadURL: `${files}/Kronometre.ipa`, size: statSync(ipa).size, minOSVersion: "17.0", localizedDescription: `Version ${version}` }],
    appPermissions: { entitlements: ["com.apple.security.application-groups"], privacy: {} },
  }], news: [],
}, null, 2));
