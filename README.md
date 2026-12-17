# CS2 WeaponPaints Web

基于 Node.js + Express + MySQL 的 [cs2-WeaponPaints](https://github.com/Nereziel/cs2-WeaponPaints) 网页端皮肤配置系统。

## 功能特性

- **全量 CS2 皮肤与装饰配置**：支持枪械皮肤、匕首、手套、探员、音乐盒、收藏胸章、磨损（Float）、模板（Seed）、命名牌（Name Tag）、StatTrak™ 计数器、5 贴纸槽（含刮痕/位置/缩放/旋转）与挂件（Charm）。
- **CT / T 双阵营兼容**：自动兼容 `weapon_team = 0`（旧通用记录）与 `2`（T）/ `3`（CT）记录，写入与删除时自动拆分保护另一阵营，支持一键复制到另一阵营。
- **全本地图片服务**：定时同步 `ByMykel/CSGO-API` 中英文双语目录；核心图片（皮肤/刀/手套/探员/音乐盒/胸章/挂件）后台并发预下载到本地，7000+ 贴纸默认首次访问时由服务端代理拉取并永久落盘（亦支持一键全量预下载），浏览器绝不访问第三方图床。
- **内置管理员设置页**：在 `.env` 配置 `ADMIN_ACCOUNT` 与 `ADMIN_PASSWORD`，在登录页输入管理员账号并通过密码验证后即可进入设置页，在线修改/测试 MySQL 配置、定时任务 Cron、代理地址、Steam API Key 及手动触发数据同步。

## 快速开始

1. 复制环境变量模板并修改配置：

```bash
cp .env.example .env
```

2. 安装依赖：

```bash
npm install
```

3. 首次同步 CS2 皮肤目录与核心图片（也可以启动后在管理员设置页点击同步）：

```bash
npm run sync
# 若需同时全量预下载全部贴纸：
npm run sync:all
```

4. 启动服务：

```bash
npm start
```

访问 `http://localhost:3000`。

## Docker 部署

```bash
cp .env.example .env
docker compose up -d --build
```
