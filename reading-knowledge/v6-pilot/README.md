# V6 证据试点

本试点从现有 V5 镜像的《产品思维》提取三个原文段落。完整 V5 镜像、笔记副本和原始 wiki 均不由试点写入。生成的小型镜像仍采用 V5 格式，V6 的 KAR 和 Cortex 在其上运行。

## 运行

在仓库根目录执行

```bash
node reading-knowledge/v6-pilot/build.mjs
node reading-knowledge/v6-pilot/run.mjs
node --test reading-knowledge/v6-pilot/pilot.test.mjs
```

运行单个计划

```bash
node reading-knowledge/v6-pilot/run.mjs value
node reading-knowledge/v6-pilot/run.mjs repeat
node reading-knowledge/v6-pilot/run.mjs missing
node reading-knowledge/v6-pilot/run.mjs opposition
```

也可以输入任意问题检索试点段落

```bash
node reading-knowledge/v6-pilot/run.mjs "王兴如何避免重复受挫"
```

未配置的问题仅返回相关段落。需要证据覆盖判断时，在 plans.mjs 中人工配置问题、要求和预期状态。

## 试点内容

| 计划 | 检查内容 | 预期 |
| --- | --- | --- |
| value | 用户价值和易用性的边界 | 满足 |
| repeat | 不贰过的原文依据 | 满足 |
| missing | 是否存在量化实验的证据 | 证据不足 |
| opposition | 是否存在反对有用优先的证据 | 证据不足 |

build.mjs 记录原始镜像根、对象标识和 UTF-16 段落位置，生成 output/knowledge.v5、作者图和编译后的 KAR 图。图中关系和计划由人工整理，需要结合原文复核。根概念仅用作遍历入口，无独立证据绑定，因此编译会提示 CEG_UNBOUND_CONCEPT。

KAR 根据显式要求选择证据。Cortex 使用本地中文二元词组检索和抽取式回答，只引用 KAR 选中的段落。这里没有调用语言模型。回放核验检查记录与镜像、图和检索结果的一致性。事实判断仍需核对原文。

运行全部计划会更新 output/evaluation.json 和 web-wasm/public/v6-report.html。现有网页页脚提供报告入口，也可在开发服务器访问 /v6-report.html。

## 扩展

build.mjs 管理段落选择和图关系。修改后重新构建，检查来源和编译诊断，再更新 plans.mjs 的案例与测试。当前范围为一篇笔记的三个段落和四个计划，尚未覆盖全库，也未测量生成模型的回答质量。
