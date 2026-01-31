import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { scrapeProduct } from "@/app/api/scrape/scraper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const { data: products, error: fetchError } = await supabaseServer
    .from("products")
    .select("id,url");

  if (fetchError || !products) {
    return NextResponse.json(
      { error: "Urunler cekilemedi.", detail: fetchError },
      { status: 500 }
    );
  }

  let updated = 0;
  const errors: Array<{ url: string; reason: string }> = [];

  for (const product of products) {
    const url = product.url;
    try {
      const result = await scrapeProduct(url);
      if (!result) {
        errors.push({ url, reason: "Scrape basarisiz." });
        continue;
      }

      const { error: updateError } = await supabaseServer
        .from("products")
        .update({
          name: result.name,
          image_url: result.image_url,
          site_source: result.source,
        })
        .eq("id", product.id);

      if (updateError) {
        errors.push({ url, reason: "Urun guncellenemedi." });
        continue;
      }

      const { error: priceError } = await supabaseServer.from("prices").insert({
        product_id: product.id,
        price: result.price,
        currency: result.currency || "TL",
        in_stock: result.in_stock,
        checked_at: new Date().toISOString(),
      });

      if (priceError) {
        errors.push({ url, reason: "Fiyat kaydi olusturulamadi." });
        continue;
      }

      updated += 1;
    } catch (error) {
      errors.push({ url, reason: String(error) });
    }
  }

  return NextResponse.json({
    ok: true,
    updated,
    failed: errors.length,
    errors,
  });
}
