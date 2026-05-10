# 美股资讯雷达上线方式

这个网站需要运行 `server.js`，因此建议部署到支持 Node.js Web Service 的平台。

## 推荐：Render

1. 把当前文件夹上传到 GitHub 仓库。
2. 打开 Render，选择 New Web Service。
3. 连接 GitHub 仓库。
4. Render 会读取 `render.yaml`。
5. 部署完成后会得到一个公网网址，例如 `https://us-market-radar.onrender.com`。

## 本地备用

如果只在自己的电脑上使用，运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\start-dashboard.ps1
```

然后打开：

```text
http://localhost:4287/
```

## 实时信息流配置

当前版本会聚合：

- 自选池行情涨跌动态：默认使用 Stooq 免费公开接口，属于延迟行情。
- 日K / 周K / 月K 缩略曲线：默认使用 Stooq 历史日线，并在服务端聚合周线、月线。
- 市场情绪与估值视角：按自选池涨跌、近 60 日价格区间、动量和均线偏离生成，不等同于财务估值报告。
- 机构新闻流：Bloomberg、CNBC、MarketWatch、Benzinga、Seeking Alpha 和 Yahoo Finance RSS。
- 国内新闻动态：默认尝试财联社电报和金十数据快讯的公开接口；如果源站限制访问，页面会提示失败但不影响其他数据。
- 特朗普 Truth Social 发言：优先尝试 Truth Social 公开接口；失败时可使用 RSS 备用源。

可选环境变量：

```text
TRUTH_SOCIAL_HANDLE=realDonaldTrump
TRUTH_SOCIAL_RSS_URL=https://你的备用RSS地址
TRUMP_TRUTH_FEED_URL=https://www.trumpstruth.org/feed
CAILIANPRESS_API_URL=https://你的财联社备用接口
JIN10_API_URL=https://你的金十备用接口
```

如果你要做真正逐笔实时行情，建议接入 Polygon.io、Finnhub 或 IEX Cloud 这类付费/带 key 的行情源。当前项目结构已经可以继续扩展：在 `server.js` 中增加行情 provider，然后把结果合并进 `eventStream`。

## 注意

- 当前行情和新闻源依赖公开 RSS / 公开行情接口，部分源可能会因地区、反爬或源站策略暂时不可用。
- X.com 当前作为关注入口展示，不直接抓取内容。
- 新闻标题翻译使用在线翻译接口，失败时会回退到本地金融词典翻译。
