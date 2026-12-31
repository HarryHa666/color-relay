# Color Relay

色球接力是一款浏览器游戏。用电脑键盘游玩，A 发球，L 转动轨道。

## 首次发布

1. 在 GitHub 个人账号下选择 **New repository**，命名为 `color-relay`，选择 **Public**，并创建空仓库。
2. 将本目录的游戏文件和部署工作流提交并推送到该仓库的 `main` 分支。
3. 打开仓库的 **Settings → Pages**，将 **Source** 设为 **GitHub Actions**。
4. 如果首次推送早于启用 Pages，在 **Actions → Publish Color Relay → Run workflow** 选择 `main` 并运行一次。部署完成后，**Settings → Pages** 会显示游戏网址。

GitHub Free 从公开仓库发布 Pages。此仓库用于发布，网页资源位于 `dist/`，玩家的设置和历史记录存放在各自的浏览器中。

## 更新游戏

更新 `dist/`，提交并推送到 `main`。GitHub Actions 会自动更新同一个网站地址。可以在 **Actions** 查看部署结果。
