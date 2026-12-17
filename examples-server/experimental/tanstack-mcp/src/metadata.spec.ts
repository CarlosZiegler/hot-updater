import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const hasAsc =
  spawnSync("asc", ["version"], {
    stdio: "ignore",
    env: { PATH: process.env.PATH },
    timeout: 5000,
  }).status === 0;

it.runIf(hasAsc)(
  "validates synthetic listings offline with ASC and omits the private source",
  () => {
    const directory = mkdtempSync(join(tmpdir(), "snapshot metadata "));
    const validate = () =>
      spawnSync(
        process.execPath,
        ["src/cli.ts", "metadata-validate", directory],
        { encoding: "utf8" },
      );
    try {
      mkdirSync(join(directory, "app-info"));
      mkdirSync(join(directory, "version", "1.0.0"), { recursive: true });
      const info = join(directory, "app-info", "en-US.json");
      writeFileSync(info, JSON.stringify({ name: "Sample App" }));
      writeFileSync(
        join(directory, "version", "1.0.0", "en-US.json"),
        JSON.stringify({
          description:
            "Find nearby libraries and discover books to read with family or friends.",
        }),
      );
      const ok = validate();
      expect(ok.status).toBe(0);
      expect(JSON.parse(ok.stdout)).toEqual({
        filesScanned: 2,
        errorCount: 0,
        warningCount: 0,
        valid: true,
      });
      writeFileSync(info, JSON.stringify({ name: "" }));
      const invalid = validate();
      expect(invalid.status).toBe(1);
      expect(JSON.parse(invalid.stdout).valid).toBe(false);
      expect(invalid.stdout).not.toContain(directory);
      writeFileSync(info, JSON.stringify({ privateText: "should not appear" }));
      const error = validate();
      expect(error.status).toBe(1);
      expect(error.stdout).toBe("");
      expect(error.stdout + error.stderr).not.toContain(directory);
      expect(error.stdout + error.stderr).not.toContain("privateText");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
