# V6 全库试用与评测

当前索引覆盖 169 篇笔记和 1,085 个段落。构建时核对段落在原始 V5 文档中的位置，检查全部非空白字符均被覆盖。原始 wiki、笔记副本和原 V5 镜像保持不变。

## 快速试用

以下命令均从仓库根目录执行。需要 Node.js、已安装的项目依赖和已构建的 `@knolo/core`。

```bash
node reading-knowledge/v6-library/build.mjs
node reading-knowledge/v6-library/query.mjs "王兴的方法论"
```

构建结果保存在 `reading-knowledge/v6-library/generated/`。目录由脚本生成，未提交到 Git。首次使用或原始数据变化后需要重新构建。若提示缺少 `@knolo/core` 的构建产物，先执行 `npm run build --workspace @knolo/core`。

### 命令行

默认使用关键词检索，无需模型。每条结果包含文档路径、行号和原文。

```bash
node reading-knowledge/v6-library/query.mjs "亚马逊的组织管理"
node reading-knowledge/v6-library/links.mjs "王兴"
```

语义和混合检索需要本机 Ollama 运行，且安装与索引匹配的 `bge-m3:latest`。模型不匹配时查询会报错，需重新生成语义索引。

```bash
node reading-knowledge/v6-library/query.mjs --semantic "王兴的方法论"
node reading-knowledge/v6-library/query.mjs --hybrid "王兴如何看待产品的用户价值"
node reading-knowledge/v6-library/query.mjs --hybrid --json "亚马逊的组织管理"
```

`--json` 同时输出段落位置、KAR 计划和 Cortex 回放记录，适合进一步查看。

### 网页

```bash
npm --prefix reading-knowledge/web-wasm run dev
```

访问 [V6 全库查询](http://127.0.0.1:5173/v6-library.html)，选择检索方式并输入问题。若 5173 已被占用，使用终端显示的地址。网页语义和混合查询也需要本机 Ollama。全库查询接口由开发服务提供，静态预览无法执行查询。

## 评测

先构建索引，再运行测试和离线检索评测。

```bash
node reading-knowledge/v6-library/build.mjs
node --test reading-knowledge/v6-library/library.test.mjs reading-knowledge/v6-pilot/pilot.test.mjs reading-knowledge/evaluation/tests/*.test.mjs
node reading-knowledge/v6-library/evaluate.mjs
```

测试检查全库段落原文位置、分片图、显式链接和查询回放。离线评测复用已有题集及查询向量，无需调用 Ollama。评测会更新 [REPORT.md](REPORT.md)、`generated/evaluation.json` 和网页报告。

- [网页评测报告](http://127.0.0.1:5173/v6-library-report.html) 展示测试集指标和逐题检索结果。
- 测试集共 37 题，其中 34 题有标注答案。召回指标只计算有答案的题目。
- 证据召回@5 检查前五个段落是否包含标注引文。文档召回、MRR 和 nDCG 按文档去重计算。
- 每篇文档最多展示两个段落，高度重叠的段落会被过滤。P95 时延随运行环境变化。

这些指标衡量检索排序。事实正确性、观点支持关系和拒答质量需要单独标注与评测。

## 证据与来源

每个文档分片包含 V5 镜像和 KAR 图。自动生成的 `contains` 关系表示文档包含某段原文。查询按文档建立计划，核验选中段落的归属。Cortex 返回抽取式引用和回放记录。原文中的显式 wiki 链接另存为跨文档引用索引，无法唯一定位的链接保留在 `unresolved` 列表。

人工整理的支持、限定等观点关系见 [V6 证据试点](../v6-pilot/README.md)。可运行 `node reading-knowledge/v6-pilot/run.mjs` 查看四个计划的结果。全库归属核验不判断段落是否支持某个观点。

## 更新与排查

1. 笔记变化后，按 [读书知识库说明](../README.md) 更新 V5 镜像和语义索引。
2. 运行 `node reading-knowledge/v6-library/build.mjs` 重建全库索引。
3. 运行测试和评测，检查来源与指标变化。

若提示索引过期，重新构建全库索引。若语义查询无法连接模型，检查 Ollama 是否运行及模型是否已安装。关键词查询可继续使用。
