import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform === "win32") {
  throw new Error("The hu launcher requires a POSIX shell.");
}

const bin = join(homedir(), ".local", "bin");
const target = join(bin, "hu");
const entry = fileURLToPath(new URL("../src/hu.ts", import.meta.url));
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const launcher =
  "#!/bin/sh\nexec " + quote(process.execPath) + " " + quote(entry) + ' "$@"\n';

mkdirSync(bin, { recursive: true });
try {
  writeFileSync(target, launcher, { flag: "wx", mode: 0o755 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  const file = lstatSync(target);
  if (
    !file.isFile() ||
    !(file.mode & 0o100) ||
    readFileSync(target, "utf8") !== launcher
  ) {
    throw new Error(
      "Existing " + target + " left unchanged. Check its location and version before replacing it.",
    );
  }
}

console.log("Ready: " + target);
console.log('For this terminal, run: export PATH="$HOME/.local/bin:$PATH"');
