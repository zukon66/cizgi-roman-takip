"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase/client";
import { BookOpen, ExternalLink, Loader2, Plus, Trash2 } from "lucide-react";

type PriceRow = {
  price: number;
  in_stock: boolean;
  checked_at: string;
};

type ProductRow = {
  id: string;
  name: string;
  image_url: string | null;
  url: string;
  site_source: string | null;
  prices?: PriceRow[] | null;
};

const getLatestPrice = (prices?: PriceRow[] | null) => {
  if (!prices || prices.length === 0) return null;
  return [...prices].sort(
    (a, b) => new Date(b.checked_at).getTime() - new Date(a.checked_at).getTime()
  )[0];
};

export default function Home() {
  const [items, setItems] = useState<ProductRow[]>([]);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const router = useRouter();

  const loadProducts = useCallback(async () => {
    setError(null);
    setListLoading(true);
    const { data, error: fetchError } = await supabase
      .from("products")
      .select("id,name,image_url,url,site_source,prices(price,in_stock,checked_at)")
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError("Urunler cekilemedi.");
      setListLoading(false);
      return;
    }

    setItems(data ?? []);
    setListLoading(false);
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = url.trim();

    if (!trimmed) {
      setError("Lutfen bir URL girin.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Urun eklenemedi.");
        return;
      }

      setUrl("");
      await loadProducts();
    } catch (err) {
      setError("Urun eklenemedi.");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const shouldDelete = window.confirm("Emin misin?");
    if (!shouldDelete) return;

    setDeletingId(id);
    setError(null);

    try {
      const res = await fetch("/api/products/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Urun silinemedi.");
        return;
      }

      await loadProducts();
    } catch (err) {
      setError("Urun silinemedi.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape/update-all", { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Guncelleme basarisiz.");
        return;
      }
      setToast("Tum fiyatlar guncellendi!");
      router.refresh();
      await loadProducts();
    } catch (err) {
      setError("Guncelleme basarisiz.");
    } finally {
      setRefreshing(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const handleClearAll = async () => {
    const shouldClear = window.confirm(
      "Tum listeyi silmek istedigine emin misin?"
    );
    if (!shouldClear) return;

    setClearing(true);
    setError(null);

    try {
      const res = await fetch("/api/products/clear", { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Liste temizlenemedi.");
        return;
      }
      setToast("Liste temizlendi.");
      router.refresh();
      await loadProducts();
    } catch (err) {
      setError("Liste temizlenemedi.");
    } finally {
      setClearing(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const stats = useMemo(() => {
    const latest = items.map((item) => ({
      item,
      latest: getLatestPrice(item.prices),
    }));
    const totalValue = latest.reduce((sum, row) => {
      return sum + (row.latest?.price ?? 0);
    }, 0);
    const inStockCount = latest.filter((row) => row.latest?.in_stock).length;

    return {
      totalItems: items.length,
      totalValue,
      inStockCount,
    };
  }, [items]);

  return (
    <div className="min-h-screen bg-[#0b1220] text-zinc-100">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#4f46e5]/30 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-80 w-80 rounded-full bg-[#22d3ee]/20 blur-3xl" />
      </div>

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-12">
        <section className="rounded-3xl border border-white/10 bg-white/5 p-8 backdrop-blur-xl">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.4em] text-white/50">
                  Koleksiyoncu Dashboard
                </p>
                <h1 className="mt-2 text-3xl font-semibold text-white md:text-4xl">
                  Cizgi Roman Takip Merkezi
                </h1>
                <p className="mt-3 max-w-2xl text-sm text-white/60">
                  Linkleri ekle, fiyatlari izle ve koleksiyonunu tek ekranda
                  yonet.
                </p>
              </div>
              <div className="hidden items-center gap-2 md:flex">
                <Button
                  variant="ghost"
                  className="items-center gap-2 text-white/70 hover:bg-white/10 hover:text-white"
                  onClick={handleRefreshAll}
                  disabled={refreshing || clearing}
                >
                  {refreshing ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Guncelleniyor...
                    </>
                  ) : (
                    "Guncelle"
                  )}
                </Button>
                <Button
                  variant="ghost"
                  className="items-center gap-2 text-red-200 hover:bg-red-500/10 hover:text-red-100"
                  onClick={handleClearAll}
                  disabled={clearing || refreshing}
                  title="Listeyi Temizle"
                >
                  {clearing ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Temizleniyor...
                    </>
                  ) : (
                    <>
                      <Trash2 size={16} />
                      Listeyi Temizle
                    </>
                  )}
                </Button>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-4 md:flex-row md:items-center"
            >
              <div className="relative w-full">
                <Input
                  placeholder="Urun URL'sini yapistir..."
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  className="h-14 rounded-full border-white/10 bg-black/30 pl-12 text-base text-white placeholder:text-white/40 shadow-lg"
                />
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50">
                  <Plus size={18} />
                </div>
              </div>
              <Button
                className="h-14 rounded-full bg-gradient-to-r from-[#6366f1] via-[#7c3aed] to-[#22d3ee] px-8 text-white shadow-lg transition hover:scale-[1.02] hover:brightness-110"
                disabled={loading}
              >
                {loading ? "Ekleniyor..." : "Ekle"}
              </Button>
            </form>
            {error ? <p className="text-sm text-red-300">{error}</p> : null}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
            <p className="text-xs uppercase tracking-[0.3em] text-white/50">
              Takip Edilen Urunler
            </p>
            <p className="mt-3 text-2xl font-semibold text-white">
              {stats.totalItems}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
            <p className="text-xs uppercase tracking-[0.3em] text-white/50">
              Toplam Koleksiyon Degeri
            </p>
            <p className="mt-3 text-2xl font-semibold text-white">
              TL {stats.totalValue.toFixed(2)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl">
            <p className="text-xs uppercase tracking-[0.3em] text-white/50">
              Stokta Olanlar
            </p>
            <p className="mt-3 text-2xl font-semibold text-white">
              {stats.inStockCount}
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-white">Koleksiyon</h2>
              <p className="text-sm text-white/50">
                Kartlari goruntulemek icin kaydir.
              </p>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listLoading && items.length === 0
              ? Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={`skeleton-${index}`}
                    className="animate-pulse rounded-2xl border border-white/10 bg-white/5 p-4"
                  >
                    <div className="h-40 w-full rounded-xl bg-white/10" />
                    <div className="mt-4 h-4 w-3/4 rounded bg-white/10" />
                    <div className="mt-3 h-6 w-1/2 rounded bg-white/10" />
                  </div>
                ))
              : items.map((item) => {
                  const latest = getLatestPrice(item.prices);
                  return (
                    <div
                      key={item.id}
                      className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl transition hover:-translate-y-1 hover:bg-white/10"
                    >
                      <div className="relative">
                        <div className="flex w-full items-center justify-center overflow-hidden rounded-xl bg-black/40 shadow-md aspect-[2/3]">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-full w-full object-contain"
                              loading="lazy"
                              onError={(event) => {
                                event.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            <BookOpen className="text-white/40" size={28} />
                          )}
                        </div>
                        <div className="absolute right-3 top-3">
                          {latest ? (
                            latest.in_stock ? (
                              <Badge className="border-emerald-400/30 bg-emerald-500/20 text-emerald-200">
                                Stokta
                              </Badge>
                            ) : (
                              <Badge className="border-red-400/30 bg-red-500/20 text-red-200">
                                Tukendi
                              </Badge>
                            )
                          ) : (
                            <Badge variant="secondary">Bilinmiyor</Badge>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 space-y-2">
                        <p className="truncate text-sm text-white/50">
                          {item.site_source ?? "-"}
                        </p>
                        <h3 className="truncate text-base font-semibold text-white">
                          {item.name}
                        </h3>
                        <p className="text-2xl font-semibold text-white">
                          {latest?.price ? `TL ${latest.price}` : "-"}
                        </p>
                      </div>

                      <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100">
                        <Button
                          asChild
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 rounded-full border border-white/10 bg-white/10 text-white/80 hover:bg-white/20"
                        >
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Siteye Git"
                            aria-label="Siteye Git"
                          >
                            <ExternalLink size={18} />
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 rounded-full border border-red-400/40 bg-red-500/10 text-red-200 hover:bg-red-500/20"
                          onClick={() => handleDelete(item.id)}
                          disabled={deletingId === item.id}
                          aria-label="Urunu sil"
                        >
                          <Trash2 size={18} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
          </div>
        </section>
      </main>
      {toast ? (
        <div className="fixed bottom-6 right-6 rounded-full bg-white/10 px-4 py-2 text-sm text-white shadow-lg backdrop-blur">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
