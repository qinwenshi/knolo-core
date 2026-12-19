# 知识库 RAG 评测首轮报告

## 调研结论

BEIR 的排序指标适合衡量检索。RAGAS 和 RAGChecker 将上下文质量、答案依据性与回答质量分开分析。MIRACL 提供多语言人工相关性标注的参考。个人知识库需要自己的问题和证据标注。

## 检索测试

测试集 34 道可回答题、3 道无答案题。下表为可回答题的均值，拒答指标使用开发集选出的阈值。

| 方法 | 证据召回@5 | 文档召回@5 | MRR@5 | nDCG@5 | 拒答平衡准确率 |
|---|---:|---:|---:|---:|---:|
| lexical | 0.794 | 0.868 | 0.723 | 0.736 | 0.716 |
| semantic | 0.735 | 0.794 | 0.674 | 0.686 | 0.941 |
| hybrid | 0.809 | 0.868 | 0.711 | 0.737 | 0.760 |
| app | 0.750 | 0.794 | 0.674 | 0.689 | 0.941 |

混合检索在本轮证据召回上略高于关键词基线。当前网页使用的 app 排序低于关键词基线。样本小且标注尚未人工复核，暂不据此认定某方法普遍更好。app 相对 lexical 的证据召回差值为 -0.044，配对 bootstrap 95% 区间为 [-0.176, 0.059]。

## 生成抽样

使用本机 8B 模型生成并自评 q024、q039、q050。流程成功执行，三题中两题的回答或拒答状态符合标注。无答案题 q050 给出了人物介绍，未拒答。模型评审仍可能给予偏高分数，需要人工检查。此抽样不能代表全量生成质量。

## 局限与后续

标注为初稿，其他未标注的相关文档会被计为不相关。问题和来源存在相关性。开发集仅有三道无答案题，拒答阈值不宜直接用于生产。浏览器 WASM 与评测用的 ONNX CPU 存在数值和时延差异。建议扩充真实问题、人工复核证据、补齐候选标注，再用独立测试集比较混合检索。

## 复跑

    node reading-knowledge/web-wasm/embed-queries.mjs
    node reading-knowledge/evaluation/run.mjs
    node --test reading-knowledge/evaluation/tests/*.test.mjs

完整步骤见 README.md，逐题结果见 reports/retrieval-test.html，生成抽样见 reports/generation-app-test-sample.json。

## 参考

- [BEIR 指标](https://github.com/beir-cellar/beir/wiki/Metrics-available)
- [RAGAS](https://arxiv.org/abs/2309.15217)
- [RAGChecker](https://arxiv.org/abs/2408.08067)
- [MIRACL](https://aclanthology.org/2023.tacl-1.63/)
