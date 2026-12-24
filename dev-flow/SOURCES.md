# dev-flow 借鉴来源与维护验收

> 维护用文档，不随 skill 调用加载。

## 借鉴来源（版本基准）

本 skill 对以下仓库为**思想借鉴，无代码依赖**，上游升级不要求同步；仅当上游方法论大改版时（如粒度定义 / 验证规则 / 调查流程重构），人工看 release notes 决定是否吸收，核对后更新此处版本号（括号内为版本发布日或所核对主干的提交日）：

- [obra/superpowers](https://github.com/obra/superpowers) `v7.1.0`（2026-12-12）：writing-plans 的「写给没见过代码库的工程师」、任务粒度与交付前自检（G3/G4）；systematic-debugging 的根因铁律、调查阶段、组件边界取证、正常样本对照、假设验证纪律与在源头修（B1/B2）；verification-before-completion 的验证铁律与借口对照表（G5/B3）；brainstorming 的回放确认、澄清纪律、动态升档与小改动轻路径（G1/G4）；executing-plans 的主会话内联逐任务执行与最终整体审查、subagent-driven-development 的批处理与进度续接思路（G4/G6）
- [github/spec-kit](https://github.com/github/spec-kit) `v1.5.1`（2026-12-15）：spec 的用户故事 + EARS 验收标准结构与稳定编号追溯（G2/G3/G5）；bug 三步 assess→fix→test 模型（B1-B3）；clarify 的问题预算、回写不留矛盾与模糊词量化（G1/G2）；converge 的完成声明非证据与四类差距（G5）；任务依赖与分阶段实现思路（G4，不引入其 `[P]` 或 Workflow fan-out 并行实现）
- [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) `0.6.19`（2026-12-03）：任务完成标准要求运行时验证过而非仅编译通过（G4）；修 bug 流程的保留现场与防复发（B1/B3）；为了通过而降标的五种动作（G5/G6）
- [Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec) `2.4.1`（2026-12-12）：测试与文档随任务落地、不攒到最后（G4）；Explore 可选、Propose 可直达以及由 Schema / 依赖声明产物的思路（G1-G3 按场景裁剪）；验证有检查被跳过时不得宣称就绪（G5）；增量规格（ADDED / MODIFIED / REMOVED；`RENAMED` 为本 Skill 补充）与归档合并思路（G2 变化表达 / G5 回归范围）
- [open-gsd/gsd-core](https://github.com/open-gsd/gsd-core) `1.25.0`（2026-12-12）：验证报告模板、多种结论状态、需人工验证清单与验证债跟踪（G5）；停滞计划与已完成区分（G4）
- [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) 主干 `466d382`（2026-12-13）：按计划状态续做（入口）；实质性修复后再审一轮与停止条件（G6）；收尾复盘（G6）
- [MageByte-Zero/spec-superflow](https://github.com/MageByte-Zero/spec-superflow) `2.1.0`（2026-10-26）：完成的定义是保存可核对的结果、带已知问题交付须用户确认（G4/G5）
- [gmickel/flow-next](https://github.com/gmickel/flow-next) `9.20.3`（2026-12-12）：跳过的阶段必须带原因（G5）；修复后只复审一次（G6）；缺陷验证覆盖走到同一段坏代码的邻近情形（B3）
- [GanyuanRan/Aegis](https://github.com/GanyuanRan/Aegis) `2.17.0`（2026-12-07）：完成验证独立于 TDD 开关（G4）；同类排查（B3）；完成时回写决策与规范（G6）；续做时旧声称被证伪须点名说明（G4/G5）；子 agent 显式要求全新上下文（子 agent 规则 / G6）
- [AmazingAng/old-coder](https://github.com/AmazingAng/old-coder) 主干 `3b4e20a`（2026-11-24）：未跑的检查须分类标注且跳过不得记通过、不削弱验证（G5）

## 2.1 上游机制边界（避免归因夸大）

- **Superpowers**：`executing-plans` 是主会话逐任务内联执行并最终整体审查；任务级子 Agent 与 `batching.md` 属于 `subagent-driven-development` 路线，后者只针对非常小、同形、独立的重复修改。本 Skill 的 Inline 路线不照搬任务级 Implementer / Reviewer；把批次扩展到同类型 CRUD 等业务任务属于本 Skill 的设计扩展，不宣称上游已验证该效果。
- **OpenSpec**：默认 Quick Path 中 Explore 可选、可直接 Propose，但默认 spec-driven Schema 仍会创建 Proposal、Specs、Design、Tasks 等产物，也支持用 Schema 与工作流依赖定义产物。本 Skill 吸收可选择入口、依赖声明和按场景裁剪的思想，不宣称 OpenSpec 默认完全按需。
- **GitHub Spec Kit**：Tasks 支持 `[P]` 并行标记，Implement 可按依赖执行并行任务，另有 Workflow fan-out / fan-in。上游并行机制不能作为多 Agent 提效的实证，本 Skill 不引入这些并行展开机制，只吸收任务依赖、阶段组织和一致性分析思路。

## 维护验收（含 Token 成本）

改 dev-flow 后，除功能一致性外逐项过：

- [ ] `SKILL.md` 是否变长：常驻只留入口、阶段顺序、关键约束与模板引用，新细则优先进对应阶段模板
- [ ] 是否有重复规则：同一规则只写一处，其他位置引用
- [ ] 是否存在不必要的模板加载：进入哪一关读哪关的模板
- [ ] 是否要求输出不必要的长报告：文档间引用而非复述，证据用 E/S 引用，结果只留可判定摘要
- [ ] 简单任务是否仍能走轻量路径：小改动、小 bug、普通 CRUD 不被额外检查拖重
- [ ] 广域调查是否先落盘再回摘要；完整性调查是否有覆盖台账和关系类型覆盖表；未查项是否标未知而不是默认通过
- [ ] research 报告是否本地保存、脱敏、不进 Git、不可变、manifest 可复现、命名不依赖任务注册、不成为第二套权威记录；清理不破坏权威记录
- [ ] G6 是否先判风险再判规模；审查前是否固定代码快照；修复后是否按语义范围复审
- [ ] G4 是否记录 BASE_SHA 和初始工作区；G5/G6 是否覆盖 tracked / untracked / ignored / submodule
- [ ] 试点是否记录累计返回量、重复阅读、Agent 调用和质量结果；工具调用次数只作诊断，不作优化目标
- [ ] B1 关键证据是否按因果链保留；G4 修改前是否读完整相关函数和类级上下文
- [ ] 摘要是否 ≤200 行 / 8KB；是否优先重查 / 聚合而非翻页；已处理候选是否重复阅读
- [ ] G6 是否先检查 `/code-review` 能力、不默认全仓、发现 G5 缺口是否回流
- [ ] 是否不强制 compact、压缩后是否回读权威记录、不重复建设 G4 持久化
- [ ] 是否引入了通用 AST / 调用图平台、研究报告服务、动态预算引擎、多 Reviewer 编排器或强制 compact；如有，删除
- [ ] 完整性调查是否避免 `-m` 等截断；工具限制 / 输出截断 / 扫描失败是否记录未覆盖
- [ ] G4 基线是否按 clean / 可区分 / 混合三档归因；G6 快照是否覆盖 ignored / submodule / spec-design，Reviewer 是否只读
- [ ] research 报告是否默认仓库外；权威记录是否不写本机绝对路径、换设备仍可续做
- [ ] 广域输出是否用 `Out-File -Encoding utf8` / 重定向落盘（不用 `Tee-Object`）；落盘前是否脱敏；B1 是否完整保留日志并按因果链提取

