import { NextRequest, NextResponse } from "next/server";
import { storeUpload, ALLOWED_MIME } from "@/lib/photos";
import { getItem, getPhotos, attachPhotosToItem } from "@/lib/items";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const item = getItem(params.id);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const form = await req.formData();
    const files = form.getAll("files").concat(form.getAll("file")).filter((f) => f instanceof File) as File[];
    const stagingIds = (form.getAll("photoIds") as string[]).filter(Boolean);
    const out = [];
    for (const f of files) {
      if (!ALLOWED_MIME.has(f.type) && !/\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name)) {
        return NextResponse.json({ error: `Unsupported type: ${f.type || f.name}` }, { status: 400 });
      }
      const buf = Buffer.from(await f.arrayBuffer());
      const photo = await storeUpload(buf, f.name, params.id);
      out.push(photo);
    }
    let attached = out.map((p) => p.id).concat(stagingIds);
    if (attached.length) {
      const existing = getPhotos(params.id).length;
      const db = getDb();
      attached.forEach((pid, i) => db.prepare("UPDATE photos SET item_id=?, position=? WHERE id=?").run(params.id, existing + i, pid));
      db.prepare("UPDATE photos SET is_cover=1 WHERE id=(SELECT id FROM photos WHERE item_id=? ORDER BY position ASC LIMIT 1)").run(params.id);
    }
    return NextResponse.json({ photos: getPhotos(params.id) }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
