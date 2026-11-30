import { NextRequest, NextResponse } from "next/server";
import { storeUpload, ALLOWED_MIME } from "@/lib/photos";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// List staging (unattached) photos — used by the Create flow.
export async function GET() {
  const photos = getDb().prepare("SELECT * FROM photos WHERE item_id IS NULL ORDER BY position ASC, created_at ASC").all();
  return NextResponse.json({ photos });
}

// Staging upload (not attached to an item yet) — used by Create / batch flow.
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const files = form.getAll("files").concat(form.getAll("file")).filter((f) => f instanceof File) as File[];
    if (!files.length) return NextResponse.json({ error: "No files" }, { status: 400 });
    const out = [];
    for (const f of files) {
      if (!ALLOWED_MIME.has(f.type) && !/\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name)) {
        return NextResponse.json({ error: `Unsupported type: ${f.type || f.name}` }, { status: 400 });
      }
      if (f.size > 25 * 1024 * 1024) return NextResponse.json({ error: `File too large: ${f.name}` }, { status: 400 });
      const buf = Buffer.from(await f.arrayBuffer());
      const photo = await storeUpload(buf, f.name, null);
      out.push(photo);
    }
    const nextPos = (getDb().prepare("SELECT COALESCE(MAX(position),-1)+1 p FROM photos WHERE item_id IS NULL").get() as { p: number }).p;
    out.forEach((p, i) => getDb().prepare("UPDATE photos SET position=? WHERE id=?").run(nextPos + i, p.id));
    return NextResponse.json({ photos: out }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
