# E-DIOT 汇报页 · 讲稿与数据口径（2026-12-07 版）

> 对应文件：`apps/web/public/showcase.html`（在线） / `docs/e-diot-showcase.html`（离线单文件）
> 12 页，固定 1920×1080。本文件给讲的人用：每页说什么、数字从哪来、被追问时怎么答。

## 一、5 分钟讲法（每页 15–60 秒）

| 页 | 标题 | 一句话讲法 |
| --- | --- | --- |
| 01 | 记一笔账，一句话就够了 | 我们做的是「说一句就记完」的记账助手，不是又一个表单。 |
| 02 | 记账难，不在记账本身 | 三个卡点：记不进去、记了没用、不敢用。后面每一页都在解其中一个。 |
| 03 | 一句话，走完一条流水线 | 指着图讲：解析 → 写账 → 算预算 → 生成 → 回话；下面一行是同一句话在每一步的真实数据。 |
| 04 | 记完，才开始算 | 预算到 50/80/100% 才提醒；到点、超支、3 天没记会主动出现。 |
| 05 | 记住，但不乱记 | 记忆先待确认，确认才进 prompt；最多 8 条 / 1200 字；能查依据、能改、能删。举「美式少糖」的例子。 |
| 06 | 三种交互，同一个 Agent | 打字、听它说、主动消息；数字人页现在能出声、能对口型，但输入还是打字。 |
| 07 | 不是设计稿 | 三张真机截图，现场可打开。 |
| 08 | 四道闸 | 校验、整数分、可改可删、依赖降级——四件事写在流程里，不在提示词里。 |
| 09 | 一条主链路，四层各管一段 | 只讲架构图：端 → 接入 → 编排 → 能力与数据；实线主链路，虚线旁路。 |
| 10 | 三个卡点，四个答案 | 四个亮点分别对应 P1/P2/P3（语音是加分项）；右边六边形是同一套功能清单的自评。 |
| 11 | 三周，从能跑到能讲 | 五个时间点 + 三条经验；结尾落到「按契约测」。 |
| 12 | 现在，试一句话 | 打开地址，说「今天午饭 38」。 |

## 二、六边形（雷达图）的口径

**先说明：这不是用户调研数据，是团队按当前版本功能清单做的能力自评。**
图上每个轴 0–5 分，0 = 不支持，3 = 部分支持/需要额外步骤，5 = 当前版本可完整演示。
答辩时如果被问「数据哪来的」，答案就是这张表，而不是「我们估的」。

| 轴 | 5 分长什么样 | E-DIOT | 传统记账 App | 通用 AI 助手 | 本项目依据 |
| --- | --- | --- | --- | --- | --- |
| 记录成本（越高越省事） | 一句话完成，不用选分类/填表 | 5 | 2（6–8 步表单） | 3（能聊，但不落账本） | `/api/v1/chat` + `parseIntent` |
| 账本结构 | 分类 / 流水 / 总览 / 预算齐全 | 4 | 5（成熟产品） | 1（聊完即散） | 7 个 Tab：对话、总览、预算、账单、记忆、我的、数字人 |
| 预算联动 | 记账即算 + 50/80/100 阈值 + 主动消息 | 5 | 3（有预算页，需自己看） | 1（无账本） | `budget-reminder.ts`、`proactive.ts` |
| 主动提醒 | 定时 + 事件 + 频控 + 免打扰 + 反馈 | 4（仅站内，无系统推送） | 2（有推送，通常不可控） | 1 | `proactive.ts`：60s tick、low/medium/high、quiet hours |
| 记忆可控 | 类型/来源/依据/确认/改/删/注入上限 | 5 | 1 | 3（有记忆，依据弱） | `memories` 表 + `/api/v1/memories` 6 个接口 |
| 语音与形象 | 语音输入 + 输出 + 形象 | 4（有 TTS + Live2D，无语音输入） | 1 | 2（有语音，无形象） | `/api/v1/tts` + `Live2DStage` |

> 如果导师坚持要「客观数据」，两个替代方案：
> 1. 把雷达换成**功能矩阵**（● 完整 / ◐ 部分 / ○ 无），一行一行对，零主观分；
> 2. 做一次**小样本意图解析评测**（比如 20 句人工标注，报「18/20 正确」），并在页脚写清样本量与标注人。
> 这两条都比「拍脑袋 1–5 分」硬，但工作量更大；当前版本先用「自评 + 口径」保证可解释。

## 三、旧稿里与代码不一致的说法（已在新版改掉）

| 旧说法 | 实际行为 | 代码位置 |
| --- | --- | --- |
| 「不合法就重问」 | 没有重试；`JSON.parse` + zod 失败 → 兜底「没听懂，请再说一遍」，不写库 | `packages/agent/src/llm/intent.ts`、`nodes.ts` |
| 「5xx 自动重试」 | 没有重试；60s 超时，失败走固定兜底文案 | `packages/agent/src/llm/client.ts` |
| 「日期从原话里抽」 | intent 结构里没有日期；落库时间用当前时间 | `nodes.ts` `writeTransactionNode` |
| 「6 类意图」 | 5 类：add_transaction / query_budget / query_transactions / set_category_budget / chat | `INTENT_SYSTEM_PROMPT` |
| 「27 个接口」 | 28 个 `/api/v1` 路由 | `apps/api/src/routes/*.ts` |
| 「数字人是原型」 | 已接 TTS + Live2D 口型；仍是**语音输出**，没有语音输入 | `AvatarPage.tsx`、`routes/tts.ts` |
| 「记忆能查到哪笔账/哪句话」 | 依据接口支持 conversation/transaction/manual 三种来源；当前 UI 新增的是 manual | `routes/memories.ts`、`MemoryPage.tsx` |

## 四、页面上每个数字的出处

- **7 个 Tab**：`apps/web/src/tabs.ts`（chat / avatar / dashboard / budget / transactions / memory / profile）。
- **28 个接口**：`apps/api/src/routes/` 下 auth 3、budget 2、chat 10、memories 6、tts 1、users 6。
- **8 张表**：`packages/db/migrations/`（users、transactions、budgets、chat_sessions、chat_messages、user_settings、memories、proactive_events）。
- **25 个测试文件 / 218 个用例**：`*.test.ts` 计数（不含 `dist`）。
- **6 个节点**：`packages/agent/src/nodes.ts`（parse / writeTransaction / checkBudget / writeBudget / generateResponse / advice）。
- **50 / 80 / 100%**：`packages/agent/src/budget-reminder.ts` `BUDGET_THRESHOLDS`。
- **最多 8 条 / 1200 字**：`apps/api/src/routes/chat.ts`（slice 0..8）、`packages/agent/src/memory.ts`（maxChars=1200）。
- **60s tick / 频控 / 免打扰**：`apps/api/src/services/proactive.ts`。
- **MCP 6 个工具**：`apps/mcp/src/server.ts` `registerTool` 计数。
- **TTS**：`apps/api/src/routes/tts.ts`（sherpa-onnx + MeloTTS，失败 503 → 前端回退浏览器语音）。
- **Live2D 口型**：`apps/web/src/pages/AvatarPage.tsx`（AnalyserNode 音量 → `levelRef` → Live2DStage）。

## 五、还需要补的两件事

1. **团队分工/姓名**：结尾页目前只有「E-DIOT 智账 · 2026.12」。会议里说要在文档里直接列成员分工，
   建议补一行：`前端与交互：XXX / Agent 与数据：XXX / 数字人与语音：XXX / 汇报与文档：XXX`。
2. **LIVE2D 状态**：当前仓库里数字人已能跑（截图来自本机）；如果现场用另一台机器，先确认模型与 TTS 路径，
   并准备「TTS 失败 → 浏览器语音 / Live2D 失败 → 静态形象」的兜底演示。
