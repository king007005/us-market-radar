# 美股资讯雷达上线方式

这个网站需要运行 `server.js`，因此建议部署到支持 Node.js Web Service 的平台。

## 推荐：Render

1. 把当前文件夹上传到 GitHub 仓库。
2. 打开 Render，选择 New Web Service。
3. 连接 GitHub 仓库。
4. Render 会读取 `render.yaml`。
5. 部署完成后会得到一个公网网址，例如 `https://us-market-radar.onrender.com`。

## 本地备用

如果只在自己电脑上用，运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\start-dashboard.ps1
```

然后打开：

```text
http://localhost:4287/
```

## 注意

- 当前行情和新闻源依赖公开 RSS / 公开行情接口，部分源可能会因地区、反爬或源站策略暂时不可用。
- X.com 当前作为关注入口展示，不直接抓取内容。
- 新闻标题翻译使用在线翻译接口，失败时会回退到本地金融词典翻译。
