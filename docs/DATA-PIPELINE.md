# 全量月份、本地化与同步

> 当前范围已调整为 Champions 本地 4 个月、其他规则本地 1 个月，历史按需获取。以下较早的全量 12 个月记录保留为实施历史，当前行为以 [Champions 与历史查询](CHAMPIONS-HISTORY.md) 为准。

用户确认范围为最近 12 个已发布月份，当前是 2025-09 至 2026-08。月份、分级和 cutoff 从 Smogon chaos 目录发现，不猜测哪些组合存在。使用 Showdown 官方 formats 配置识别单打和队伍数量，并保留已知历史单打规则补充表；排除双打、VGC、BSS、1v1、2v2、自由混战和特殊非 6v6 规则。

## 名称 API

来源为 `https://graphql.pokeapi.co/v1beta2`，使用只读 GraphQL 查询获取英文（language_id=9）和简体中文（12）的物种、形态、招式、道具、特性、性格、属性。来源配置：`https://play.pokemonshowdown.com/data/pokedex.json` 和 `https://raw.githubusercontent.com/smogon/pokemon-showdown/master/config/formats.ts`。

物种以图鉴编号关联；形态保持 Showdown 独立 ID。形态中文优先采用 API pokemon_name/form name；API 未收录的后缀用版本控制内的 `scripts/form-labels.json` 补充。没有 API 名称的 CAP、自创或特殊内容不编造官方中文。生成的 `localization-report.json` 记录覆盖数量和残余缺失。

使用固定版本 pinyin-pro，在同步阶段生成全拼和首字母。形态同时包含基础物种中文及拼音别名。宝可梦、招式、道具和特性均可用统一搜索；性格与属性用于详情翻译。

## 命令

安装 package.json 中锁定的依赖后，在项目根目录执行：

```powershell
node scripts/sync-names.mjs
node scripts/sync-stats.mjs --discover-only
node scripts/sync-stats.mjs
node --test
```

网络响应缓存到 Git 忽略目录 `data/raw/cache/`。同一个 URL/查询只下载一次；同步有三个请求重试、四个并发任务。原始文件规则与 cutoff 必须匹配目录。单个快照失败时仍继续其他任务，报告保留错误，返回失败退出码，重新运行可继续同步。

统计配置的本地化用实体类型和 ID 组成联合键，避免不同词典里的同名 ID 覆盖。同时关联英文名称的规范化 ID，以处理 API 的 Z 晶石 held/bag 区分以及 Stick/Leek 命名差异；重复 API ID 优先保留有中文的条目。觉醒力量属性变体从 API 招式名和属性名组合。旧月份克制字段是 `[n,p,d]`，新月份是 `{n,p,d}`，统一转换为加权遭遇、结果比例、偏差；都不能解释为单挑胜率或 KO/换出的分项。

零加权条目不参加除法，跳过并记录原因。除此之外结构异常不会静默修复为错误统计。

第一、二世代没有性格和特性。界面将 noability 显示为“无特性”，移除 spread 中上游占位性格，只显示 Showdown 表示的努力值。部分第二世代旧道具及 CAP 自创内容在 API 中未提供中文，保留英文并列入缺失报告。

特殊规则及非标准上游字段中存在跨类别标识，例如特性槽位里的招式 ID。界面优先匹配所属槽位词典；没有同类项时可查其他 API 词典，并明确标注“招式/道具/特性标识”。不重新归类上游统计，也不据此断言该配置在普通规则中合法。verification-report 的缺失项按原始槽位记录，因此也包含这些可在其他词典翻译的标识。

## 大规模存储与运行

每个快照含 index.json 和八个 gzip 压缩的详情块；按 Showdown ID 的稳定散列选择块。前端只先加载索引，然后按需请求详情块，最多缓存八块。开发服务器把 `details-N.json` 映射到本地 `.json.gz` 并返回 Content-Encoding:gzip。部署到静态托管时需要同等内容编码配置，不能直接宣称当前文件可在任意托管上运行。

大量生成快照位于 `public/stats/archive/`，已经加入 Git 忽略；真实数据仍完整保存在本地。源码、锁文件、词典、manifest、同步报告及少量真实测试 fixture 纳入 commit。克隆仓库后须运行同步恢复归档数据。本地备份应包含忽略的 archive 与缓存目录。

页面的月份、分级、cutoff 级联筛选，保留可用的旧选择，否则自动选择该规则存在的 cutoff；不提供空组合。详情先显示八项，其余可展开，没有丢弃尾部数据。
