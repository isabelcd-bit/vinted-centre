import { Item } from "./types";

export type ItemInputLike = Partial<Omit<Item, "id" | "created_at" | "updated_at">> & { price_source?: string };
