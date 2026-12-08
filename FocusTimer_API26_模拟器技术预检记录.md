# FocusTimer API 26 模拟器技术预检记录

日期：2026-12-07
性质：开发过程中的技术预检，不是实际参与者预实验，也不是真机触屏验收。

## 1. 本次验证对象

- 设备：Pura26 模拟器
- 系统：HarmonyOS 7.0.0 / API 26
- 应用：FocusTimer 1.0.0 调试版
- 安装包：`FocusTimer_API26_pilot.hap`
- 文件大小：1656393 字节
- SHA-256：`AF515003CAFB4BC0DCE46428C9AA372076385F16954ADA1027D94B952C7AC1D7`

导出副本与已安装、已实测的构建产物 `entry/build/default/outputs/default/entry-default-signed.hap` 的 SHA-256 完全一致。

## 2. 功能预检结果

| 项目 | 实测结果 | 证据口径 |
|---|---|---|
| 真实 5 分钟计时 | 通过 | 自然跑满后出现完成提示；今日、本周、总计均为 1 次、5 分钟 |
| AI 周报设置入口 | 通过 | 修复标题区溢出和多个弹层绑定互相干扰后，按钮完整显示，首次有效点击可打开设置 |
| DeepSeek 密钥保存 | 通过 | 由使用者自行申请、粘贴和保存；未把 Key 交给助手或写入记录 |
| 正常 AI 周报 | 通过 | 正文正常返回，来源显示“AI 周报”，无失败或降级提示 |
| 正常 AI 复盘脑图 | 通过 | 页面明确显示由 AI 生成，根节点、分支和连线正常 |
| 知识库重建 | 通过 | Regression Note、导数复习、英语学习共 3 篇笔记，成功收录为 3 段 |
| 知识库引用问答 | 通过 | 提问错题集中点与复习下一步，回答“链式法则、结合例题复习”，带 `[材料2]` 和来源标签；日志为 `grounded, used=3` |
| 故障透明降级 | 通过 | 选择 `fault_fallback` 后生成周报，页面明确显示“模拟 AI 故障，未发起模型请求，已透明使用本地规则生成” |
| 匿名技术事件 | 通过 | 故障周报前为 13 条，生成后重新打开研究模式为 15 条；均为技术事件 |
| 条件恢复 | 通过 | 验证结束后已切回 `ai_normal`，研究模式保持开启 |

知识库问答日志记录：3 段材料参与作答，首字约 461 ms，总耗时约 612 ms。该结果只证明本次固定小语料下能检索、作答和显示引用，不代表更严格的相关性排序验收已经完成。

## 3. 知识库故障根因与处理

最初保存向量化 Key 后，重建仍显示 0 段。为避免反复盲试，增加了不记录 Key 的脱敏诊断日志，取得硅基流动服务端原文：

- HTTP 402
- `Sorry, your account balance is insufficient`

这证明请求已经到达服务端，直接原因是账户余额不足，不是普通断网，也不是 Key 没有保存。使用者自行处理余额后，同一重建流程一次成功；助手没有代充值或代购买。

保留的诊断只包含错误类型、HTTP 状态和最多 300 字符的错误响应，不输出 API Key。

## 4. 完整单元测试

执行命令：

```powershell
hvigorw.bat test -p module=entry --no-daemon
```

结果文件：`entry/.test/default/intermediates/test/coverage_data/test_result.txt`。

独立逐行统计：

- Success：259
- 其他结果：0
- 总计：259
- 构建：`BUILD SUCCESSFUL`

完整控制台记录：`FocusTimer_API26_pilot_单元测试.log`。

测试仍有 25 条“函数可能抛异常”的 ArkTS 静态警告，以及 `module_desc` 资源重名警告。相同警告在本次修复前的成功构建中已存在，本次没有新增测试失败；这些警告未被宣称已经消除。

## 5. 本次源码修改范围

本次预检涉及的源码修改有：

- `entry/src/main/ets/pages/Statistics.ets`：周报按钮布局与 AI 设置弹层绑定修复。
- `entry/src/main/ets/pages/KnowledgeBase.ets`：知识库失败的脱敏诊断日志。
- `entry/src/main/ets/services/rag/EmbeddingClient.ets`：非 200 响应的截断诊断信息。

`git diff --check` 通过。提交采用个人分支 + PR；合并前保留分支。

### Git 与 PR 远程状态（2026-12-08 核验）

- 个人分支：`feature/api26-preflight-fixes`，已跟踪远端同名分支。
- 远端 PR 头部提交：`29ed30e32485c3c42b581a278d72df1ea15c7d65`。
- 本地另有文档提交尚未推送；因本机网络先出现 TLS 异常、随后 DNS 无法解析 `github.com`，重试一次后仍未推送成功。远端 PR 当前头部仍为 `29ed30e`，不能把本地文档提交写成已进入 PR。
- PR：[#4](https://github.com/725lizi/FocusTimer/pull/4)，标题 `fix: stabilize API26 preflight flows`，状态 open，基点为 `main`。
- GitHub 校验状态：`clean`；当前尚未合并。
- PR 统计：12 个文件，新增 701 行，删除 13 行（仅统计远端已推送的 `29ed30e`）。
- HAP、旧压缩包和 `user_research_v1/` 未纳入提交。

## 6. 明确边界与遗留项

- 当前没有 2–3 人真实预实验数据，不能据此计算任务完成率、SUS、NASA-TLX、SEQ 或信任提升。
- 模拟器鼠标操作不能替代真机触屏验收；正式材料应把这一点列为研究限制。
- 当前验证不包含完整 25 分钟设备回归，也不证明所有华为手机兼容。
- 研究事件已于 2026-12-08 独立备份到 `technical_preflight/`，包含原始 XML、JSON、CSV 和校验报告。
- 当前 15 条事件混合了多轮技术预检，不能直接作为正式研究数据集。
- 模拟器显示日期曾与电脑日期不一致，正式研究前需要校准设备时间并核对匿名事件时间戳。
- 源码 PR 与飞书工作台的最终状态以 GitHub PR #4 和最新工作台回读为准；本记录只保存技术预检口径。
