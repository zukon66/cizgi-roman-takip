# Proje: Çizgi Roman Fiyat Takipçisi (Comic Book Tracker)

## 1. Proje Özeti
Bu proje, kullanýcýnýn farklý e-ticaret sitelerindeki (BKM Kitap, Amazon, D&R, vb.) çizgi romanlarýn linklerini ekleyebileceði ve bu ürünlerin güncel fiyatlarýný/stok durumlarýný tek bir panelden takip edebileceði kiþisel bir web uygulamasýdýr. Amaç, daðýnýk sepetler yerine "en ucuz" ve "stokta olan" ürünleri tek merkezde görmektir.

## 2. Teknoloji Yýðýný (Tech Stack)
* **Frontend:** Next.js 14+ (App Router), Tailwind CSS, Shadcn UI (veya basit CSS), Lucide Icons.
* **Backend/Veritabaný:** Supabase (PostgreSQL).
* **Scraping (Veri Çekme):** Puppeteer (Server-side çalýþacak) veya Cheerio (HTML parse için).
* **Dil:** TypeScript.

## 3. Veritabaný Þemasý (Supabase)
Proje þu iki ana tablo üzerine kurulacaktýr:

### Tablo 1: `products`
Takip edilen çizgi romanlarýn ana kaydý.
* `id` (uuid, primary key)
* `created_at` (timestamp)
* `url` (text, unique - ürün linki)
* `name` (text - ürün adý)
* `image_url` (text - kapak resmi)
* `site_source` (text - örn: "amazon", "bkmkitap" - domainden otomatik çekilecek)

### Tablo 2: `prices`
Fiyat deðiþimlerini görmek için her taramada buraya yeni satýr eklenir.
* `id` (uuid, primary key)
* `product_id` (uuid, foreign key -> products.id)
* `price` (numeric/float - çekilen fiyat)
* `currency` (text - default: 'TRY')
* `in_stock` (boolean - stok durumu)
* `checked_at` (timestamp - verinin çekildiði an)

## 4. Temel Özellikler (MVP)
1.  **Ürün Ekleme:** Kullanýcý bir input alanýna URL yapýþtýrýr ve "Ekle" der.
2.  **Otomatik Scraping:** Sistem URL'e gider, baþlangýç verilerini (Ad, Fiyat, Resim) çeker ve DB'ye kaydeder.
3.  **Dashboard:** Eklenen tüm kitaplar bir liste/kart görünümünde listelenir.
    * En son fiyat.
    * Stok durumu (Stokta yoksa kýrmýzý uyarý).
    * Ürün resmi.
4.  **Güncelleme Butonu:** "Fiyatlarý Güncelle" butonuna basýnca bot tekrar siteleri gezer ve yeni fiyatlarý çeker.

## 5. Tasarým Kurallarý
* Basit, modern ve karanlýk mod (dark mode) uyumlu arayüz.
* Mobil uyumlu (Responsive).
* Hata yönetimi: Eðer bir linkten veri çekilemezse kullanýcýya hata mesajý gösterilmeli, uygulama çökmemeli.
