import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { scrapeProduct } from "@/app/api/scrape/scraper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const url = body?.url?.toString().trim();

  if (!url || !url.startsWith("http")) {
    return NextResponse.json(
      { error: "Gecerli bir URL gonderin." },
      { status: 400 }
    );
  }

  try {
    const result = await scrapeProduct(url);

    if (!result) {
      return NextResponse.json(
        { error: "Fiyat bulunamadi." },
        { status: 422 }
      );
    }

    const { data: product, error: productError } = await supabaseServer
      .from("products")
      .upsert(
        {
          url,
          name: result.name,
          image_url: result.image_url,
          site_source: result.source,
        },
        { onConflict: "url" }
      )
      .select("id")
      .single();

    if (productError || !product) {
      return NextResponse.json(
        { error: "Product kaydi olusturulamadi.", detail: productError },
        { status: 500 }
      );
    }

    const { error: priceError } = await supabaseServer.from("prices").insert({
      product_id: product.id,
      price: result.price,
      currency: result.currency || "TRY",
      in_stock: result.in_stock,
      checked_at: new Date().toISOString(),
    });

    if (priceError) {
      return NextResponse.json(
        { error: "Price kaydi olusturulamadi.", detail: priceError },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      url,
      title: result.name,
      price: result.price,
      site_source: result.source,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Scraping sirasinda hata olustu.", detail: String(error) },
      { status: 500 }
    );
  }
}
