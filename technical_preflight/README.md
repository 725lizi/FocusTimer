# 模拟器技术预检事件备份

导出日期：2026-12-08
数据性质：**仅供技术预检，不是参与者数据，不得并入预实验或正式研究样本。**

## 文件

- `research_mode_2026-12-08.xml`：从 Pura26 模拟器应用偏好存储直接复制的原始快照，未改写。
- `technical_events_2026-12-08.json`：按应用 `schemaVersion=2` 数据契约解析出的 JSON。
- `technical_events_2026-12-08.csv`：与 JSON 逐字段一致的 CSV。
- `export_events.py`：解析、导出和独立回读校验脚本，仅使用 Python 标准库。
- `backup_verification.json`：事件数量、字段白名单、分类汇总和文件 SHA-256。

## 导出与验证结果

- 来源：Pura26 模拟器，HarmonyOS 7.0.0 / API 26。
- 捕获时研究模式开启，当前实验条件已恢复为 `ai_normal`。
- 共 15 条技术事件，事件 ID 均唯一。
- 条件分布：`ai_normal` 11 条，`fault_fallback` 4 条。
- 来源分布：`timer` 5 条、`none` 5 条、`rule` 4 条、`llm` 1 条。
- JSON 与 CSV 均已重新读取并逐字段核对；固定字段白名单通过。
- 事件不包含笔记标题或正文、报告正文、科目标签、自由文本、API Key、姓名或学号。

注意：`ai_normal` 是实验条件，不等于每次都由模型成功生成；本批正常条件下也存在本地规则结果，应以每条事件的 `source` 字段为准。模拟器时间此前未通过研究清单校准，因此这些时间戳只用于技术排查，不能作为正式研究时间证据。

## 复算

在本目录运行：

```powershell
python export_events.py
```

脚本会断言事件数为 15、当前条件为 `ai_normal`，检查固定字段、枚举和非负整数，重新生成 JSON/CSV，并逐字段回读验证。
