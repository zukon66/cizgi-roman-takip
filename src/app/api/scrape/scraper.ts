import puppeteer from "puppeteer";
import { Browser } from "puppeteer";

export type ScrapedProduct = {
  price: number;
  currency: string;
  in_stock: boolean;
  name: string;
  image_url: string;
  source: string;
};

const SITE_CONFIGS: Record<string, any> = {
  "trendyol.com": {
    block_images: false,
    fallback_price: [".prc-dsc", ".product-price-container", ".pr-bx-w", ".price-promotion"],
  },
  "arkabahce.com.tr": {
    fallback_price: [
      "span.fs-35.fw-b.txt-error",
      "p.ww.h40.fl.ta-ol span",
      "#price-special",
      ".price-new",
      ".price",
      ".current-price",
      ".product-price",
    ],
  },
  "gerekliseyler.com.tr": {
    fallback_price: [
      ".product-price-new",
      ".current-price",
      ".special-price",
      ".discount-price",
      ".product-price",
      ".urundetay-fiyat",
      ".price",
      ".product-price-old",
      ".old-price",
      ".regular-price",
      ".list-price",
    ],
    choose_min_price: true,
  },
  "marmaracizgi.com.tr": {
    fallback_price: [".product-price", ".fiyat", "#fiyat", ".current-price", ".price", ".product-detail-price"],
  },
};

function parsePriceText(text: string | null): number {
  if (!text) return 0;
  const cleaned = text.replace(/[^0-9,\.]/g, "").trim();
  if (!cleaned) return 0;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized = cleaned;

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Comma is decimal separator
      normalized = cleaned.replace(/\./g, "").replace(/,/g, ".");
    } else {
      // Dot is decimal separator
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    const decimals = cleaned.length - lastComma - 1;
    if (decimals === 2) {
      normalized = cleaned.replace(/,/g, ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastDot !== -1) {
    const decimals = cleaned.length - lastDot - 1;
    if (decimals !== 2) {
      normalized = cleaned.replace(/\./g, "");
    }
  }

  const value = parseFloat(normalized);
  return Number.isFinite(value) ? value : 0;
}

function isLikelyBanner(url: string): boolean {
  const u = url.toLowerCase();
  return u.includes("banner") || u.includes("slider") || u.includes("tumune") || u.includes("goz-at");
}

export async function scrapeProduct(url: string): Promise<ScrapedProduct | null> {
  let browser: Browser | null = null;

  try {
    console.log(`Browser start: ${url}`);

    browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-blink-features=AutomationControlled"],
    });

    const page = await browser.newPage();
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    );

    const domain = new URL(url).hostname;

    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (!domain.includes("trendyol") && ["font", "stylesheet"].includes(req.resourceType())) {
        req.abort();
      } else {
        req.continue();
      }
    });

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await new Promise((r) => setTimeout(r, 2500));

    const data = (await page.evaluate(`(() => {
      const TRY = String.fromCharCode(0x20ba);

      function extractPrice(text) {
        if (!text) return 0;
        var cleaned = text.replace(/[^0-9,\.]/g, '').trim();
        if (!cleaned) return 0;
        var lastComma = cleaned.lastIndexOf(',');
        var lastDot = cleaned.lastIndexOf('.');
        var normalized = cleaned;
        if (lastComma !== -1 && lastDot !== -1) {
          if (lastComma > lastDot) {
            normalized = cleaned.replace(/\./g, '').replace(/,/g, '.');
          } else {
            normalized = cleaned.replace(/,/g, '');
          }
        } else if (lastComma !== -1) {
          var decimals = cleaned.length - lastComma - 1;
          if (decimals === 2) {
            normalized = cleaned.replace(/,/g, '.');
          } else {
            normalized = cleaned.replace(/,/g, '');
          }
        } else if (lastDot !== -1) {
          var decimalsDot = cleaned.length - lastDot - 1;
          if (decimalsDot !== 2) {
            normalized = cleaned.replace(/\./g, '');
          }
        }
        var value = parseFloat(normalized);
        return isFinite(value) ? value : 0;
      }

      function getMeta(props) {
        for (var i = 0; i < props.length; i++) {
          var prop = props[i];
          var el = document.querySelector("meta[property='" + prop + "'], meta[name='" + prop + "']");
          if (el) return el.getAttribute('content');
        }
        return null;
      }

      function findJsonLdProduct() {
        var scripts = document.querySelectorAll('script[type="application/ld+json"]');
        for (var i = 0; i < scripts.length; i++) {
          try {
            var json = JSON.parse(scripts[i].textContent || '{}');
            var items = Array.isArray(json) ? json : [json];
            for (var j = 0; j < items.length; j++) {
              var item = items[j];
              if (item && item['@type'] === 'Product') {
                var offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
                var image = item.image;
                if (Array.isArray(image)) image = image[0];
                if (image && typeof image === 'object' && image.url) image = image.url;
                return {
                  name: item.name || null,
                  image_url: image || null,
                  price: offer && offer.price ? parseFloat(offer.price) : 0,
                  in_stock: offer && offer.availability ? String(offer.availability).indexOf('InStock') !== -1 : true,
                  source: 'JSON-LD',
                };
              }
            }
          } catch (e) {}
        }
        return null;
      }

      function findMeta() {
        var price = getMeta(['product:price:amount', 'og:price:amount']);
        var image = getMeta(['og:image', 'twitter:image']);
        var name = getMeta(['og:title', 'twitter:title']) || document.title;
        var availability = getMeta(['product:availability', 'og:availability']);
        if (price) {
          return {
            name: name,
            image_url: image,
            price: parseFloat(price),
            in_stock: availability ? availability.toLowerCase().indexOf('instock') !== -1 : true,
            source: 'META',
          };
        }
        return null;
      }

      function findBestImage() {
        var candidates = [];
        var containers = [
          '.product-detail', '#product-details', '.product-container', 'main', 'article'
        ];
        var root = null;
        for (var i = 0; i < containers.length; i++) {
          var el = document.querySelector(containers[i]);
          if (el) { root = el; break; }
        }
        var scope = root || document.body;
        var imgs = scope.querySelectorAll('img');
        for (var k = 0; k < imgs.length; k++) {
          var img = imgs[k];
          var r = img.getBoundingClientRect();
          var area = r.width * r.height;
          if (area < 6000) continue;
          if (r.width < 80 || r.height < 120) continue;
          var ratio = r.width / r.height;
          // Prefer portrait-ish images
          var score = area * (ratio < 1 ? 1.5 : 0.7);
          var src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
          if (!src) continue;
          // Avoid known banners/carousels
          var lower = src.toLowerCase();
          if (lower.indexOf('banner') !== -1 || lower.indexOf('slider') !== -1) continue;
          candidates.push({ src: src, score: score });
        }
        if (candidates.length === 0) return '';
        candidates.sort(function(a, b) { return b.score - a.score; });
        return candidates[0].src;
      }

      function findPriceByText() {
        var nodes = document.querySelectorAll('div, span, p, b, strong');
        var prices = [];
        for (var i = 0; i < nodes.length; i++) {
          var el = nodes[i];
          if (el.children.length > 0) continue;
          var txt = (el.textContent || '').trim();
          if (!txt) continue;
          if ((txt.indexOf(TRY) !== -1 || txt.toLowerCase().indexOf('tl') !== -1) && /\d/.test(txt)) {
            var p = extractPrice(txt);
            if (p > 0 && p < 100000) prices.push(p);
          }
        }
        if (!prices.length) return 0;
        prices.sort(function(a, b) { return a - b; });
        return prices[0];
      }

      function checkStock() {
        var buttons = document.querySelectorAll('button, a, input[type="submit"], input[type="button"]');
        for (var i = 0; i < buttons.length; i++) {
          var b = buttons[i];
          var t = (b.textContent || b.value || '').toLowerCase();
          var isDisabled = b.hasAttribute('disabled') || (b.classList && b.classList.contains('disabled'));
          if (!isDisabled && (t.indexOf('sepete') !== -1 || t.indexOf('ekle') !== -1 || t.indexOf('cart') !== -1 || t.indexOf('buy') !== -1)) {
            if (t.indexOf('haber') === -1 && t.indexOf('tukendi') === -1) return true;
          }
        }
        var body = (document.body && document.body.innerText ? document.body.innerText : '').toLowerCase();
        var neg = ['tukendi', 'stokta yok', 'out of stock', 'temin edilemiyor'];
        for (var j = 0; j < neg.length; j++) {
          if (body.indexOf(neg[j]) !== -1) return false;
        }
        return true;
      }

      var json = findJsonLdProduct();
      if (json) return json;
      var meta = findMeta();
      if (meta) return meta;

      return {
        name: getMeta(['og:title', 'twitter:title']) || document.title,
        image_url: getMeta(['og:image', 'twitter:image']) || findBestImage(),
        price: findPriceByText(),
        in_stock: checkStock(),
        source: 'FALLBACK',
      };
    })()`)) as unknown as {
      name: string | null;
      image_url: string | null;
      price: number;
      in_stock: boolean;
      source: string;
    };

    let finalPrice = data.price || 0;
    let finalName = data.name || "";
    let finalImage = data.image_url || "";
    let finalStock = data.in_stock;

    const siteConfig = Object.entries(SITE_CONFIGS).find(([key]) => url.includes(key));
    const selectors = siteConfig ? siteConfig[1].fallback_price || [] : [];
    const candidates: number[] = [];

    if (finalPrice > 0) {
      candidates.push(finalPrice);
    }

    for (const sel of selectors) {
      try {
        const txt = await page.$eval(sel, (el: any) => (el.textContent || "").trim());
        const p = parsePriceText(txt);
        if (p > 0) {
          candidates.push(p);
        }
      } catch (e) {}
    }

    if (candidates.length > 0) {
      const unique = Array.from(new Set(candidates)).filter((p) => p >= 5);
      unique.sort((a, b) => a - b);
      if (unique.length === 1) {
        finalPrice = unique[0];
      } else {
        const max = Math.max(...unique);
        const threshold = max * 0.35;
        const filtered = unique.filter((p) => p >= threshold);
        finalPrice = (filtered.length ? filtered : unique)[0];
      }
    }

    if (finalPrice > 0) finalPrice = parseFloat(finalPrice.toFixed(2));

    if (url.includes("trendyol") && finalImage && finalImage.includes("/mnresize/")) {
      finalImage = finalImage.replace(/\/mnresize\/\d+\/\d+\//, "/");
    }

    if (finalImage && isLikelyBanner(finalImage)) {
      try {
        const bestImage = await page.evaluate(`(() => {
          var containers = ['.product-detail', '#product-details', '.product-container', 'main', 'article'];
          var root = null;
          for (var i = 0; i < containers.length; i++) {
            var el = document.querySelector(containers[i]);
            if (el) { root = el; break; }
          }
          var scope = root || document.body;
          var imgs = scope.querySelectorAll('img');
          var candidates = [];
          for (var k = 0; k < imgs.length; k++) {
            var img = imgs[k];
            var r = img.getBoundingClientRect();
            var area = r.width * r.height;
            if (area < 6000) continue;
            if (r.width < 80 || r.height < 120) continue;
            var ratio = r.width / r.height;
            var score = area * (ratio < 1 ? 1.5 : 0.7);
            var src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
            if (!src) continue;
            var lower = src.toLowerCase();
            if (lower.indexOf('banner') !== -1 || lower.indexOf('slider') !== -1) continue;
            candidates.push({ src: src, score: score });
          }
          if (candidates.length === 0) return '';
          candidates.sort(function(a, b) { return b.score - a.score; });
          return candidates[0].src;
        })()`);
        if (bestImage) finalImage = bestImage;
      } catch (e) {}
    }

    if (finalStock === undefined) {
      const bodyText = await page.evaluate(() => document.body.innerText.toLowerCase());
      finalStock = !["tukendi", "stokta yok", "out of stock"].some((k) => bodyText.includes(k));
    }

    const host = new URL(url).hostname.replace("www.", "");
    console.log(`Scrape: ${host} | Price: ${finalPrice} | Source: ${data.source}`);

    return {
      price: finalPrice || 0,
      currency: "TL",
      in_stock: finalStock,
      name: finalName.trim() || "",
      image_url: finalImage || "",
      source: host,
    };
  } catch (error) {
    console.error("Scrape error:", error);
    return null;
  } finally {
    if (browser) await browser.close();
  }
}
