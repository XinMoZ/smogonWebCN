# Champions 与历史按需查询

当前策略（2026-09-30）：Champions 本地保留最近 4 个有数据月份；其他 6v6 单打规则保留最近 1 个已发布月份。同步成功后删除 archive 下超出策略的生成数据与对应源文件缓存；同步失败时不执行清理。清理只接受符合月份/规则命名并经过绝对路径范围验证的归档目录。

Smogon 将 Champions OU/UU 标识为 gen9championsou / gen9championsuu。界面将其归入独立 Champions 系列并默认打开 OU，不修改上游 ID。历史 gen9champoinsou 拼写单独标记，避免混合或重复统计。

manifest.json 只列本地快照；available-snapshots.json 列最近 12 个官方已发布月份的已识别单打组合，作为按需请求白名单。月份展示本地/按需标记，不生成不存在的 cutoff。Champions 当前全部可用月份为 2026-04 至 2026-08，UU 从 2026-07 开始。

GET /api/stats/{month}/{format}-{rating}/index.json 和 details-{0..7}.json 提供同一结构的历史数据。服务只接受已发现的组合，固定请求官方 chaos URL，拒绝重定向，90 秒超时，复用中文与拼音目录及统计转换器。相同请求合并，最多在进程内保存 3 个历史快照，不写入本地归档或原始缓存。重启后缓存消失。浏览器仍按需请求 8 个详情分块。

获取失败保留当前结果并显示失败原因。当前历史选择窗口为最近 12 个已发布月份，不提供更早月份的任意 URL 查询。

验证：17 个单元测试；浏览器默认 Champions OU、UU 切换、不同世代、中文/拼音、移动布局测试；真实 2026-04 Champions OU 1630 历史接口及详情请求。
