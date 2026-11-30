import { NextRequest, NextResponse } from "next/server";
import { getItem, updateItem, deleteItem, itemToPlain, getPhotos, getPriceHistory } from "@/lib/items";
import { deletePhotoFile } from "@/lib/photos";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const item = getItem(params.id);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({
    item: itemToPlain(item),
    photos: getPhotos(item.id),
    priceHistory: getPriceHistory(item.id),
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json();
    const item = updateItem(params.id, body);
    if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ item: itemToPlain(item) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const item = getItem(params.id);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const photos = getPhotos(params.id);
  deleteItem(params.id);
  for (const p of photos) deletePhotoFile(p);
  try { getDb().prepare("DELETE FROM photos WHERE item_id=?").run(params.id); } catch { /* cascade already */ }
  return NextResponse.json({ ok: true });
}
