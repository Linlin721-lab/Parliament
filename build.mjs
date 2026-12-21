import { build } from "esbuild";
import fs from "node:fs";
import { PNG } from "pngjs";
import ico from "png-to-ico";
const image = new PNG({ width: 256, height: 256 });
for (let y = 0; y < 256; y++)
  for (let x = 0; x < 256; x++) {
    const i = 4 * (256 * y + x);
    if (
      Math.hypot(
        Math.max(0, Math.abs(x - 128) - 70),
        Math.max(0, Math.abs(y - 128) - 70),
      ) > 57
    )
      continue;
    const mark =
      (x > 47 && x < 209 && y > 44 + Math.abs(x - 128) * 0.46 && y < 94) ||
      (x >= 59 && x <= 197 && y > 108 && y < 173 && (x - 59) % 55 < 28) ||
      (x > 46 && x < 210 && y >= 188 && y < 207);
    image.data.set(mark ? [255, 255, 255, 255] : [43, 99, 234, 255], i);
  }
fs.writeFileSync("icon.png", PNG.sync.write(image));
fs.writeFileSync("icon.ico", await ico("icon.png"));
await build({
  entryPoints: ["ui.jsx"],
  bundle: true,
  minify: true,
  outdir: "web",
  loader: { ".woff": "file", ".woff2": "file", ".ttf": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
});
fs.copyFileSync("index.html", "web/index.html");
fs.copyFileSync("setup.html", "web/setup.html");
fs.copyFileSync("setup.js", "web/setup.js");

for (let y = 0; y < 256; y++)
  for (let x = 0; x < 256; x++) {
    const i = (y * 256 + x) * 4;
    const d = Math.hypot(x - 192, y - 64);
    if (d < 63)
      image.data.set(d < 51 ? [255, 47, 52, 255] : [255, 255, 255, 255], i);
    else if (image.data[i] === 43) image.data.set([22, 49, 122, 255], i);
  }
fs.writeFileSync("web/unread.png", PNG.sync.write(image));

fs.cpSync("sounds", "web/sounds", { recursive: true });
