import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import type { Browser, Page } from "puppeteer";

puppeteer.use(StealthPlugin());

const SELECTOR_MAP: Record<string, string[]> = {
  "gerekliseyler.com.tr": [
    ".price-box .special-price",
    ".price-box .regular-price",
  ],
  "dukkan.marmaracizgi.com.tr": [
    ".product-price",
    ".indirimli-fiyat",
    ".fiyat",
  ],
};

const DISCOUNT_SELECTORS = [
  ".special-price",
  ".current-price",
  ".discount-price",
  ".campaign-price",
];

const REGULAR_SELECTORS = [
  ".price",
  ".product-price",
  ".price-new",
  ".price__current",
];

const EXTRA_FALLBACK_PRICE_SELECTORS = [
  ".product-price",
  ".fiyat",
  ".urunDetayFiyat",
  "#fiyat",
];

const FALLBACK_NAME_SELECTORS = ["h1", ".product-name", ".productTitle", ".urunAdi"];

const META_PRICE_SELECTORS = [
  'meta[itemprop="price"]',
  'meta[property="product:price:amount"]',
  'meta[property="og:price:amount"]',
  'meta[name="twitter:data1"]',
];

const META_STOCK_SELECTORS = ['meta[property="og:availability"]'];

function parsePrice(priceStr: string): number {
  if (!priceStr) return 0;

  // 1. Once sayi, nokta ve virgul disindaki her seyi (TL, bosluk vb.) temizle
  let cleanStr = priceStr.replace(/[^0-9,.]/g, "");

  // 2. Eger string icinde hem nokta hem virgul varsa (orn: 1.250,50)
  // Noktalari (binlik ayraci) sil
  if (cleanStr.includes(".") && cleanStr.includes(",")) {
    cleanStr = cleanStr.replace(/\./g, "");
  }

  // 3. Virgulu (kurus ayraci) her zaman noktaya cevir (Global standart)
  cleanStr = cleanStr.replace(",", ".");

  // 4. Sayiya cevir
  return parseFloat(cleanStr);
}

const getMetaPriceText = async (page: Page): Promise<string | null> => {
  for (const selector of META_PRICE_SELECTORS) {
    const content = await page
      .$eval(selector, (element) => element.getAttribute("content"))
      .catch(() => null);
    if (content) return content;
  }

  return null;
};

const getMetaAvailability = async (page: Page): Promise<string | null> => {
  for (const selector of META_STOCK_SELECTORS) {
    const content = await page
      .$eval(selector, (element) => element.getAttribute("content"))
      .catch(() => null);
    if (content) return content;
  }
  return null;
};

const getMetaImage = async (page: Page): Promise<string | null> => {
  const selectors = [
    'meta[property="og:image"]',
    'meta[property="twitter:image"]',
  ];

  for (const selector of selectors) {
    const content = await page
      .$eval(selector, (element) => element.getAttribute("content"))
      .catch(() => null);
    if (content) return content;
  }

  return null;
};

const pickImageFromPage = async (page: Page): Promise<string | null> => {
  const images = await page.$$eval("img", (els) =>
    els
      .map((el) => {
        const src =
          el.getAttribute("src") ??
          el.getAttribute("data-src") ??
          el.getAttribute("data-original") ??
          "";
        const srcset = el.getAttribute("srcset") ?? "";
        const widthAttr = Number.parseInt(el.getAttribute("width") ?? "0", 10);
        const heightAttr = Number.parseInt(el.getAttribute("height") ?? "0", 10);
        const area = widthAttr * heightAttr;
        return { src, srcset, area };
      })
      .filter((img) => Boolean(img.src || img.srcset))
      .sort((a, b) => b.area - a.area)
  );

  if (images.length === 0) return null;

  const best = images[0];
  if (best.src) return best.src;
  if (best.srcset) {
    const first = best.srcset.split(",")[0]?.trim().split(" ")[0];
    return first || null;
  }

  return null;
};

const resolveUrl = (rawUrl: string | null, baseUrl: string): string | null => {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl, baseUrl).toString();
  } catch {
    return null;
  }
};

type JsonLdProduct = {
  name?: string;
  image?: string | string[];
  offers?:
    | {
        price?: string | number;
        availability?: string;
      }
    | Array<{
        price?: string | number;
        availability?: string;
      }>;
};

const extractJsonLdProduct = async (page: Page): Promise<JsonLdProduct | null> => {
  const scripts = await page.$$eval('script[type="application/ld+json"]', (els) =>
    els.map((el) => el.textContent ?? "")
  );

  for (const script of scripts) {
    const content = script.trim();
    if (!content) continue;
    try {
      const parsed = JSON.parse(content);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (node && typeof node === "object") {
          const record = node as Record<string, unknown>;
          if (record["@type"] === "Product") {
            return record as JsonLdProduct;
          }
        }
      }
    } catch {
      continue;
    }
  }

  return null;
};

const normalizeAvailability = (
  value: string | undefined | null
): boolean | null => {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized.includes("instock")) return true;
  if (normalized.includes("outofstock")) return false;
  return null;
};

const getLowestPriceFromSelectors = async (
  page: Page,
  selectors: string[]
): Promise<number | null> => {
  const results: number[] = [];

  for (const selector of selectors) {
    const texts = await page
      .$$eval(selector, (els) =>
        els.map((el) => el.textContent?.trim() ?? "").filter(Boolean)
      )
      .catch(() => []);
    for (const text of texts) {
      const parsed = parsePrice(text);
      if (Number.isFinite(parsed)) results.push(parsed);
    }
  }

  if (results.length === 0) return null;
  return Math.min(...results);
};

const deriveSiteSource = (hostname: string): string => {
  if (hostname.includes("marmaracizgi")) return "MARMARA CIZGI";

  const parts = hostname.split(".");
  const first = parts[0] ?? "unknown";
  const second = parts[1] ?? first;
  const genericPrefixes = new Set(["dukkan", "magaza"]);
  const raw = genericPrefixes.has(first) ? second : first;

  return raw.replace(/[-_]+/g, " ").toUpperCase();
};

const checkInStock = async (page: Page, hostname: string): Promise<boolean> => {
  return page.evaluate((host) => {
    if (host.includes("gerekliseyler.com.tr")) {
      const negativePhrases = [
        "GELINCE HABER VER",
        "TUKENDI",
        "TEMIN EDILEMIYOR",
      ];

      const isBlocked = (el: Element) => {
        const text = (el.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .toUpperCase();
        if (text && negativePhrases.some((phrase) => text.includes(phrase))) {
          return true;
        }
        if (
          el.classList.contains("disabled") ||
          el.classList.contains("out-of-stock")
        ) {
          return true;
        }
        return false;
      };

      const idMatch = document.querySelector("#addToCartBtn, #add-to-cart");
      if (idMatch && !isBlocked(idMatch)) return true;
      if (idMatch && isBlocked(idMatch)) return false;

      const classMatch = document.querySelector(
        ".add-to-cart-button, .btn-add-to-cart, .buy-button"
      );
      if (classMatch && !isBlocked(classMatch)) return true;
      if (classMatch && isBlocked(classMatch)) return false;

      const elements = Array.from(document.querySelectorAll("a, button, div"));
      const phrases = ["SEPETE EKLE", "HEMEN AL"];
      for (const el of elements) {
        const text = (el.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .toUpperCase();
        if (!text) continue;
        if (phrases.some((phrase) => text.includes(phrase))) {
          return !isBlocked(el);
        }
      }

      return false;
    }

    const allowedPhrases = ["sepete ekle", "sepet'e ekle", "hemen al"];
    const allowedKeywords = ["sepete", "sepet"];
    const blockedPhrases = ["gelince haber ver", "tukendi"];

    const containerSelectors = [
      ".product-detail",
      "#product-details",
      ".product-container",
      ".main-content",
      "article",
      "main",
    ];

    const noiseSelectors = [
      "header",
      "footer",
      "nav",
      ".sidebar",
      ".recommendations",
      ".slider",
      ".related-products",
    ];

    const marmaraSelectors = [
      "a#addToCartBtn",
      ".add-to-cart-button",
      ".product-add-cart a",
      "a.btn-add-to-cart",
      "div.buy-button a",
    ];

    const isNoise = (el: Element) =>
      noiseSelectors.some((selector) => el.closest(selector));

    const pickRoot = () => {
      for (const selector of containerSelectors) {
        const node = document.querySelector(selector);
        if (node) return node;
      }
      return document.body;
    };

    const pickMarmaraRoot = () => {
      const h1 = document.querySelector("h1");
      if (!h1) return pickRoot();
      let node: HTMLElement | null = h1.parentElement;
      while (node && node !== document.body) {
        const text = (node.textContent ?? "").toLowerCase();
        const hasPrice = /\d+([.,]\d{2})?\s*tl/.test(text);
        if (
          hasPrice &&
          (text.includes("sepete ekle") ||
            text.includes("gelince haber ver") ||
            text.includes("tukendi"))
        ) {
          return node;
        }
        node = node.parentElement;
      }
      return h1.closest("section, article, main, div") ?? pickRoot();
    };

    const root = host.includes("marmaracizgi") ? pickMarmaraRoot() : pickRoot();
    let elements = Array.from(
      root.querySelectorAll("button, a, input[type='submit']")
    );

    if (root === document.body) {
      elements = elements.filter((el) => !isNoise(el));
      elements = elements.filter(
        (el) =>
          !el.closest(
            ".similar-products, .recommendations, .related-products, .slider"
          )
      );
    }

    if (host.includes("marmaracizgi")) {
      const special = root.querySelectorAll(marmaraSelectors.join(","));
      if (special.length > 0) {
        elements = Array.from(special);
      }
    }

    for (const el of elements) {
      const text = (el.textContent ?? "").trim().toUpperCase();
      const value =
        el instanceof HTMLInputElement ? (el.value ?? "").trim().toUpperCase() : "";
      const content = `${text} ${value}`.trim();

      if (!content) continue;
      if (blockedPhrases.some((phrase) => content.toLowerCase().includes(phrase))) {
        continue;
      }

      const lowerContent = content.toLowerCase();
      if (
        allowedPhrases.some((phrase) => lowerContent.includes(phrase)) ||
        allowedKeywords.some((keyword) => lowerContent.includes(keyword))
      ) {
        return true;
      }
    }

    return false;
  }, hostname);
};

const getUniversalName = async (page: Page): Promise<string | null> => {
  for (const selector of FALLBACK_NAME_SELECTORS) {
    const text = await page
      .$eval(selector, (el) => el.textContent?.trim() ?? "")
      .catch(() => null);
    if (text) return text;
  }
  return null;
};

export type ScrapeResult = {
  ok: boolean;
  url: string;
  title: string;
  name: string;
  price: number;
  inStock: boolean;
  in_stock: boolean;
  imageUrl: string | null;
  siteSource: string;
  durationMs: number;
  statusCode?: number;
  reason?: string;
  debug?: unknown;
};

export const createBrowser = async (): Promise<Browser> => {
  return puppeteer.launch({
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
  });
};

export const scrapeProduct = async (
  url: string,
  options?: { browser?: Browser; debug?: boolean }
): Promise<ScrapeResult> => {
  const start = Date.now();
  const browser = options?.browser ?? (await createBrowser());
  const ownsBrowser = !options?.browser;
  let page: Page | null = null;

  try {
    page = await browser.newPage();
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const type = request.resourceType();
      if (
        type === "image" ||
        type === "stylesheet" ||
        type === "font" ||
        type === "media"
      ) {
        void request.abort();
      } else {
        void request.continue();
      }
    });

    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    const statusCode = response?.status();

    const title = (await page.title()).trim() || "Bilinmeyen Urun";
    const hostname = new URL(url).hostname.replace("www.", "");
    const siteSource = deriveSiteSource(hostname);

    const metaImage = await getMetaImage(page);
    const pageImage = metaImage ? null : await pickImageFromPage(page);
    let imageUrl = resolveUrl(metaImage ?? pageImage, url);

    const selectors = SELECTOR_MAP[hostname];
    let price: number | null = null;
    let name: string | null = null;
    let inStock: boolean | null = null;

    if (selectors) {
      const selectorPrice = await getLowestPriceFromSelectors(page, selectors);
      if (selectorPrice !== null) {
        price = selectorPrice;
      }
    }

    if (price === null) {
      const jsonLd = await extractJsonLdProduct(page);
      if (jsonLd) {
        name = jsonLd.name ?? null;
        const imageValue = Array.isArray(jsonLd.image)
          ? jsonLd.image[0]
          : jsonLd.image;
        const resolved = resolveUrl(imageValue ?? null, url);
        if (!imageUrl && resolved) {
          imageUrl = resolved;
        }
        const offers = Array.isArray(jsonLd.offers)
          ? jsonLd.offers[0]
          : jsonLd.offers;
        if (offers?.price !== undefined) {
          const parsed = parsePrice(String(offers.price));
          price = Number.isFinite(parsed) ? parsed : null;
        }
        inStock = normalizeAvailability(offers?.availability);
      }
    }

    if (price === null) {
      const metaPriceText = await getMetaPriceText(page);
      const metaParsed = metaPriceText ? parsePrice(metaPriceText) : null;
      if (metaParsed !== null && Number.isFinite(metaParsed)) {
        price = metaParsed;
      }
      const metaAvailability = await getMetaAvailability(page);
      const metaStock = normalizeAvailability(metaAvailability);
      if (metaStock !== null) {
        inStock = metaStock;
      }
    }

    if (price === null) {
      const selectorPrice = await getLowestPriceFromSelectors(page, [
        ...DISCOUNT_SELECTORS,
        ...REGULAR_SELECTORS,
        ...EXTRA_FALLBACK_PRICE_SELECTORS,
      ]);
      if (selectorPrice !== null) {
        price = selectorPrice;
      }
    }

    if (!name) {
      name = await getUniversalName(page);
    }

    if (price === null) {
      return {
        ok: false,
        url,
        title,
        name: name ?? title,
        price: 0,
        inStock: false,
        in_stock: false,
        imageUrl,
        siteSource,
        durationMs: Date.now() - start,
        statusCode,
        reason: `PRICE_NOT_FOUND${statusCode ? ` (HTTP ${statusCode})` : ""}`,
      };
    }

    const finalInStock =
      inStock !== null ? inStock : await checkInStock(page, hostname);

    let debug: unknown | undefined;
    if (options?.debug) {
      debug = await page.evaluate((host) => {
        const containerSelectors = [
          ".product-detail",
          "#product-details",
          ".product-container",
          ".main-content",
          "article",
          "main",
        ];
        const noiseSelectors = [
          "header",
          "footer",
          "nav",
          ".sidebar",
          ".recommendations",
          ".slider",
          ".related-products",
        ];
        const marmaraSelectors = [
          "a#addToCartBtn",
          ".add-to-cart-button",
          ".product-add-cart a",
          "a.btn-add-to-cart",
          "div.buy-button a",
        ];
        const pickRoot = () => {
          for (const selector of containerSelectors) {
            const node = document.querySelector(selector);
            if (node) return node;
          }
          return document.body;
        };
        const pickMarmaraRoot = () => {
          const h1 = document.querySelector("h1");
          if (!h1) return pickRoot();
          let node = h1.parentElement;
          while (node && node !== document.body) {
            const text = (node.textContent ?? "").toLowerCase();
            const hasPrice = /\d+([.,]\d{2})?\s*tl/.test(text);
            if (
              hasPrice &&
              (text.includes("sepete ekle") ||
                text.includes("gelince haber ver") ||
                text.includes("tukendi"))
            ) {
              return node;
            }
            node = node.parentElement;
          }
          return h1.closest("section, article, main, div") ?? pickRoot();
        };
        const root = host.includes("marmaracizgi") ? pickMarmaraRoot() : pickRoot();
        const rootSelector =
          root === document.body ? "body" : root.tagName.toLowerCase();
        const isNoise = (el: Element) =>
          noiseSelectors.some((selector) => el.closest(selector));
        let elements = Array.from(
          root.querySelectorAll("button, a, input[type='submit']")
        );
        if (root === document.body) {
          elements = elements.filter((el) => !isNoise(el));
          elements = elements.filter(
            (el) =>
              !el.closest(
                ".similar-products, .recommendations, .related-products, .slider"
              )
          );
        }
        const special =
          host.includes("marmaracizgi") &&
          root.querySelectorAll(marmaraSelectors.join(","));
        if (special && special.length > 0) {
          elements = Array.from(special);
        }
        const candidates = elements.map((el) => ({
          tag: el.tagName.toLowerCase(),
          id: (el as HTMLElement).id,
          class: (el as HTMLElement).className,
          text: (el.textContent ?? "").trim().slice(0, 120),
          value:
            el instanceof HTMLInputElement
              ? (el.value ?? "").trim().slice(0, 120)
              : "",
        }));
        return { rootSelector, candidateCount: candidates.length, candidates };
      }, hostname);
    }

    return {
      ok: true,
      url,
      title,
      name: name ?? title,
      price,
      inStock: finalInStock,
      in_stock: finalInStock,
      imageUrl,
      siteSource,
      durationMs: Date.now() - start,
      statusCode,
      debug,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      url,
      title: "Bilinmeyen Urun",
      name: "Bilinmeyen Urun",
      price: 0,
      inStock: false,
      in_stock: false,
      imageUrl: null,
      siteSource: "UNKNOWN",
      durationMs: Date.now() - start,
      reason: message.includes("timeout")
        ? "TIMEOUT"
        : message.includes("403")
          ? "HTTP_403"
          : message,
    };
  } finally {
    if (page) {
      await page.close().catch(() => undefined);
    }
    if (ownsBrowser) {
      await browser.close().catch(() => undefined);
    }
  }
};
