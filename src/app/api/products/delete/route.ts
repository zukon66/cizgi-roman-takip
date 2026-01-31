import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const id = body?.id?.toString().trim();

  if (!id) {
    return NextResponse.json(
      { error: "Gecerli bir id gonderin." },
      { status: 400 }
    );
  }

  const { error: priceError } = await supabaseServer
    .from("prices")
    .delete()
    .eq("product_id", id);

  if (priceError) {
    return NextResponse.json(
      { error: "Fiyat kayitlari silinemedi.", detail: priceError },
      { status: 500 }
    );
  }

  const { error: productError } = await supabaseServer
    .from("products")
    .delete()
    .eq("id", id);

  if (productError) {
    return NextResponse.json(
      { error: "Urun silinemedi.", detail: productError },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
