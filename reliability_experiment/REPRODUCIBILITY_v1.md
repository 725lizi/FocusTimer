<!-- 原始实验材料的负责模型见各文件标注；v1 归档、统一入口与新增独立复核由豆包完成 -->
# FocusTimer3 可复现实验包 v1

## 1. 这个包能回答什么

本包把研究问题、指标、原始数据、复算脚本、派生结果和论文位置连成一条可追溯链路。

- **RQ1：已有可复算证据。** 包括合成故障样本、G0–G3 消融、事实核查、失败日志、两批真实 DeepSeek 接口记录和设备降级记录。
- **RQ2：尚无正式参与者数据。** 不填写任务完成率、耗时、错误动作、SUS、NASA-TLX 或 SEQ 结果。
- **RQ3：只有系统与设备支持证据。** 已验证条件标记、规则来源和匿名事件，但未验证用户理解或信任提升。
- RQ—指标—数据—论文章节的逐项对应见 [rq_evidence_map_v1.md](rq_evidence_map_v1.md)。

**v1 的“完成”指证据已归档且已有数字可复算，不指三个研究问题都已有结果。**

## 2. 一键复现

环境要求：Node.js 18 或更高版本；本次实际验证使用 Node v22.23.2、Windows x64。只使用 Node 内置模块，无需 npm install，无需 API Key。

在仓库根目录的 PowerShell 中运行：

```powershell
cd reliability_experiment
node run_reproducibility_v1.mjs
node build_manifest_v1.mjs
node verify_manifest_v1.mjs
```

第一条命令会：

1. 校验 80 条合成样本；
2. 重跑 G0–G3 消融、事实核查、结构化日志和失败案例库；
3. 独立复算离线结果、20 次真实接口记录、60 次真实接口记录及研究模式快照；
4. 对产生文件的脚本连续运行两次，逐文件比较 SHA-256；
5. 将真实控制台输出保存到 `verification_logs_v1/`，汇总到 `verification_v1.json`。

第二条命令生成 `manifest_v1.json`，记录文件用途、证据类型、字节数和 SHA-256。第三条命令重新计算指纹，检查文件是否缺失或被改动。清单不对自身求哈希，避免循环依赖。

**统一入口不会发起网络请求。** 它不会运行 `deepseek_bench.mjs`、`doubao_bench.mjs`、`live_api_test_doubao.mjs` 或 `live60_rerun.mjs`，也不会读取 API Key。真实接口数字来自已经保存的历史批次，不是复现时重新调用得到的。

## 3. 版本与运行指纹

| 项目 | 当前记录 |
|---|---|
| 应用研究条件基线 | `fa9472d2da1ce14d38e8335e8a8a0bba2397332a` |
| 应用分支来源 | `feature/experiment-conditions` |
| 实验包整理分支 | `feature/reproducible-experiment-v1` |
| Node | v22.23.2 |
| 本次离线验证 | `verification_v1.json`：8/8 步通过，0 失败 |
| 应用单元测试 | `application_test_result_259.txt`：259 运行、259 通过、0 失败、0 错误 |
| 设备验证安装包 | `entry/build/default/outputs/default/entry-default-signed.hap` |
| 安装包 SHA-256 | `7955917443A663B54D829520586307591C1B1175440CB7414CAC6E10B474ED33` |
| 研究模式设备 | Pura26 模拟器，HarmonyOS 7.0.0 / API 26 |
| 历史断网与计时设备记录 | API 24 模拟器，和当前 API 26 研究模式证据分开 |

HAP 是本地构建产物，不纳入 Git；其哈希用于确认本次设备验证安装的是哪一份二进制。应用源码、实验脚本、原始数据和文档哈希见 `manifest_v1.json`。

## 4. 证据分层与本轮复算结果

### A. 人工合成故障实验：只验证离线逻辑

原始输入：`fault_corpus.jsonl`、`summary_fixture.json`。80 条样本由 60 条内容样本和 20 条网络样本组成，不含真实用户数据。

| 指标 | 本轮重跑结果 | 原始数据 / 复算入口 | 派生结果 |
|---|---:|---|---|
| G0 原始可解析 | 39/60（65.0%） | `fault_corpus.jsonl` / `ablation_g0g3.mjs` | `ablation_results.json` |
| G1 裸解析后天然满足软 Schema | 25/60（41.7%） | 同上 | 同上 |
| G2 无规则兜底可用 | 51/60（85.0%） | 同上 | 同上 |
| G2 后软 Schema 全量通过 | 47/60（78.3%） | 同上 | 同上 |
| G3 含规则兜底最终可用 | 60/60（100%） | 同上 | 同上 |
| 规则兜底 | 9/60（15.0%） | 同上 | 同上 |
| 最终树事实声明一致 | 344/344 | `summary_fixture.json` / `fact_check.mjs` | `fact_check_results.json` |
| 结构化日志 | 80 条 | 全部样本 / `run_logging.mjs` | `run_logs.json` |
| 非 direct 失败与取消案例 | 53 条 | 同上 | `failure_cases.json` |

344 条声明包括数字 256、科目 56、方向 32。独立复核还包含反向破坏测试，证明检查器能识别白名单外数字，并非固定输出 100%。

这些比例是人为编排的测试配额，只说明这套用例上的解析、修复和兜底行为，**不能估计真实模型成功率、真实故障率或真实数据分布**。

### B. 20 次真实 API：结构化提示的正常调用批次

原始记录：`deepseek_bench_results.json`；底稿：`bench_fixtures.json`；独立复核：`verify_live_independent.mjs`。

- 时间：2026-11-14；模型：`deepseek-chat`。
- 设计：5 份合成底稿，每份 4 次，共 20 次真实调用。
- 结果：direct 20、repaired 0、fail 0；HTTP 200 为 20 次；来源均为 llm。
- 接口级 p50 = 1362.1 ms，p95 = 1833.7 ms，采用 nearest-rank。
- 模型最终树数字声明一致 196/196。
- 本轮独立复核 10/10 项通过。

耗时口径是“发起请求到收完 SSE”，包含网络与模型生成，不含设备端抽取、规整和渲染。该批次没有触发故障或规则降级，不能用来证明真实故障率。

### C. 60 次真实 API：结构化提示与普通提示对比批次

原始记录：`live60_rerun/live60_raw.jsonl`、`live60_rerun/live60_records.json`；新增独立复核：`verify_live60_independent.mjs`。

- 时间：2026-11-18；模型：`deepseek-chat`。
- 设计：5 份合成底稿 × 2 种提示 × 每种 6 次，共 60 次真实调用。
- 结构化提示 30 次：G0/G1/G2/G3 均为 30/30，direct 30。
- 普通提示 30 次：G0/G1/G2 均为 0/30；最终由本地规则兜底 30 次，G3 为 30/30。
- 总体：G0 30/60、G2 30/60、G3 60/60；direct 30、rule 30。
- 接口级 p50 = 2227.2324999999983 ms，p95 = 3364.2040999999736 ms；报告展示时可按预先约定的精度取整，但原始值保留在 JSON。
- 独立重建的 60 棵最终树均通过硬结构校验；最终树整数数字声明一致 484/484，其中结构化 direct 树 292/292、普通提示的规则树 192/192。
- 原始 JSONL 与完整记录逐条一致；独立 G0–G3 判定、批次配额和 p50/p95 复算共 11/11 项通过。

普通提示没有要求只输出 JSON，因此其 0/30 不能解释为“DeepSeek 总体失败率”。484/484 只覆盖最终展示树的整数数字声明，不等于覆盖全部语义事实；普通提示原始文本被规则树替代，不把原始文本里的派生数字计入最终树。

**20 次和 60 次是不同时间、不同提示设计的批次，不能合并成“80 次统一成功率”，也不覆盖旧的省赛 100 次历史材料。**

### D. 设备与研究模式：系统支持证据

- `device_offline_verification.md` 记录 API 24 模拟器上的真实网络不可达验证：请求失败后显示“本地规则”和降级提示，功能继续可用。本次走的是请求失败后的容错降级，不是 `hasDefaultNet() === false` 的离线快速路径。
- 当前目录没有该记录提到的 `offline_ok.jpeg`、`offline_hint.jpeg`，因此 v1 把它标为**历史文字记录**，不冒充完整图像证据包。
- `device_research_mode_snapshot.xml` 是 Pura26 的匿名系统事件快照：3 条 `ai_normal` 计时事件，2 条 `fault_fallback` 报告事件；完成事件来源为 `rule`。`verify_research_snapshot.mjs` 的 6/6 项检查通过。
- 快照捕获时研究模式仍开启，XML 中的 `enabled=true` 只表示该阶段；它不是后续关闭研究模式状态的证明。
- 匿名事件不含笔记标题或正文、报告正文、科目标签、自由文本、API Key、姓名、学号或设备 ID。
- 上述设备材料证明系统能标记条件与来源，**不含参与者，不支持“用户信任已提升”的结论**。

### E. 历史回归记录的边界

`device_regression_verification.md` 属于早期 API 24 版本，曾记录“自然完成被误标为中断”的缺陷。当前 259 项单测包含自然完成不增加暂停计数的检查，但本任务没有重新跑完整 25 分钟设备回归，所以不能把旧设备记录直接当成当前版本状态，也不能宣称该缺陷已在设备上完成闭环验证。

## 5. 原始数据与派生数据怎么区分

| 类型 | 文件 | 使用规则 |
|---|---|---|
| 原始合成输入 | `fault_corpus.jsonl`、`summary_fixture.json`、`bench_fixtures.json` | 不作为真实用户数据，不用于估计真实分布 |
| 真实 API 原始记录 | `deepseek_bench_results.json` 中的 `rawText`、`live60_rerun/live60_raw.jsonl`、`live60_records.json` | 只描述各自批次；保留原始耗时与响应 |
| 离线派生结果 | `ablation_results.json`、`fact_check_results.json`、`run_logs.json`、`failure_cases.json` 等 | 可由统一入口重新生成，连续两次哈希一致 |
| 独立复核结果 | `verification_v1.json`、`live60_rerun/live60_independent_verification.json`、`device_research_mode_verification.json` | 从原始记录重算，不照抄汇总 |
| 设备系统事件 | `device_research_mode_snapshot.xml` | 只用于系统机制验证，不是用户研究样本 |
| 历史文字记录 | 两份 `device_*_verification.md` | 标明设备版本和缺口，不与本轮新验证混写 |

## 6. 尚未有的证据

- 没有正式参与者的任务完成率、完成时间、错误动作、SUS、NASA-TLX、SEQ、信任或访谈数据。
- 没有可用于显著性检验或效应量计算的用户研究样本。
- 上一项研究条件验证没有使用真实 API Key，也没有重新验证真实在线 AI 正常路径。
- 当前版本没有新的完整计时设备回归；历史中断标记问题不能视为已闭环。
- 预实验只能用于发现流程问题，后续不得混入正式样本。

论文结果章节应为这些内容保留有说明的空缺，不填 0，不编造“无显著差异”，也不把系统测试参与者写成用户研究参与者。

## 7. 后续更新规则

1. 修改原始数据、脚本或文档后，重新运行本页的三条命令。
2. 新真实 API 批次必须新建独立目录，保留原始响应、请求参数、时间和模型名，不覆盖 20 次或 60 次历史批次。
3. 新用户研究数据必须单独登记匿名编号、知情同意、条件、任务和排除原因；预实验与正式样本分开。
4. 任何论文数字都要能回到本包原始文件或复算脚本；若只在旧文档出现、无法复算，则标为未验收，不进入结果表。
