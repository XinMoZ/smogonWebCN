# 中文 Singles 对战资料站

面向 Pokémon Showdown 6v6 单打玩家的中文优先资料工具。默认查询 Champions 6v6 单打。本地保留 Champions 最近 4 个有数据月份，其他规则最近 1 个已发布月份；最近 12 个月内的其他历史快照可通过本地 API 按需从 Smogon 获取。中文名称来自 PokéAPI。

本地目录随自动更新滚动保留：Champions 最近 4 个有数据月份，其他规则最近 1 个已发布月份。历史月份在选择器中标记「按需获取」，请求结果仅在服务进程内保留最多 3 个快照。

## 本地运行

需要 Node.js 22 或更新版本。浏览已有本地数据无需安装前端依赖，在项目根目录执行：

```powershell
node scripts/serve.mjs
```

浏览器打开 http://127.0.0.1:5173 。停止服务按 Ctrl+C。

```powershell
node --test
```

## 已实现

- 宝可梦、招式、道具和特性的中文、英文、全拼、带空格拼音、首字母搜索；形态基础物种别名。
- 独立宝可梦名称搜索：查询完整词典，不受分级限制；选中后切换月份、规则或分段保留目标，无统计时明确提示。
- 使用率列表、按宝可梦加载详情、移动端布局。
- 根据 manifest 的可用数据选择月份、规则和 rating cutoff；无数据组合明确提示。
- 招式、道具、特性、性格与 EV、太晶、队友、Checks & Counters；保留全量配置，可展开查看。
- 招式、道具和特性词条展示效果，中文优先并注明版本，支持英文详解；招式展示属性、分类、威力、命中、PP 和优先度。统计中的词条名称可点击查看效果。拼音和首字母只用于检索。
- PokéAPI GraphQL 批量中文映射、pinyin-pro 索引、Smogon 批量同步、压缩分块、断点重跑及数据验证。

API 未收录的 CAP 等特殊内容回退英文；完整缺失清单见 public/data/localization-report.json 和验证报告。启动服务会后台检查新记录并刷新效果词典，持续运行每 24 小时检查一次；页面显示更新状态和下次检查时间。尚无模糊搜索或 PWA 离线缓存。

## 批量同步与恢复数据

大量归档数据保存在本地 `public/stats/archive/`，未纳入 Git；克隆或恢复源码后需重新同步。源码、锁文件、中文词典、manifest 和报告均纳入 Git。

先使用 pnpm 安装锁定依赖，再同步：

```powershell
pnpm install --frozen-lockfile
node scripts/sync-names.mjs
node scripts/sync-effects.mjs
node scripts/sync-stats.mjs
node scripts/verify-data.mjs
```

同步读取官方网站，缓存原始响应，可重复执行。检查实际完成数量和错误请查看 public/data/sync-report.json；详细设计见 [docs/DATA-PIPELINE.md](docs/DATA-PIPELINE.md)。服务包含 gzip 响应支持，修改服务代码后需要重启。启动自动更新及配队数据能力说明见 [docs/AUTO-UPDATE.md](docs/AUTO-UPDATE.md)。

## 本地导入真实统计（实验性）

自行下载上游 chaos JSON 后运行：

```powershell
node scripts/import-stats.mjs data/raw/gen9ou-1695.json 2026-08 gen9ou 1695
```

单文件命令不访问网络，会写入 public/stats 并更新 manifest；完整中文配置本地化请优先使用批量同步命令。已通过真实 OU 样本及官方 moveset 文本核对配置比例。Checks & Counters 兼容对象和历史三元数组，保留上游 n/p/d，不捏造 KO 与换出比例。

技术方案见 [docs/TECHNICAL-DESIGN.md](docs/TECHNICAL-DESIGN.md)，阶段计划见 [docs/ROADMAP.md](docs/ROADMAP.md)。
