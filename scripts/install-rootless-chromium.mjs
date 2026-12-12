import { execFileSync } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress } from "node:zlib";

const chromiumPackage = "@sparticuz/chromium@158.0.1";

function decompress(source, destination) {
  return pipeline(createReadStream(source), createBrotliDecompress(), createWriteStream(destination));
}

export async function installRootlessChromium(cacheDir) {
  const temporaryDir = await mkdtemp(path.join(os.tmpdir(), "render-chromium-"));
  const browserDir = path.join(cacheDir, "serverless-chromium");
  try {
    console.log(`Installing ${chromiumPackage} into ${browserDir} …`);
    const [archive] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", chromiumPackage], {
      cwd: temporaryDir,
      encoding: "utf8",
    }));
    execFileSync("tar", ["-xf", archive.filename], { cwd: temporaryDir });

    await mkdir(browserDir, { recursive: true });
    const packageBin = path.join(temporaryDir, "package", "bin");
    const binary = path.join(browserDir, "chromium-bin");
    await decompress(path.join(packageBin, "chromium.br"), binary);
    await chmod(binary, 0o755);

    // The NSS libraries, fonts and graphics files travel with the executable.
    for (const name of ["al2023", "fonts", "swiftshader"]) {
      const archivePath = path.join(temporaryDir, `${name}.tar`);
      await decompress(path.join(packageBin, `${name}.tar.br`), archivePath);
      execFileSync("tar", ["-xf", archivePath, "-C", browserDir]);
    }

    await writeFile(path.join(browserDir, "render-fonts.conf"), `<?xml version="1.0"?>
<fontconfig>
  <dir prefix="relative">fonts</dir>
  <dir>/usr/share/fonts</dir>
  <cachedir prefix="xdg">fontconfig</cachedir>
</fontconfig>
`);
    const launcher = path.join(browserDir, "chrome-headless-shell");
    await writeFile(launcher, [
      "#!/bin/sh",
      'dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 1',
      'export LD_LIBRARY_PATH="$dir/lib:$dir${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"',
      'export FONTCONFIG_FILE="$dir/render-fonts.conf"',
      'exec "$dir/chromium-bin" "$@"',
      "",
    ].join("\n"));
    await chmod(launcher, 0o755);
    return launcher;
  } finally {
    await rm(temporaryDir, { recursive: true, force: true });
  }
}
