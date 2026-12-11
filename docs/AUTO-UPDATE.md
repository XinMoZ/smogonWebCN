# 自动更新、规则解释与配队数据

## 服务更新

运行 node scripts/serve.mjs 或 pnpm dev 后，先绑定本地端口供用户浏览现有数据，再立即启动后台同步。持续运行每 24 小时检查一次；重启服务始终立即检查。使用 Node 进程内计时器，无需安装系统定时任务，服务关闭后不检查。

更新器启动 sync-stats.mjs 子进程，同一更新器不重叠运行。检查 Smogon 根目录、最近两个月 chaos 目录和 Showdown 当前规则定义；目录窗口仍为最近 12 个已发布月份。已转换快照复用，新增快照按当前保留策略下载。每次实际请求的 URL 写入服务日志。自动检查不更改远端。

同步完整成功后才移除超出策略的旧目录项及归档；存在失败时保留旧快照并继续提供服务。manifest 与目录 JSON 使用临时文件加 rename 发布。更新失败会记录原因，下一次检查重试；启动失败/断网不会阻止浏览现有数据。不提供多服务实例或手动同步与服务同步并发运行保证，请在单个项目目录只运行一个同步器。

GET /api/update-status 返回 running、lastStartedAt、lastFinishedAt、lastSuccessAt、error、nextCheckAt；成功时间持久化至被 Git 忽略的 public/data/update-status.json。页面每 15 秒读取状态；更新完成后刷新页面加载新目录，避免打断正在进行的搜索。

## 9350 世代修复

旧代码用 /^gen\d+/ 读取上游 ID，将 gen9350cup 的 9 和规则名 350 误连为 9350。当前支持第 1–9 世代，改为读取一位世代数字；350 Cup 归入第 9 世代。Champions 仍独立分组。350 Cup 中种族值总和不超过 350 的宝可梦各项种族值翻倍，另有独立禁用表。规则旁展示解释，并在站内提供帮助说明。

来源：https://github.com/smogon/pokemon-showdown/blob/master/config/formats.ts ，条目 [Gen 9] 350 Cup。

## 热门配队能力核实

当前接入的 Smogon chaos 是按宝可梦聚合的月度统计，包含 Moves、Items、Abilities、Spreads、Teammates 等，没有完整六只队伍的共同出场次数或配队榜单。PokéAPI 用于名称本地化，也不提供对战配队使用率。不能由独立队友频率还原真实整队。本站继续提供单只热门配置和常见队友作为配队参考，并明确说明未提供热门完整配队。

Showdown 官方 WEB-API.md 公开回放检索和天梯 API。回放列表可按规则搜索，但没有承诺返回热门完整六人队伍；自组队的 inputlog 也非公开 API，单场已展示信息不能保证完整配置。此次不新增虚构整队排行或未经授权的第三方数据源。未来如确定额外可信的样例队伍数据源，可单独引入，并标记为样例队伍而非使用率排行榜。

来源：https://www.smogon.com/stats/ 与 https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md 。

## 验证

更新器使用可注入计时器和同步任务测试启动检查、24 小时检查、任务去重、失败后重试及保留上次成功时间，无需等待真实一天。规则分组测试覆盖 gen9350cup 与新 Champions 标签；浏览器检查自动状态、帮助内容、默认规则、独立搜索和跨世代统计。

## 效果词典同步

更新任务在统计同步成功后执行 sync-effects.mjs，按相同每日周期刷新效果说明；任一阶段失败均报告错误，下次检查重试。效果目录一次构建完整后以临时文件加 rename 发布，失败保留已有文件。

public/data/effects.json 独立保存招式、道具、特性效果，以类别和 ID 为键。PokéAPI GraphQL 批量获取中英文 flavor_text 与版本标签，优先选择有实际效果的中文说明；已移除招式的“无法使用”占位文本回退到旧版有效描述。招式排除 Legends 的实时战斗文本，避免将隐形岩等机制不同的说明用于回合制词典。道具若仅在 Legends 收录，允许保留并明确标记版本。

Showdown data/text 的英文 desc 补充对战详解，仅解析数据字符串，绝不执行下载的 TypeScript。PokéAPI 英文详细效果补足 Shadow 等特殊招式。moves.json 提供招式参数；参数与词典说明均不自动切换到历史世代或 Champions 修改规则，页面明确提醒。中文游戏内说明可能省略数值，可展开英文对战详解查看精确机制。

统计中的招式、道具、特性可点击查看效果并返回原宝可梦；搜索词条只显示名称、效果和参数，pinyin / initials 仍保留于内部索引。上游未收录效果时明确提示，完整缺失清单见 effects-report.json。当前覆盖：954/954 招式、2223/2223 道具、315/374 特性；中文效果分别为 929、2176、307 条，余下可用英文说明回退。
