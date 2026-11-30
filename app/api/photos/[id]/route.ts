import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getPhoto, getPhotos, getItem } from "@/lib/items";
import { photoPath, originalPath, applyEdits, makeCover, deletePhotoFile, EditOps, CoverStyle } from "@/lib/photos";
import { getDb, logActivity } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const p = getPhoto(params.id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const edited = _req.nextUrl.searchParams.get("edited") === "1";
  let file = photoPath(p, edited);
  if (!fs.existsSync(file)) file = originalPath(p);
  if (!fs.existsSync(file)) return NextResponse.json({ error: "File missing" }, { status: 404 });
  const buf = fs.readFileSync(file);
  const isWebp = file.endsWith(".webp");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": isWebp ? "image/webp" : "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

// PATCH body: { ops?: EditOps, cover?: CoverStyle, reorder?: number[], setCover?: boolean, attachItem?: string|null }
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json();
    const p = getPhoto(params.id);
    if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
    let photo = p;
    if (body.ops) photo = await applyEdits(photo, body.ops as EditOps);
    if (body.cover) photo = await makeCover(photo, body.cover as CoverStyle);
    if (body.setCover) {
      const db = getDb();
      if (photo.item_id) db.prepare("UPDATE photos SET is_cover=0 WHERE item_id=?").run(photo.item_id);
      db.prepare("UPDATE photos SET is_cover=1 WHERE id=?").run(photo.id);
      photo = getPhoto(photo.id)!;
    }
    if (body.attachItem !== undefined) {
      getDb().prepare("UPDATE photos SET item_id=? WHERE id=?").run(body.attachItem || null, photo.id);
      photo = getPhoto(photo.id)!;
    }
    if (Array.isArray(body.reorder) && photo.item_id) {
      const db = getDb();
      body.reorder.forEach((pid: string, i: number) => db.prepare("UPDATE photos SET position=? WHERE id=? AND item_id=?").run(i, pid, photo.item_id));
    }
    logActivity(photo.item_id, "photo_edit", { id: photo.id, ops: body.ops, cover: body.cover });
    return NextResponse.json({ photo });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const p = getPhoto(params.id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  getDb().prepare("DELETE FROM photos WHERE id=?").run(p.id);
  deletePhotoFile(p);
  return NextResponse.json({ ok: true });
}
