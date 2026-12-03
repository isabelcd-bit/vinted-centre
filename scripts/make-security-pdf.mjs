// Generates docs/SECURITY-REVIEW.pdf from docs/SECURITY-REVIEW.md (simple markdown subset).
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";

const root = path.join(process.cwd());
const md = fs.readFileSync(path.join(root, "docs/SECURITY-REVIEW.md"), "utf8");
fs.mkdirSync(path.join(root, "docs"), { recursive: true });
const doc = new PDFDocument({ size: "A4", margin: 56 });
const out = fs.createWriteStream(path.join(root, "docs/SECURITY-REVIEW.pdf"));
doc.pipe(out);

const W = doc.page.width - doc.page.margins.left - doc.page.margins.right;

function text(t, size, font, color, indent = 0) {
  doc.font(font).fontSize(size).fillColor(color).text(t, doc.page.margins.left + indent, doc.y, { width: W - indent });
}

for (const rawLine of md.split("\n")) {
  const line = rawLine.replace(/\r$/, "");
  if (line.startsWith("# ")) { doc.addPage(); text(line.slice(2), 20, "Helvetica-Bold", "#1a1a1a"); doc.moveDown(0.6); }
  else if (line.startsWith("## ")) { doc.moveDown(0.8); text(line.slice(3), 14, "Helvetica-Bold", "#333333"); doc.moveDown(0.3); }
  else if (line.startsWith("|")) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^[-: ]+$/.test(c))) continue;
    text(cells.join("  |  "), 8.5, "Courier", "#222222");
  }
  else if (line.startsWith("- ")) { text("•  " + line.slice(2), 10, "Helvetica", "#222222", 10); }
  else if (/^\d+\./.test(line)) { text(line, 10, "Helvetica", "#222222", 10); }
  else if (line.startsWith("```")) { /* skip fences */ }
  else if (line.trim() === "---") { doc.moveDown(0.5); doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).strokeColor("#cccccc").stroke(); doc.moveDown(0.5); }
  else if (line.trim()) { text(line.replace(/\*\*/g, ""), 10, "Helvetica", "#222222"); }
  else doc.moveDown(0.3);
}

doc.end();
out.on("finish", () => console.log("PDF written: docs/SECURITY-REVIEW.pdf"));
