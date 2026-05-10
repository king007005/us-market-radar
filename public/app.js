const quoteGrid = document.querySelector("#quoteGrid");
const newsList = document.querySelector("#newsList");
const statusEl = document.querySelector("#status");
const marketState = document.querySelector("#marketState");
const refreshButton = document.querySelector("#refreshButton");
const heroRefresh = document.querySelector("#heroRefresh");
const filtersEl = document.querySelector("#filters");
const sourceList = document.querySelector("#sourceList");
const xList = document.querySelector("#xList");
const newsCount = document.querySelector("#newsCount");
const leaderSymbol = document.querySelector("#leaderSymbol");
const leaderNote = document.querySelector("#leaderNote");
const eventStream = document.querySelector("#eventStream");
const sentimentPanel = document.querySelector("#sentimentPanel");
const valuationList = document.querySelector("#valuationList");
const rangeTabs = document.querySelector("#rangeTabs");
const fearGreedPanel = document.querySelector("#fearGreedPanel");
const breadthScore = document.querySelector("#breadthScore");
const breadthNote = document.querySelector("#breadthNote");
const marketBrief = document.querySelector("#marketBrief");
const talkSymbol = document.querySelector("#talkSymbol");
const talkNote = document.querySelector("#talkNote");
const flashHeadline = document.querySelector("#flashHeadline");
const flashNote = document.querySelector("#flashNote");
const stockModal = document.querySelector("#stockModal");
const modalContent = document.querySelector("#modalContent");

const tags = ["全部", "自选池", "国内", "宏观", "财报", "AI/半导体", "加密", "评级/观点", "监管", "机构分析"];
let activeFilter = "全部";
let activeChartRange = "daily";
let currentData = null;

function number(value, digits = 2) {
  if (typeof value !== "number" || Number.isNaN(value)) return "--";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}

function percent(value, digits = 1) {
  if (typeof value !== "number" || Number.isNaN(value)) return "--";
  const sign = value > 0 ? "+" : "";
  return `${sign}${number(value, digits)}%`;
}

function timeAgo(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "时间未知";
  const diff = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.round(diff / 60000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function directionClass(value) {
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatPrice(quote) {
  if (!quote.available) return "--";
  const digits = quote.symbol === "BTC" ? 0 : quote.price >= 100 ? 2 : 3;
  return number(quote.price, digits);
}

function changeText(quote) {
  if (!quote.available) return "暂无行情";
  const sign = quote.change > 0 ? "+" : "";
  return `${sign}${number(quote.change)} (${sign}${number(quote.changePercent)}%)`;
}

function sparkline(points = [], tone = "flat", large = false) {
  const closes = points.map((point) => point.close).filter((value) => typeof value === "number" && !Number.isNaN(value));
  if (closes.length < 2) return `<div class="spark-empty">暂无曲线</div>`;
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const spread = max - min || 1;
  const height = large ? 130 : 44;
  const coords = closes.map((value, index) => {
    const x = (index / (closes.length - 1)) * 100;
    const y = height - 4 - ((value - min) / spread) * (height - 10);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
  return `
    <svg class="sparkline ${large ? "large" : ""} ${tone}" viewBox="0 0 100 ${height}" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="${coords}"></polyline>
    </svg>
  `;
}

function fearGreedLabel(score) {
  if (score >= 75) return "Extreme Greed";
  if (score >= 58) return "Greed";
  if (score <= 25) return "Extreme Fear";
  if (score <= 42) return "Fear";
  return "Neutral";
}

function symbolNews(symbol) {
  return (currentData?.news || [])
    .filter((item) => item.symbols?.includes(symbol) || `${item.title} ${item.summary}`.toUpperCase().includes(symbol))
    .slice(0, 5);
}

function valuationFor(symbol) {
  return (currentData?.valuations || []).find((item) => item.symbol === symbol);
}

function renderQuotes(quotes, historyBySymbol = {}) {
  quoteGrid.innerHTML = quotes.map((quote) => {
    const tone = directionClass(quote.changePercent);
    const valuation = valuationFor(quote.symbol);
    return `
      <button class="quote-card ${tone}" type="button" data-symbol="${quote.symbol}">
        <div class="quote-top">
          <div>
            <div class="symbol">${quote.symbol}</div>
            <div class="exchange" title="${escapeHtml(quote.name || quote.querySymbol)}">${quote.name || quote.querySymbol}</div>
          </div>
          <div class="quote-state">${quote.stale ? "快照" : quote.marketState || ""}</div>
        </div>
        <div class="price">${formatPrice(quote)}</div>
        <div class="change ${tone}">${changeText(quote)}</div>
        ${sparkline(historyBySymbol[quote.symbol]?.[activeChartRange] || [], tone)}
        <div class="quote-footer">
          <span>${valuation?.verdict || "观察"}</span>
          <span>详情 →</span>
        </div>
      </button>
    `;
  }).join("");
}

function renderHeroSummary(data) {
  const quotes = data.quotes || [];
  const sorted = [...quotes].filter((quote) => quote.available)
    .sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0));
  const leader = sorted[0];
  if (leader) {
    leaderSymbol.textContent = leader.symbol;
    leaderNote.textContent = `${leader.changePercent >= 0 ? "领涨" : "异动"} ${percent(leader.changePercent)}，最新价 ${formatPrice(leader)}`;
  }

  const sentiment = data.sentiment;
  const advancers = sentiment?.advancers ?? quotes.filter((quote) => quote.changePercent > 0).length;
  const decliners = sentiment?.decliners ?? quotes.filter((quote) => quote.changePercent < 0).length;
  breadthScore.textContent = `${advancers}/${decliners}`;
  breadthNote.textContent = `上涨 ${advancers}，下跌 ${decliners}，平均 ${percent(sentiment?.avgChange)}`;
  marketState.textContent = quotes[0]?.marketState ? `状态：${quotes[0].marketState}` : "状态：--";

  const firstNews = data.eventStream?.find((item) => item.type === "news" || item.type === "domestic");
  if (firstNews) {
    flashHeadline.textContent = firstNews.type === "domestic" ? "CN FLASH" : "NEWS";
    flashNote.textContent = firstNews.title.slice(0, 58);
    marketBrief.textContent = `市场简报：${firstNews.title.slice(0, 92)}`;
  }

  const hotTopic = (data.news || []).find((item) => item.symbols?.length);
  if (hotTopic) {
    talkSymbol.textContent = hotTopic.symbols[0];
    talkNote.textContent = `${hotTopic.source} 正在讨论：${(hotTopic.titleZh || hotTopic.title).slice(0, 56)}`;
  }
}

function renderFearGreed(sentiment) {
  const score = Math.round(sentiment?.score ?? 50);
  const label = fearGreedLabel(score);
  const cnLabel = sentiment?.label || "中性";
  fearGreedPanel.innerHTML = `
    <span>Fear & Greed</span>
    <div class="hero-gauge" style="--score:${score}">
      <strong>${score}</strong>
    </div>
    <small>${label} / ${cnLabel}</small>
  `;
}

function renderSentiment(sentiment) {
  if (!sentiment) {
    sentimentPanel.innerHTML = `<div class="empty">市场情绪暂无数据。</div>`;
    return;
  }
  const score = Math.round(sentiment.score);
  sentimentPanel.innerHTML = `
    <div class="sentiment-score">
      <div class="score-ring" style="--score:${score}">
        <strong>${score}</strong>
        <span>${fearGreedLabel(score)}</span>
      </div>
      <div class="sentiment-copy">
        <strong>美股大盘贪恐指数</strong>
        <p>上涨 ${sentiment.advancers} / 下跌 ${sentiment.decliners}，平均涨跌 ${percent(sentiment.avgChange)}。</p>
      </div>
    </div>
    <div class="sentiment-stats">
      <span>强势/偏热：${sentiment.hotCount}</span>
      <span>偏冷：${sentiment.coldCount}</span>
      <span>模型：自选池综合</span>
    </div>
  `;
}

function renderValuations(valuations = []) {
  valuationList.innerHTML = valuations.length ? valuations.map((item) => `
    <article class="valuation-row">
      <div class="valuation-head">
        <strong>${item.symbol}</strong>
        <span class="verdict">${item.verdict}</span>
      </div>
      <div class="valuation-meta">
        <span>${escapeHtml(item.sector)}</span>
        <span>${escapeHtml(item.style)}</span>
        <span>${escapeHtml(item.basis || "")}</span>
      </div>
      <div class="range-bar" title="近 60 日或日内价格区间位置">
        <i style="width:${Math.max(0, Math.min(100, item.rangePosition || 0))}%"></i>
      </div>
      <div class="valuation-grid">
        <span>区间 ${item.rangePosition == null ? "--" : number(item.rangePosition, 0) + "%"}</span>
        <span>20日 ${percent(item.momentum20)}</span>
        <span>60日 ${percent(item.momentum60)}</span>
        <span>MA20 ${percent(item.ma20Gap)}</span>
      </div>
      <p>${escapeHtml(item.valuationLens)}</p>
    </article>
  `).join("") : `<div class="empty">估值视角暂无数据。</div>`;
}

function renderSources(sources = []) {
  sourceList.innerHTML = sources.map((source) => `
    <a class="source-row" href="${source.url}" target="_blank" rel="noreferrer">
      <div>
        <strong>${source.name}</strong>
        <span>${source.type}</span>
      </div>
      <em>${source.accent}</em>
    </a>
  `).join("");
}

function renderXAccounts(accounts = []) {
  xList.innerHTML = accounts.map((account) => `
    <a class="x-row" href="${account.url}" target="_blank" rel="noreferrer">
      <div>
        <strong>${account.name}</strong>
        <span>${account.handle}</span>
      </div>
      <em>${account.focus}</em>
    </a>
  `).join("");
}

function eventTypeLabel(type) {
  return ({ market: "行情", news: "新闻", domestic: "国内", truth: "Truth Social" })[type] || "动态";
}

function renderEventStream(events = [], socialErrors = [], dataErrors = []) {
  const errors = [...dataErrors, ...socialErrors];
  const warning = errors.length ? `<div class="error">部分实时来源暂时不可用：${errors.map(escapeHtml).join("；")}</div>` : "";
  if (!events.length) {
    eventStream.innerHTML = warning + `<div class="empty">动态流暂无内容。</div>`;
    return;
  }
  eventStream.innerHTML = warning + events.map((event) => `
    <article class="event-item ${event.tone || event.type}">
      <div class="event-meta">
        <span class="event-type">${eventTypeLabel(event.type)}</span>
        <span>${escapeHtml(event.source || "")}</span>
        <span>${timeAgo(event.publishedAt)}</span>
      </div>
      <a class="event-title" href="${event.link}" target="_blank" rel="noreferrer">${escapeHtml(event.title)}</a>
      ${event.body ? `<p>${escapeHtml(event.body.slice(0, 220))}</p>` : ""}
    </article>
  `).join("");
}

function renderFilters() {
  filtersEl.innerHTML = tags.map((tag) => `
    <button type="button" class="filter ${tag === activeFilter ? "active" : ""}" data-filter="${tag}">${tag}</button>
  `).join("");
}

function newsMatches(item) {
  if (activeFilter === "全部") return true;
  if (activeFilter === "自选池") return item.symbols.length > 0;
  return item.tags.includes(activeFilter);
}

function renderNews(news, failedFeeds = []) {
  const filtered = news.filter(newsMatches);
  newsCount.textContent = news.length || "--";
  if (!filtered.length) {
    newsList.innerHTML = `<div class="empty">当前筛选下暂无新闻。</div>`;
    return;
  }
  const warning = failedFeeds.length ? `<div class="error">部分来源暂时不可用：${failedFeeds.join("、")}</div>` : "";
  newsList.innerHTML = warning + filtered.map((item) => {
    const translated = item.titleZh || item.title;
    const original = item.originalTitle && item.originalTitle !== translated ? item.originalTitle : item.title;
    return `
      <article class="news-item">
        <div class="news-meta">
          <span class="source-pill">${item.source}</span>
          <span>${item.sourceType || "新闻源"}</span>
          <span>${timeAgo(item.publishedAt)}</span>
          ${item.symbols.map((symbol) => `<span class="news-symbol">${symbol}</span>`).join("")}
          ${item.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}
        </div>
        <a class="news-title" href="${item.link}" target="_blank" rel="noreferrer">${escapeHtml(translated)}</a>
        <p class="original-title">${escapeHtml(original)}</p>
        ${item.summary ? `<p class="news-summary">${escapeHtml(item.summary.slice(0, 220))}</p>` : ""}
      </article>
    `;
  }).join("");
}

function openStockModal(symbol) {
  const quote = (currentData?.quotes || []).find((item) => item.symbol === symbol);
  if (!quote) return;
  const valuation = valuationFor(symbol) || {};
  const news = symbolNews(symbol);
  const history = currentData?.historyBySymbol?.[symbol]?.[activeChartRange] || [];
  const tone = directionClass(quote.changePercent);

  modalContent.innerHTML = `
    <div class="modal-hero ${tone}">
      <div>
        <p class="modal-eyebrow">Stock Deep Dive</p>
        <h2 id="modalTitle">${symbol}</h2>
        <span>${escapeHtml(valuation.sector || quote.name || quote.querySymbol)} · ${escapeHtml(valuation.style || "观察")}</span>
      </div>
      <div class="modal-price">
        <strong>${formatPrice(quote)}</strong>
        <span class="${tone}">${changeText(quote)}</span>
      </div>
    </div>
    <div class="modal-chart">
      ${sparkline(history, tone, true)}
    </div>
    <div class="modal-grid">
      <div class="modal-stat"><span>估值状态</span><strong>${valuation.verdict || "--"}</strong></div>
      <div class="modal-stat"><span>区间位置</span><strong>${valuation.rangePosition == null ? "--" : number(valuation.rangePosition, 0) + "%"}</strong></div>
      <div class="modal-stat"><span>20日动量</span><strong>${percent(valuation.momentum20)}</strong></div>
      <div class="modal-stat"><span>MA20偏离</span><strong>${percent(valuation.ma20Gap)}</strong></div>
    </div>
    <div class="modal-columns">
      <section>
        <h3>核心观察</h3>
        <p>${escapeHtml(valuation.valuationLens || "观察价格区间、新闻催化和市场情绪变化。")}</p>
        <ul>
          <li>最高：${number(quote.high)} / 最低：${number(quote.low)}</li>
          <li>开盘：${number(quote.open)} / 来源：${escapeHtml(quote.source || "--")}</li>
          <li>行情状态：${escapeHtml(quote.marketState || "--")}</li>
        </ul>
      </section>
      <section>
        <h3>相关新闻与讨论</h3>
        ${news.length ? news.map((item) => `
          <a class="modal-news" href="${item.link}" target="_blank" rel="noreferrer">
            <strong>${escapeHtml(item.titleZh || item.title)}</strong>
            <span>${escapeHtml(item.source)} · ${timeAgo(item.publishedAt)}</span>
          </a>
        `).join("") : `<p>暂未匹配到该股相关新闻。</p>`}
      </section>
    </div>
  `;

  stockModal.classList.add("open");
  stockModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeStockModal() {
  stockModal.classList.remove("open");
  stockModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function render(data) {
  currentData = data;
  renderQuotes(data.quotes || [], data.historyBySymbol || {});
  renderHeroSummary(data);
  renderFearGreed(data.sentiment);
  renderSentiment(data.sentiment);
  renderValuations(data.valuations || []);
  renderSources([...(data.analysisSources || []), ...(data.domesticSources || [])]);
  renderXAccounts(data.xAccounts || []);
  renderEventStream(data.eventStream || [], data.socialErrors || [], data.dataErrors || []);
  renderFilters();
  renderNews(data.news || [], [...(data.failedFeeds || []), ...(data.failedDomesticFeeds || [])]);
}

async function loadMarket() {
  refreshButton.disabled = true;
  heroRefresh.disabled = true;
  statusEl.textContent = "正在刷新...";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch("/api/market", { signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "刷新失败");
    render(data);
    const updated = new Date(data.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    statusEl.textContent = `已更新 ${updated}`;
  } catch (error) {
    const message = error.name === "AbortError" ? "请求超时，稍后自动重试" : error.message;
    newsList.innerHTML = `<div class="error">无法获取实时信息：${escapeHtml(message)}</div>`;
    eventStream.innerHTML = `<div class="error">无法获取实时动态：${escapeHtml(message)}</div>`;
    statusEl.textContent = "刷新失败";
  } finally {
    clearTimeout(timeout);
    refreshButton.disabled = false;
    heroRefresh.disabled = false;
  }
}

filtersEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  renderFilters();
  if (currentData) renderNews(currentData.news || [], [...(currentData.failedFeeds || []), ...(currentData.failedDomesticFeeds || [])]);
});

rangeTabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-range]");
  if (!button) return;
  activeChartRange = button.dataset.range;
  rangeTabs.querySelectorAll("[data-range]").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.range === activeChartRange);
  });
  if (currentData) renderQuotes(currentData.quotes || [], currentData.historyBySymbol || {});
});

quoteGrid.addEventListener("click", (event) => {
  const card = event.target.closest("[data-symbol]");
  if (card) openStockModal(card.dataset.symbol);
});

stockModal.addEventListener("click", (event) => {
  if (event.target.closest("[data-close-modal]")) closeStockModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeStockModal();
});

refreshButton.addEventListener("click", loadMarket);
heroRefresh.addEventListener("click", loadMarket);

renderFilters();
loadMarket();
setInterval(loadMarket, 120000);
