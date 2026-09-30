# 中文 Singles 对战资料站

面向 Pokémon Showdown 6v6 单打玩家的中文优先资料工具。已接入 Smogon 2026-08 Gen 9 OU 1695+ 真实快照，共 291 只宝可梦；另保留明确标记的五只宝可梦演示快照。

## 本地运行

需要 Node.js 24，无需安装依赖。在项目根目录执行：

```powershell
node scripts/serve.mjs
```

浏览器打开 http://127.0.0.1:5173 。停止服务按 Ctrl+C。

```powershell
node --test
```

## 已实现

- 中文、英文、全拼、带空格拼音、首字母搜索；土地云别名。
- 使用率列表、按宝可梦加载详情、移动端布局。
- 根据 manifest 的可用数据选择月份、规则和 rating cutoff；无数据组合明确提示。
- 招式、道具、特性、性格与 EV、太晶、队友、Checks & Counters 的展示结构。
- 本地 Smogon chaos JSON 转换命令及核心测试。

当前真实数据仅覆盖 2026-08 OU 1695；其他规则尚未导入。中文名称仅覆盖演示条目，其他条目以英文检索，拼音由手工种子提供，尚无自动更新、模糊搜索、PWA 离线缓存或完整中文数据库。

## 本地导入真实统计（实验性）

自行下载上游 chaos JSON 后运行：

```powershell
node scripts/import-stats.mjs data/raw/gen9ou-1695.json 2026-08 gen9ou 1695
```

命令不访问网络，会写入 public/stats 并更新 manifest。已通过真实 OU 样本及官方 moveset 文本核对配置比例；其他规则仍需独立验证。Checks & Counters 保留上游 n/p/d，不捏造 KO 与换出比例。未知中文名称回退英文或上游标识。

技术方案见 [docs/TECHNICAL-DESIGN.md](docs/TECHNICAL-DESIGN.md)，阶段计划见 [docs/ROADMAP.md](docs/ROADMAP.md)。
