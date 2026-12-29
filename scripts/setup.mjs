// İlk çalıştırmada yerel gizli ayar dosyasını oluşturur; var olana dokunmaz.
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const file = new URL("../.dev.vars", import.meta.url);
if (!existsSync(file)) {
  writeFileSync(file, `APP_KEY=${randomBytes(16).toString("hex")}\n`, { mode: 0o600 });
  console.log(".dev.vars oluşturuldu: giriş anahtarın APP_KEY satırında.");
}
