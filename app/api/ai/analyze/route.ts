import { NextRequest, NextResponse } from "next/server";
import { getPhoto } from "@/lib/items";
import { photoPath, originalPath } from "@/lib/photos";
import { analyzePhotos } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const ids: string[] = Array.isArray(body.photoIds) ? body.photoIds : [];
    if (!ids.length) return NextResponse.json({ error: "photoIds required" }, { status: 400 });
    const paths = ids.map((id) => {
      const p = getPhoto(id);
      if (!p) throw new Error(`Photo not found: ${id}`);
      return { id, path: photoPath(p, p.is_edited === 1) };
    });
    const result = await analyzePhotos(paths, body.hint);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
