import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const [a, b] = process.versions.node.split(".").map(Number);
if (a < 22 || (a === 22 && b < 14))
  throw Error("Use Node 22.14+ or Node 24 LTS");
for (const cwd of ["backend", "frontend"]) {
  if (!fs.existsSync(cwd + "/.env"))
    fs.writeFileSync(
      cwd + "/.env",
      fs
        .readFileSync(cwd + "/.env.example", "utf8")
        .replace(
          /^JWT_(ACCESS|REFRESH)_SECRET=$/gm,
          (s) => s + randomBytes(48).toString("hex"),
        ),
      { mode: 0o600 },
    );
  if (
    !process.argv.includes("--env-only") &&
    spawnSync("npm", ["ci", "--include=optional", "--no-audit"], {
      cwd,
      stdio: "inherit",
      shell: process.platform === "win32",
    }).status !== 0
  )
    process.exit(1);
}
console.log(
  "Start MongoDB locally or configure MONGODB_URI in backend/.env. Optional AI needs server credentials and model IDs. In two terminals run\nnpm --prefix backend start\nnpm --prefix frontend run dev\nOpen http://localhost:5173",
);
