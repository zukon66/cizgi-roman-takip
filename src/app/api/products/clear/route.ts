import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE() {
  const { error: priceError } = await supabaseServer
    .from("prices")
    .delete()
    .not("id", "is", null);

  if (priceError) {
    return NextResponse.json(
      { error: "Fiyat kayitlari silinemedi.", detail: priceError },
      { status: 500 }
    );
  }

  const { error: productError } = await supabaseServer
    .from("products")
    .delete()
    .not("id", "is", null);

  if (productError) {
    return NextResponse.json(
      { error: "Urunler silinemedi.", detail: productError },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
