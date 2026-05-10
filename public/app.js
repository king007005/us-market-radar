const quoteGrid = document.querySelector("#quoteGrid");
const watchSummary = document.querySelector("#watchSummary");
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

const tags = ["全部", "自选池", "宏观", "财报", "AI/半导体", "加密", "评级/观点", "监管", "机构分析"];
let activeFilter = "全部";
let currentData = null;

function number(value, digits = 2) {
  if (typeof value !== "number" || Number.isNaN(value)) return "--";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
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

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderQuotes(quotes) {
  quoteGrid.innerHTML = quotes.map((quote) => `
    <article class="quote-card">
      <div class="quote-top">
        <div>
          <div class="symbol">${quote.symbol}</div>
          <div class="exchange" title="${escapeHtml(quote.name || quote.querySymbol)}">${quote.name || quote.querySymbol}</div>
        </div>
        <div class="quote-state">${quote.marketState || ""}</div>
      </div>
      <div class="price">${formatPrice(quote)}</div>
      <div class="change ${directionClass(quote.changePercent)}">${changeText(quote)}</div>
    </article>
  `).join("");
}

function renderWatchSummary(quotes) {
  const sorted = [...quotes].sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0));
  const leader = sorted.find((quote) => quote.available);
  if (leader) leaderSymbol.textContent = leader.symbol;

  watchSummary.innerHTML = sorted.map((quote) => `
    <div class="watch-row">
      <strong>${quote.symbol}</strong>
      <span class="watch-name" title="${escapeHtml(quote.name || quote.querySymbol)}">${quote.name || quote.querySymbol}</span>
      <span class="${directionClass(quote.changePercent)}">${quote.available ? `${quote.changePercent > 0 ? "+" : ""}${number(quote.changePercent)}%` : "--"}</span>
    </div>
  `).join("");

  const states = quotes.map((quote) => quote.marketState).filter(Boolean);
  marketState.textContent = states[0] ? `状态：${states[0]}` : "状态：--";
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

  const warning = failedFeeds.length ? `
    <div class="error">部分来源暂时不可用：${failedFeeds.join("、")}</div>
  ` : "";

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

function render(data) {
  currentData = data;
  renderQuotes(data.quotes || []);
  renderWatchSummary(data.quotes || []);
  renderSources(data.analysisSources || []);
  renderXAccounts(data.xAccounts || []);
  renderFilters();
  renderNews(data.news || [], data.failedFeeds || []);
}

async function loadMarket() {
  refreshButton.disabled = true;
  heroRefresh.disabled = true;
  statusEl.textContent = "正在刷新...";
  try {
    const response = await fetch("/api/market");
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "刷新失败");
    render(data);
    const updated = new Date(data.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    statusEl.textContent = `已更新 ${updated}`;
  } catch (error) {
    newsList.innerHTML = `<div class="error">无法获取实时信息：${escapeHtml(error.message)}</div>`;
    statusEl.textContent = "刷新失败";
  } finally {
    refreshButton.disabled = false;
    heroRefresh.disabled = false;
  }
}

filtersEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  renderFilters();
  if (currentData) renderNews(currentData.news || [], currentData.failedFeeds || []);
});

refreshButton.addEventListener("click", loadMarket);
heroRefresh.addEventListener("click", loadMarket);

renderFilters();
loadMarket();
setInterval(loadMarket, 120000);
