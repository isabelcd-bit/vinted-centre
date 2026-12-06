import sharp from "sharp";
import fs from "fs";
fs.mkdirSync("public/icons", { recursive: true });

const sizes = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["icon-180.png", 180, false],
];

// Vinted-teal app icon: rounded teal square with a bold white "V" (drawn as a
// path so it renders identically everywhere, no font dependency)
for (const [name, size, maskable] of sizes) {
  const svg = `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect width="100" height="100" rx="${maskable ? 0 : 22}" fill="#007782"/>
    <polyline points="24,26 50,76 76,26" fill="none" stroke="#ffffff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(`public/icons/${name}`);
  console.log("wrote", name);
}
