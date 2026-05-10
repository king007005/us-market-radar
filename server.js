import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "public");
const port = Number(process.env.PORT || 4287);
const truthSocialHandle = process.env.TRUTH_SOCIAL_HANDLE || "realDonaldTrump";
const truthSocialRssUrl = process.env.TRUTH_SOCIAL_RSS_URL || "";
const trumpTruthArchiveFeed = process.env.TRUMP_TRUTH_FEED_URL || "https://www.trumpstruth.org/feed";

const watchlist = ["NVDA", "AMD", "TSLA", "AAPL", "CLSK", "GOOGL", "AMZN", "VOYG", "CRCL", "BTC"];
const quoteSymbols = watchlist.map((symbol) => (symbol === "BTC" ? "BTC-USD" : symbol));
const stooqSymbols = watchlist.map(stooqSymbolFor);

const analysisSources = [
  { name: "Bloomberg Markets", type: "机构媒体", url: "https://feeds.bloomberg.com/markets/news.rss", accent: "宏观/市场" },
  { name: "Bloomberg Technology", type: "机构媒体", url: "https://feeds.bloomberg.com/technology/news.rss", accent: "科技/AI" },
  { name: "CNBC Markets", type: "机构媒体", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", accent: "美股盘中" },
  { name: "MarketWatch", type: "机构媒体", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories", accent: "市场新闻" },
  { name: "Benzinga", type: "交易资讯", url: "https://www.benzinga.com/feed", accent: "个股异动" },
  { name: "Seeking Alpha", type: "分析文章", url: "https://seekingalpha.com/market_currents.xml", accent: "观点/评级" }
];

const domesticSources = [
  { name: "财联社电报", type: "国内快讯", url: process.env.CAILIANPRESS_API_URL || "https://www.cls.cn/nodeapi/telegraphList?app=CailianpressWeb&os=web&refresh_type=1&rn=20", accent: "A股/港股/宏观" },
  { name: "金十数据快讯", type: "国内快讯", url: process.env.JIN10_API_URL || "https://flash-api.jin10.com/get_flash_list?channel=-8200&vip=1", accent: "宏观/商品/外汇" }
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

const valuationProfiles = {
  NVDA: { sector: "AI 芯片", style: "高成长", valuationLens: "看数据中心增速、毛利率和远期 P/E" },
  AMD: { sector: "AI 芯片", style: "成长", valuationLens: "看 AI 加速卡份额、服务器 CPU 和毛利率" },
  TSLA: { sector: "电动车/机器人", style: "高波动成长", valuationLens: "看交付、毛利率、FSD/机器人预期" },
  AAPL: { sector: "消费科技", style: "质量成长", valuationLens: "看服务收入、回购和硬件周期" },
  CLSK: { sector: "比特币矿企", style: "周期高 beta", valuationLens: "看 BTC 价格、算力、挖矿成本" },
  GOOGL: { sector: "互联网/AI", style: "质量成长", valuationLens: "看搜索广告、云业务、AI 资本开支" },
  AMZN: { sector: "电商/云", style: "质量成长", valuationLens: "看 AWS 增速、零售利润率和现金流" },
  VOYG: { sector: "航天/国防科技", style: "主题成长", valuationLens: "看订单、收入兑现和政府合同" },
  CRCL: { sector: "稳定币/金融科技", style: "新股高波动", valuationLens: "看 USDC 规模、利率环境、监管框架" },
  BTC: { sector: "加密资产", style: "宏观流动性", valuationLens: "看 ETF 流入、美元流动性和链上活跃度" }
};

const fallbackQuoteSnapshot = {
  NVDA: { price: 215.2, open: 213.03, high: 217.8, low: 212.89 },
  AMD: { price: 455.19, open: 418.59, high: 456.29, low: 418.29 },
  TSLA: { price: 428.35, open: 416.475, high: 431.2, low: 416.39 },
  AAPL: { price: 293.32, open: 290.01, high: 294.76, low: 290 },
  CLSK: { price: 14.2, open: 14, high: 14.45, low: 13.57 },
  GOOGL: { price: 400.8, open: 397, high: 402, low: 396.36 },
  AMZN: { price: 272.68, open: 271.63, high: 274, low: 269.95 },
  VOYG: { price: 29.74, open: 26.05, high: 29.74, low: 25.9 },
  CRCL: { price: 113.67, open: 114.26, high: 115, low: 108.91 },
  BTC: { price: 80142.3, open: 79735.2, high: 80482.8, low: 79230.5 }
};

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

function cleanText(value = "") {
  return decodeXml(value).replace(/\s+/g, " ").trim();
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

function parseCsvRows(csv) {
  return csv.trim().split(/\r?\n/).slice(1).map((row) => row.split(","));
}

function stooqSymbolFor(symbol) {
  return symbol === "BTC" ? "btcusd" : `${symbol.toLowerCase()}.us`;
}

function classifyNews(item) {
  const text = `${item.title} ${item.summary}`.toUpperCase();
  const matchedSymbols = watchlist.filter((symbol) => text.includes(symbol));
  const tags = [];

  if (item.sourceType === "国内快讯") tags.push("国内");
  if (/(FED|FOMC|POWELL|INFLATION|CPI|PPI|JOBS|PAYROLL|TREASURY|YIELD|RATE|BOND|DOLLAR|央行|美联储|通胀|利率|美元)/.test(text)) tags.push("宏观");
  if (/(EARNINGS|REVENUE|GUIDANCE|PROFIT|LOSS|EPS|MARGIN|BACKLOG|财报|营收|利润|指引)/.test(text)) tags.push("财报");
  if (/(AI|CHIP|SEMICONDUCTOR|GPU|DATA CENTER|CLOUD|NVIDIA|AMD|人工智能|芯片|半导体|算力)/.test(text)) tags.push("AI/半导体");
  if (/(BITCOIN|CRYPTO|BTC|MINER|MINING|ETF|比特币|加密|稳定币|USDC)/.test(text)) tags.push("加密");
  if (/(UPGRADE|DOWNGRADE|PRICE TARGET|ANALYST|RATING|FORECAST|OUTLOOK|评级|目标价|分析师|预期)/.test(text)) tags.push("评级/观点");
  if (/(SEC|LAWSUIT|REGULATOR|ANTITRUST|PROBE|FDA|DOJ|FTC|监管|反垄断|调查|诉讼)/.test(text)) tags.push("监管");
  if (/(BLOOMBERG|STRATEGIST|ANALYST|OPINION|SAYS|PREDICTION|WHY|HOW|FORECAST|机构|策略师|观点)/.test(text)) tags.push("机构分析");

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
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.text();
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 us-market-news-dashboard",
      accept: "application/json, */*"
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.json();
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
    ["Circle", "Circle"],
    ["Voyager Technologies", "Voyager Technologies"],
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
    try {
      const url = `https://stooq.com/q/l/?s=${stooqSymbols.join("+")}&f=sd2t2ohlcv&h&e=csv`;
      const csv = await fetchText(url);
      const rows = parseCsvRows(csv);
      const bySymbol = new Map(rows.map((row) => [row[0]?.toUpperCase(), row]));

      return watchlist.map((displaySymbol, index) => {
        const querySymbol = stooqSymbols[index].toUpperCase();
        const row = bySymbol.get(querySymbol);
        const open = Number(row?.[3]);
        const high = Number(row?.[4]);
        const low = Number(row?.[5]);
        const close = Number(row?.[6]);

        if (!row || row.includes("N/D") || Number.isNaN(close)) {
          return fallbackQuote(displaySymbol, "Stooq 返回空值");
        }

        return buildQuote(displaySymbol, querySymbol, close, open, high, low, `${row[1]} ${row[2]}`, "延迟行情", "Stooq");
      });
    } catch (error) {
      return watchlist.map((symbol) => fallbackQuote(symbol, error.message));
    }
  });
}

function buildQuote(symbol, querySymbol, price, open, high, low, marketTime, marketState, source) {
  const change = Number.isNaN(open) ? 0 : price - open;
  const changePercent = Number.isNaN(open) || open === 0 ? 0 : (change / open) * 100;
  return {
    symbol,
    querySymbol,
    available: true,
    name: symbol === "BTC" ? "Bitcoin / USD" : symbol,
    price,
    open,
    high,
    low,
    change,
    changePercent,
    marketTime,
    exchange: symbol === "BTC" ? "Crypto" : "US",
    currency: "USD",
    marketState,
    source
  };
}

function fallbackQuote(symbol, reason) {
  const snapshot = fallbackQuoteSnapshot[symbol];
  if (!snapshot) return { symbol, querySymbol: stooqSymbolFor(symbol).toUpperCase(), available: false, source: "Snapshot", error: reason };
  return {
    ...buildQuote(
      symbol,
      stooqSymbolFor(symbol).toUpperCase(),
      snapshot.price,
      snapshot.open,
      snapshot.high,
      snapshot.low,
      "最近快照",
      "最近快照",
      "Snapshot"
    ),
    stale: true,
    error: reason
  };
}

function normalizeDomesticItems(data, source) {
  const candidates = data?.data?.roll_data || data?.data?.items || data?.data || data?.list || data;
  if (!Array.isArray(candidates)) return [];

  return candidates.slice(0, 24).map((item) => {
    const title = cleanText(item.title || item.content || item.text || item.summary || "");
    const publishedAt = item.ctime || item.time || item.created_at || item.pub_time || item.display_time;
    const timestamp = typeof publishedAt === "number"
      ? new Date(publishedAt > 1_000_000_000_000 ? publishedAt : publishedAt * 1000).toISOString()
      : publishedAt;

    return {
      source: source.name,
      sourceType: source.type,
      sourceAccent: source.accent,
      title,
      link: item.url || item.link || source.url,
      summary: cleanText(item.brief || item.remark || item.content || ""),
      publishedAt: timestamp || new Date().toISOString()
    };
  }).filter((item) => item.title);
}

async function getDomesticNews() {
  return cached("domestic-news", 60_000, async () => {
    const settled = await Promise.allSettled(domesticSources.map(async (source) => {
      const data = await fetchJson(source.url);
      return normalizeDomesticItems(data, source);
    }));

    const domesticNews = settled
      .flatMap((result) => result.status === "fulfilled" ? result.value : [])
      .map(classifyNews)
      .slice(0, 36);

    const failedDomesticFeeds = settled
      .map((result, index) => result.status === "rejected" ? domesticSources[index].name : null)
      .filter(Boolean);

    return { domesticNews, failedDomesticFeeds };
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

function periodKey(dateText, mode) {
  const date = new Date(`${dateText}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateText;
  if (mode === "month") return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  const firstDay = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOffset = Math.floor((date - firstDay) / 86400000);
  const week = Math.ceil((dayOffset + firstDay.getUTCDay() + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function compressHistory(points, mode, limit) {
  const grouped = new Map();
  for (const point of points) grouped.set(periodKey(point.date, mode), point);
  return [...grouped.values()].slice(-limit);
}

async function getHistoricalSeries(symbol) {
  return cached(`history:${symbol}`, 10 * 60_000, async () => {
    const url = `https://stooq.com/q/d/l/?s=${stooqSymbolFor(symbol)}&i=d`;
    const csv = await fetchText(url);
    const points = parseCsvRows(csv)
      .map((row) => ({
        date: row[0],
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5])
      }))
      .filter((point) => point.date && !Number.isNaN(point.close))
      .slice(-260);

    return {
      daily: points.slice(-60),
      weekly: compressHistory(points, "week", 52),
      monthly: compressHistory(points, "month", 36)
    };
  });
}

function average(values) {
  const valid = values.filter((value) => typeof value === "number" && !Number.isNaN(value));
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function pctChange(first, last) {
  if (typeof first !== "number" || typeof last !== "number" || Number.isNaN(first) || Number.isNaN(last) || first === 0) return null;
  return ((last - first) / first) * 100;
}

async function getMarketContext(quotes) {
  return cached("market-context", 60_000, async () => {
    const histories = await mapWithConcurrency(watchlist, 4, async (symbol) => {
      try {
        return [symbol, await getHistoricalSeries(symbol)];
      } catch {
        return [symbol, { daily: [], weekly: [], monthly: [] }];
      }
    });

    const historyBySymbol = Object.fromEntries(histories);
    for (const quote of quotes) {
      const history = historyBySymbol[quote.symbol];
      if (!history?.daily?.length) historyBySymbol[quote.symbol] = fallbackHistoryFromQuote(quote);
    }
    const valuations = quotes.map((quote) => buildValuation(quote, historyBySymbol[quote.symbol]));
    const sentiment = buildSentiment(quotes, valuations);
    return { historyBySymbol, valuations, sentiment };
  });
}

function fallbackHistoryFromQuote(quote) {
  if (!quote.available) return { daily: [], weekly: [], monthly: [] };
  const baseDate = quote.marketTime?.slice(0, 10) || new Date().toISOString().slice(0, 10);
  const open = quote.open || quote.price;
  const low = quote.low || Math.min(open, quote.price);
  const high = quote.high || Math.max(open, quote.price);
  const close = quote.price;
  const daily = [
    { date: `${baseDate}-open`, close: open },
    { date: `${baseDate}-low`, close: low },
    { date: `${baseDate}-high`, close: high },
    { date: `${baseDate}-last`, close }
  ];
  return { daily, weekly: daily, monthly: daily };
}

function buildValuation(quote, history) {
  const profile = valuationProfiles[quote.symbol] || {};
  const daily = history?.daily || [];
  const closes = daily.map((point) => point.close).filter((value) => !Number.isNaN(value));
  const last = quote.available ? quote.price : closes.at(-1);
  const high = closes.length ? Math.max(...closes) : null;
  const low = closes.length ? Math.min(...closes) : null;
  const ma20 = average(closes.slice(-20));
  const ma60 = average(closes.slice(-60));
  const rangePosition = high !== null && low !== null && high !== low ? ((last - low) / (high - low)) * 100 : null;
  const momentum20 = closes.length >= 20 ? pctChange(closes.at(-20), closes.at(-1)) : null;
  const momentum60 = closes.length >= 60 ? pctChange(closes.at(-60), closes.at(-1)) : null;
  const ma20Gap = ma20 ? ((last - ma20) / ma20) * 100 : null;
  const ma60Gap = ma60 ? ((last - ma60) / ma60) * 100 : null;
  const intradayMomentum = quote.available ? quote.changePercent : null;

  return {
    symbol: quote.symbol,
    sector: profile.sector || "自选资产",
    style: profile.style || "观察",
    valuationLens: profile.valuationLens || "看价格区间、趋势和新闻催化",
    rangePosition,
    momentum20,
    momentum60,
    ma20Gap,
    ma60Gap,
    high60: high,
    low60: low,
    verdict: valuationVerdict(rangePosition, ma20Gap, momentum20, intradayMomentum),
    basis: closes.length >= 20 ? "历史日线" : "日内行情"
  };
}

function valuationVerdict(rangePosition, ma20Gap, momentum20, intradayMomentum) {
  if (rangePosition === null) return "数据不足";
  const momentum = momentum20 ?? intradayMomentum ?? 0;
  const trendGap = ma20Gap ?? momentum;
  if (rangePosition > 82 && trendGap > 3) return "偏热";
  if (rangePosition > 62 && momentum > 0) return "强势";
  if (rangePosition < 25 && momentum < 0) return "偏冷";
  return "中性";
}

function buildSentiment(quotes, valuations) {
  const available = quotes.filter((quote) => quote.available);
  const advancers = available.filter((quote) => quote.changePercent > 0).length;
  const decliners = available.filter((quote) => quote.changePercent < 0).length;
  const avgChange = average(available.map((quote) => quote.changePercent)) || 0;
  const hotCount = valuations.filter((item) => ["偏热", "强势"].includes(item.verdict)).length;
  const coldCount = valuations.filter((item) => item.verdict === "偏冷").length;
  const score = Math.max(0, Math.min(100, 50 + avgChange * 8 + (advancers - decliners) * 4 + (hotCount - coldCount) * 2));

  return {
    score,
    label: score >= 72 ? "亢奋" : score >= 58 ? "偏乐观" : score <= 28 ? "恐慌" : score <= 42 ? "偏谨慎" : "中性",
    advancers,
    decliners,
    avgChange,
    hotCount,
    coldCount,
    updatedAt: new Date().toISOString()
  };
}

async function getTruthPostsFromApi() {
  const lookupUrl = new URL("https://truthsocial.com/api/v1/accounts/lookup");
  lookupUrl.searchParams.set("acct", truthSocialHandle);
  const account = await fetchJson(lookupUrl);
  if (!account?.id) throw new Error("Truth Social account not found");

  const statusesUrl = new URL(`https://truthsocial.com/api/v1/accounts/${account.id}/statuses`);
  statusesUrl.searchParams.set("limit", "12");
  statusesUrl.searchParams.set("exclude_replies", "true");
  const statuses = await fetchJson(statusesUrl);
  if (!Array.isArray(statuses)) throw new Error("Unexpected Truth Social response");

  return statuses
    .filter((post) => !post.reblog)
    .map((post) => {
      const body = cleanText(post.content || "");
      return {
        id: `truth:${post.id}`,
        type: "truth",
        source: `Truth Social @${truthSocialHandle}`,
        title: body.slice(0, 120) || "Truth Social 新发言",
        body,
        link: post.url || `https://truthsocial.com/@${truthSocialHandle}/posts/${post.id}`,
        publishedAt: post.created_at,
        fetchedVia: "Truth Social public API"
      };
    })
    .filter((post) => post.body);
}

async function getTruthPostsFromRss(url, sourceName) {
  const xml = await fetchText(url);
  return parseFeed(xml, { name: sourceName, type: "社交发言", accent: truthSocialHandle })
    .slice(0, 12)
    .map((item) => ({
      id: `truth-rss:${item.link}`,
      type: "truth",
      source: sourceName,
      title: cleanText(item.title).slice(0, 120) || "Truth Social 新发言",
      body: cleanText(item.summary || item.title),
      link: item.link,
      publishedAt: item.publishedAt,
      fetchedVia: "RSS"
    }));
}

async function getTruthPosts() {
  return cached("truth-posts", 60_000, async () => {
    const errors = [];
    try {
      return { socialPosts: await getTruthPostsFromApi(), socialErrors: [] };
    } catch (error) {
      errors.push(`Truth Social API: ${error.message}`);
    }

    if (truthSocialRssUrl) {
      try {
        return { socialPosts: await getTruthPostsFromRss(truthSocialRssUrl, `Truth Social @${truthSocialHandle}`), socialErrors: errors };
      } catch (error) {
        errors.push(`Configured RSS: ${error.message}`);
      }
    }

    try {
      return { socialPosts: await getTruthPostsFromRss(trumpTruthArchiveFeed, "Trump's Truth Archive"), socialErrors: errors };
    } catch (error) {
      errors.push(`Trump's Truth Archive: ${error.message}`);
    }

    return { socialPosts: [], socialErrors: errors };
  });
}

function buildEventStream(quotes = [], news = [], socialPosts = []) {
  const quoteEvents = quotes
    .filter((quote) => quote.available)
    .sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0))
    .slice(0, 8)
    .map((quote) => ({
      id: `quote:${quote.symbol}`,
      type: "market",
      source: "Stooq",
      title: `${quote.symbol} ${quote.changePercent >= 0 ? "上涨" : "下跌"} ${numberForEvent(Math.abs(quote.changePercent))}%`,
      body: `${quote.name || quote.symbol} 最新价 ${numberForEvent(quote.price)}，日内变动 ${quote.change >= 0 ? "+" : ""}${numberForEvent(quote.change)}。`,
      publishedAt: new Date().toISOString(),
      tone: quote.changePercent > 0 ? "up" : quote.changePercent < 0 ? "down" : "flat",
      link: `https://finance.yahoo.com/quote/${quote.symbol === "BTC" ? "BTC-USD" : quote.symbol}`
    }));

  const newsEvents = news.slice(0, 18).map((item) => ({
    id: `news:${item.link}`,
    type: item.sourceType === "国内快讯" ? "domestic" : "news",
    source: item.source,
    title: item.titleZh || item.title,
    body: item.originalTitle || item.summary || "",
    publishedAt: item.publishedAt,
    tone: item.sourceType === "国内快讯" ? "domestic" : "news",
    link: item.link,
    symbols: item.symbols,
    tags: item.tags
  }));

  const socialEvents = socialPosts.map((post) => ({
    id: post.id,
    type: "truth",
    source: post.source,
    title: post.title,
    body: post.body,
    publishedAt: post.publishedAt,
    tone: "social",
    link: post.link
  }));

  return [...socialEvents, ...quoteEvents, ...newsEvents]
    .filter((event) => event.title)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 40);
}

function numberForEvent(value, digits = 2) {
  if (typeof value !== "number" || Number.isNaN(value)) return "--";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}

async function handleApi(req, res, path) {
  try {
    if (path === "/api/market") {
      const [quotesResult, newsResult, domesticResult, socialResult] = await Promise.allSettled([
        getQuotes(),
        getNews(),
        getDomesticNews(),
        getTruthPosts()
      ]);
      const dataErrors = [];

      const quotes = quotesResult.status === "fulfilled" ? quotesResult.value : [];
      if (quotesResult.status === "rejected") dataErrors.push(`行情源：${quotesResult.reason.message}`);

      const newsData = newsResult.status === "fulfilled" ? newsResult.value : { news: [], failedFeeds: [] };
      if (newsResult.status === "rejected") dataErrors.push(`新闻源：${newsResult.reason.message}`);

      const domesticData = domesticResult.status === "fulfilled" ? domesticResult.value : { domesticNews: [], failedDomesticFeeds: [] };
      if (domesticResult.status === "rejected") dataErrors.push(`国内新闻源：${domesticResult.reason.message}`);

      const socialData = socialResult.status === "fulfilled" ? socialResult.value : { socialPosts: [], socialErrors: [] };
      if (socialResult.status === "rejected") dataErrors.push(`社交源：${socialResult.reason.message}`);

      const combinedNews = [...domesticData.domesticNews, ...newsData.news]
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

      const marketContextResult = quotes.length
        ? await Promise.allSettled([getMarketContext(quotes)])
        : [{ status: "fulfilled", value: { historyBySymbol: {}, valuations: [], sentiment: null } }];
      const marketContext = marketContextResult[0].status === "fulfilled"
        ? marketContextResult[0].value
        : { historyBySymbol: {}, valuations: [], sentiment: null };
      if (marketContextResult[0].status === "rejected") dataErrors.push(`估值/曲线：${marketContextResult[0].reason.message}`);

      sendJson(res, 200, {
        updatedAt: new Date().toISOString(),
        watchlist,
        quotes,
        analysisSources: analysisSources.map(({ name, type, accent, url }) => ({ name, type, accent, url })),
        domesticSources: domesticSources.map(({ name, type, accent, url }) => ({ name, type, accent, url })),
        xAccounts,
        ...newsData,
        domesticNews: domesticData.domesticNews,
        failedDomesticFeeds: domesticData.failedDomesticFeeds,
        news: combinedNews,
        ...socialData,
        ...marketContext,
        dataErrors,
        eventStream: buildEventStream(quotes, combinedNews, socialData.socialPosts)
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
