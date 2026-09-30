# 真实数据接入记录

接入日期：2026-09-30。Smogon 官方目录当前最新月份是 2026-08。

- 原始来源：https://www.smogon.com/stats/2026-08/chaos/gen9ou-1695.json
- 核对来源：https://www.smogon.com/stats/2026-08/moveset/gen9ou-1695.txt
- 规则：gen9ou；cutoff：1695；上游对战数：730502；宝可梦条目：291。
- 原始下载保存在 Git 忽略的 data/raw/，生成快照保存在 public/stats/2026-08/gen9ou-1695/。

真实样本纠正了初版设计的克制数组假设。当前 chaos 是 `{n,p,d}` 对象：加权遭遇计数、遭遇结果比例及偏差；不提供独立 KO 与换出计数。页面保留这些原始量，不把它们解释为单挑胜率，也不复现 moveset 的筛选排名。列表按 p 排序，仅供查阅，低样本结果需谨慎理解。

配置使用特性计数之和作分母，赛富豪 Choice Scarf 40.088% 和 Shadow Ball 86.708% 与官方 moveset 一致；usage 为 28.37898%。真实样本的最小子集纳入测试 fixture，以便离线回归。

尚未完成全量中文映射，未映射的招式、道具和特性显示上游紧凑 ID，例如 choicescarf。中文、拼音查询仍只覆盖五个种子宝可梦，英文查询覆盖全部 291 个条目。后续优先接入完整名称与形态词典，再扩展月份、cutoff 和规则。

此记录更新 TECHNICAL-DESIGN.md 中早期的统计字段假设，优先以本记录和真实 fixture 为准。未进行部署、上传或任何线上写入。
