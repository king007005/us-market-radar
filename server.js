import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "public");
const port = Number(process.env.PORT || 4287);

const watchlist = ["NVDA", "AMD", "TSLA", "AAPL", "CLSK", "GOOGL", "AMZN", "VOYG", "CECL", "BTC"];
const quoteSymbols = watchlist.map((symbol) => (symbol === "BTC" ? "BTC-USD" : symbol));
const stooqSymbols = watchlist.map((symbol) => (symbol === "BTC" ? "btcusd" : `${symbol.toLowerCase()}.us`));

const analysisSources = [
  { name: "Bloomberg Markets", type: "机构媒体", url: "https://feeds.bloomberg.com/markets/news.rss", accent: "宏观/市场" },
  { name: "Bloomberg Technology", type: "机构媒体", url: "https://feeds.bloomberg.com/technology/news.rss", accent: "科技/AI" },
  { name: "CNBC Markets", type: "机构媒体", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", accent: "美股盘中" },
  { name: "MarketWatch", type: "机构媒体", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories", accent: "市场新闻" },
  { name: "Benzinga", type: "交易资讯", url: "https://www.benzinga.com/feed", accent: "个股异动" },
  { name: "Seeking Alpha", type: "分析文章", url: "https://seekingalpha.com/market_currents.xml", accent: "观点/评级" }
];

const xAccounts = [
  { name: "Bloomberg Markets", handle: "@markets", url: "https://x.com/markets", focus: "全球市场、宏观和资产价格" },
  { name: "Bloomberg Technology", handle: "@technology", url: "https://x.com/technology", focus: "AI、芯片和大型科技公司" },
  { name: "CNBC Now", handle: "@CNBCnow", url: "https://x.com/CNBCnow", focus: "突发财经新闻" },
  { name: "Carl Quintanilla", handle: "@carlquintanilla", url: "https://x.com/carlquintanilla", focus: "美股盘中观察和新闻摘录" },
  { name: "Mohamed El-Erian", handle: "@elerianm", url: "https://x.com/elerianm", focus: "宏观、利率和政策分析" },
  { name: "Ed Yardeni", handle: "@yardeni", url: "https://x.com/yardeni", focus: "策略、估值和经济周期" },
  { name: "Dan Ives", handle: "@DivesTech", url: "https://x.com/DivesTech", focus: "科技股、AI 和大型成长股" },
  { name: "Gene Munster", handle: "@munster_gene", url: "https://x.com/munster_gene", focus: "科技、AI、苹果和特斯拉" }
];

const newsFeeds = [
  ...analysisSources,
  ...quoteSymbols.map((symbol) => ({
    name: `Yahoo ${symbol.replace("-USD", "")}`,
    type: "自选股新闻",
    url: `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`,
    accent: symbol.replace("-USD", "")
  }))
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

const cache = new Map();

function sendJson(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function decodeXml(value = "") {
  return value
    .replaceAll("<![CDATA[", "")
    .replaceAll("]]>", "")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pickTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return decodeXml(match?.[1] || "");
}

function parseFeed(xml, source) {
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].slice(0, 22);
  return items.map((match) => ({
    source: source.name,
    sourceType: source.type,
    sourceAccent: source.accent,
    title: pickTag(match[0], "title"),
    link: pickTag(match[0], "link"),
    summary: pickTag(match[0], "description"),
    publishedAt: pickTag(match[0], "pubDate") || pickTag(match[0], "updated")
  })).filter((item) => item.title && item.link);
}

function classifyNews(item) {
  const text = `${item.title} ${item.summary}`.toUpperCase();
  const matchedSymbols = watchlist.filter((symbol) => text.includes(symbol));
  const tags = [];

  if (/(FED|FOMC|POWELL|INFLATION|CPI|PPI|JOBS|PAYROLL|TREASURY|YIELD|RATE|BOND|DOLLAR)/.test(text)) tags.push("宏观");
  if (/(EARNINGS|REVENUE|GUIDANCE|PROFIT|LOSS|EPS|MARGIN|BACKLOG)/.test(text)) tags.push("财报");
  if (/(AI|CHIP|SEMICONDUCTOR|GPU|DATA CENTER|CLOUD|NVIDIA|AMD)/.test(text)) tags.push("AI/半导体");
  if (/(BITCOIN|CRYPTO|BTC|MINER|MINING|ETF)/.test(text)) tags.push("加密");
  if (/(UPGRADE|DOWNGRADE|PRICE TARGET|ANALYST|RATING|FORECAST|OUTLOOK)/.test(text)) tags.push("评级/观点");
  if (/(SEC|LAWSUIT|REGULATOR|ANTITRUST|PROBE|FDA|DOJ|FTC)/.test(text)) tags.push("监管");
  if (/(BLOOMBERG|STRATEGIST|ANALYST|OPINION|SAYS|PREDICTION|WHY|HOW|FORECAST)/.test(text)) tags.push("机构分析");

  return {
    ...item,
    symbols: matchedSymbols,
    tags: tags.length ? tags : ["市场"],
    score:
      matchedSymbols.length * 5 +
      tags.length * 2 +
      (item.sourceType === "分析文章" ? 3 : 0) +
      (item.source.includes("Bloomberg") ? 3 : 0) +
      (/(BREAKING|SURGE|PLUNGE|JUMP|SLUMP|SOAR|TUMBLE|RECORD|MISS|BEAT)/.test(text) ? 4 : 0)
  };
}

async function cached(key, ttlMs, getter) {
  const cachedValue = cache.get(key);
  if (cachedValue && Date.now() - cachedValue.time < ttlMs) return cachedValue.data;
  const data = await getter();
  cache.set(key, { time: Date.now(), data });
  return data;
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 us-market-news-dashboard",
      accept: "application/rss+xml, application/xml, text/xml, text/csv, */*"
    }
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.text();
}

function hasChinese(value = "") {
  return /[\u3400-\u9fff]/.test(value);
}

async function translateText(value) {
  const text = value?.trim();
  if (!text || hasChinese(text)) return text || "";

  const cacheKey = `translate:${text}`;
  const cachedValue = cache.get(cacheKey);
  if (cachedValue) return cachedValue.data;

  try {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", text);
    url.searchParams.set("langpair", "en|zh-CN");

    const response = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 us-market-news-dashboard" },
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);

    const data = await response.json();
    const translated = data?.responseData?.translatedText?.trim();
    if (translated && hasChinese(translated)) {
      cache.set(cacheKey, { time: Date.now(), data: translated });
      return translated;
    }
  } catch {
    // Try the secondary endpoint below.
  }

  try {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", "en");
    url.searchParams.set("tl", "zh-CN");
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", text);

    const response = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 us-market-news-dashboard" },
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);

    const data = await response.json();
    const translated = data?.[0]?.map((part) => part?.[0] || "").join("").trim();
    const result = translated || text;
    cache.set(cacheKey, { time: Date.now(), data: result });
    return result;
  } catch {
    const fallback = fallbackTranslateTitle(text);
    cache.set(cacheKey, { time: Date.now(), data: fallback });
    return fallback;
  }
}

function fallbackTranslateTitle(text) {
  const phraseMap = [
    ["Prediction:", "预测："],
    ["Stock Market Today", "今日股市"],
    ["stock gains", "股价上涨"],
    ["stock jumps", "股价跳涨"],
    ["stock surges", "股价大涨"],
    ["stock falls", "股价下跌"],
    ["shares rise", "股价上涨"],
    ["shares fall", "股价下跌"],
    ["price target", "目标价"],
    ["raises", "上调"],
    ["boosts", "上调"],
    ["cuts", "下调"],
    ["downgrades", "下调评级"],
    ["upgrades", "上调评级"],
    ["earnings", "财报"],
    ["revenue", "营收"],
    ["guidance", "业绩指引"],
    ["profit", "利润"],
    ["loss", "亏损"],
    ["AI Cloud", "AI 云"],
    ["data center", "数据中心"],
    ["Bitcoin", "比特币"],
    ["crypto", "加密货币"],
    ["ETF", "ETF"],
    ["NVIDIA", "英伟达"],
    ["Nvidia", "英伟达"],
    ["Alphabet", "谷歌母公司 Alphabet"],
    ["Google", "谷歌"],
    ["Amazon", "亚马逊"],
    ["Apple", "苹果"],
    ["Tesla", "特斯拉"],
    ["Advanced Micro Devices", "AMD"],
    ["CleanSpark", "CleanSpark"],
    ["Voyager Technologies", "Voyager Technologies"],
    ["as", "因"],
    ["after", "在之后"],
    ["amid", "在背景下"],
    ["despite", "尽管"],
    ["before", "在之前"],
    ["with", "随着"],
    ["to buy", "买入"],
    ["buy", "买入"],
    ["sell", "卖出"],
    ["market", "市场"],
    ["analyst", "分析师"],
    ["forecast", "预测"],
    ["outlook", "前景"],
    ["deal", "交易"],
    ["contract", "合同"],
    ["partnership", "合作"],
    ["reports", "公布"],
    ["misses", "不及预期"],
    ["beats", "超预期"],
    ["surges", "大涨"],
    ["jumps", "跳涨"],
    ["slips", "下滑"],
    ["falls", "下跌"],
    ["rally", "上涨行情"],
    ["record", "创纪录"]
  ];

  let translated = text;
  for (const [source, target] of phraseMap) {
    translated = translated.replace(new RegExp(source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), target);
  }

  return hasChinese(translated) ? translated : `市场消息：${text}`;
}

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function translateNewsItems(news) {
  return mapWithConcurrency(news, 8, async (item) => ({
    ...item,
    originalTitle: item.title,
    titleZh: await translateText(item.title)
  }));
}

async function getQuotes() {
  return cached("quotes", 45_000, async () => {
    const url = `https://stooq.com/q/l/?s=${stooqSymbols.join("+")}&f=sd2t2ohlcv&h&e=csv`;
    const csv = await fetchText(url);
    const rows = csv.trim().split(/\r?\n/).slice(1).map((row) => row.split(","));
    const bySymbol = new Map(rows.map((row) => [row[0]?.toUpperCase(), row]));

    return watchlist.map((displaySymbol, index) => {
      const querySymbol = stooqSymbols[index].toUpperCase();
      const row = bySymbol.get(querySymbol);
      const open = Number(row?.[3]);
      const high = Number(row?.[4]);
      const low = Number(row?.[5]);
      const close = Number(row?.[6]);

      if (!row || row.includes("N/D") || Number.isNaN(close)) {
        return { symbol: displaySymbol, querySymbol, available: false, source: "Stooq" };
      }

      const change = Number.isNaN(open) ? 0 : close - open;
      const changePercent = Number.isNaN(open) || open === 0 ? 0 : (change / open) * 100;

      return {
        symbol: displaySymbol,
        querySymbol,
        available: true,
        name: displaySymbol === "BTC" ? "Bitcoin / USD" : displaySymbol,
        price: close,
        open,
        high,
        low,
        change,
        changePercent,
        marketTime: `${row[1]} ${row[2]}`,
        exchange: displaySymbol === "BTC" ? "Crypto" : "US",
        currency: "USD",
        marketState: "延迟行情",
        source: "Stooq"
      };
    });
  });
}

async function getNews() {
  return cached("news", 120_000, async () => {
    const settled = await Promise.allSettled(newsFeeds.map(async (feed) => {
      const xml = await fetchText(feed.url);
      return parseFeed(xml, feed);
    }));

    const seen = new Set();
    const news = settled.flatMap((result) => result.status === "fulfilled" ? result.value : [])
      .map(classifyNews)
      .filter((item) => {
        const key = item.title.toLowerCase().replace(/\W+/g, " ").slice(0, 90);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => {
        const dateDiff = new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
        return b.score - a.score || dateDiff;
      })
      .slice(0, 48);

    const failedFeeds = settled
      .map((result, index) => result.status === "rejected" ? newsFeeds[index].name : null)
      .filter(Boolean);

    return { news: await translateNewsItems(news), failedFeeds };
  });
}

async function handleApi(req, res, path) {
  try {
    if (path === "/api/market") {
      const [quotes, newsData] = await Promise.all([getQuotes(), getNews()]);
      sendJson(res, 200, {
        updatedAt: new Date().toISOString(),
        watchlist,
        quotes,
        analysisSources: analysisSources.map(({ name, type, accent, url }) => ({ name, type, accent, url })),
        xAccounts,
        ...newsData
      });
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 502, {
      error: "Unable to fetch live market data",
      detail: error.message
    });
  }
}

async function handleStatic(req, res, path) {
  const requestedPath = path === "/" ? "/index.html" : path;
  const safePath = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, safePath);

  try {
    const contents = await readFile(filePath);
    res.writeHead(200, {
      "content-type": mimeTypes[extname(filePath)] || "application/octet-stream"
    });
    res.end(contents);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    await handleApi(req, res, url.pathname);
    return;
  }
  await handleStatic(req, res, url.pathname);
}).listen(port, () => {
  console.log(`US market dashboard running at http://localhost:${port}`);
});
