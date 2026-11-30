import { NextRequest, NextResponse } from "next/server";
import { getItem, updateItem } from "@/lib/items";
import { translateListing, saveListingBundle } from "@/lib/ai";
import { parseJson, ListingBundle, ListingContent } from "@/lib/types";

export const dynamic = "force-dynamic";

// body: { itemId?, content?, target: 'pt-PT'|'en' }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const target: string = body.target || "en";
    let content: ListingContent | undefined = body.content;
    let item = body.itemId ? getItem(body.itemId) : undefined;
    if (!content && item) {
      const bundle = parseJson<ListingBundle>(item.listing_json, {});
      const srcLang = target.startsWith("pt") ? "en" : "pt-PT";
      content = bundle[srcLang] || bundle[Object.keys(bundle)[0]];
    }
    if (!content) return NextResponse.json({ error: "Nothing to translate" }, { status: 400 });
    const translated = await translateListing(content, target);
    if (item) {
      saveListingBundle(item, { [target]: translated });
      item = getItem(item.id)!;
    }
    return NextResponse.json({ content: translated });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
