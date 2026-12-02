import sharp from "sharp";
import fs from "fs";
fs.mkdirSync("public/icons", { recursive: true });

const sizes = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["icon-180.png", 180, false],
];

for (const [name, size, maskable] of sizes) {
  const pad = Math.round(maskable ? size * 0.22 : size * 0.06);
  const inner = size - pad * 2;
  const svg = `<svg width="${inner}" height="${inner}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="100" rx="24" fill="#26221C"/>
    <text x="50" y="70" font-family="Georgia, serif" font-size="58" fill="#FAF7F2" text-anchor="middle">V</text>
    <circle cx="76" cy="26" r="7" fill="#C9A227"/>
  </svg>`;
  const tile = await sharp(Buffer.from(svg)).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: { r: 250, g: 247, b: 242, alpha: maskable ? 1 : 0 } } })
    .composite([{ input: tile, left: pad, top: pad }])
    .png()
    .toFile(`public/icons/${name}`);
  console.log("wrote", name);
}
