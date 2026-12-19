import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

test.skipIf(process.platform === "win32")(
  "hu runs outside the checkout without a shell profile and protects existing launchers",
  () => {
    const home = mkdtempSync(join(tmpdir(), "hu user's home-"));
    try {
      const installer = join(home, "scripts/install-hu.mjs");
      const hu = join(home, ".local/bin/hu");
      const options = { cwd: home, env: { HOME: home, PATH: "" } };
      cpSync("scripts/install-hu.mjs", installer);
      mkdirSync(join(home, "src"));
      writeFileSync(
        join(home, "src/hu.ts"),
        "console.log(JSON.stringify(process.argv.slice(2)))",
      );
      const install = () =>
        execFileSync(process.execPath, [installer], { ...options, stdio: "pipe" });
      install();
      install();
      const args = ["mcp", "serve", "two words", "$HOME", ""];
      expect(JSON.parse(execFileSync(hu, args, options).toString())).toEqual(args);
      writeFileSync(hu, "existing");
      expect(install).toThrow(/left unchanged/);
      expect(readFileSync(hu, "utf8")).toBe("existing");
      rmSync(hu);
      symlinkSync(installer, hu);
      expect(install).toThrow(/left unchanged/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);
