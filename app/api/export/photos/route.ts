import { NextResponse } from "next/server";
import AdmZip from "adm-zip";
import fs from "fs";
import path from "path";
import { uploadDir } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const zip = new AdmZip();
  if (fs.existsSync(uploadDir)) {
    for (const f of fs.readdirSync(uploadDir)) {
      zip.addLocalFile(path.join(uploadDir, f), "photos/" + f);
    }
  }
  const buf = zip.toBuffer();
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="vcc-photos-${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
}
