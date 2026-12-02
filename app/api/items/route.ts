import { NextRequest, NextResponse } from "next/server";
import { listItems, createItem, itemToPlain } from "@/lib/items";
import { ItemInput } from "@/lib/items";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const items = listItems({
    q: sp.get("q") || undefined,
    status: sp.get("status") || undefined,
    category: sp.get("category") || undefined,
    brand: sp.get("brand") || undefined,
    platform: sp.get("platform") || undefined,
    minPrice: sp.get("minPrice") ? Number(sp.get("minPrice")) : undefined,
    maxPrice: sp.get("maxPrice") ? Number(sp.get("maxPrice")) : undefined,
    listedBefore: sp.get("listedBefore") || undefined,
    sort: sp.get("sort") || undefined,
    includeArchived: sp.get("includeArchived") === "1",
  });
  return NextResponse.json({ items: items.map(itemToPlain) });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const item = createItem(body as ItemInput);
    return NextResponse.json({ item: itemToPlain(item) }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
