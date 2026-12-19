# 中文知识库 RAG 评测

当前知识库提供搜索和原文展示。评测覆盖检索、拒答阈值实验、可选生成与模型评审。默认运行检索评测，无需联网或启动 Ollama。生成评测需显式指定本地 Ollama 模型。

## 快速运行

在项目根目录执行

    node --test reading-knowledge/evaluation/tests/*.test.mjs
    node reading-knowledge/evaluation/run.mjs

输出在 evaluation/reports/ 下，包含 HTML、Markdown 和逐题 JSON。默认使用 test 集。

    node reading-knowledge/evaluation/run.mjs --split dev
    node reading-knowledge/evaluation/run.mjs --split all

浏览器使用的 app 排序与评测共用 retrieval.mjs。评测问题向量使用本地 ONNX CPU，文档向量来自此前的 Ollama BGE-M3 索引。浏览器 WASM 的精度与时延可能有差异。报告中的排序时间不包含模型推理、加载和浏览器渲染。

## 数据与标注

datasets/questions.jsonl 每行一个问题。包含问题类型、dev/test 划分、参考答案、可回答性和证据引文。每条 evidence 的 source 对应知识库内的相对路径，quote 必须逐字出现在相应段落，grade 为 1 至 3 的文档相关等级。

当前 52 题包含 46 道可回答题和 6 道无答案题。标注由本次整理生成，均为待人工复核的草稿。测试集有 34 道可回答题和 3 道无答案题。题目和文档存在主题相关性，规模不足以推断真实用户表现。未标注文档按不相关处理，可能低估其他有效结果。现有等级均为 3，分级排序能力需要补充不同等级的标注。

建议人工复核后补充真实问题、改写、跨文档问题、近似干扰项和无答案问题。按主题或来源分组划分数据，并保留独立测试集。通过汇总各方法的候选结果进行补充标注，记录分歧并复核。

修改题目后重新生成本地查询向量

    node reading-knowledge/web-wasm/embed-queries.mjs
    node reading-knowledge/evaluation/run.mjs

修改知识库后先按上级 README 重建 V5 和语义索引，再执行 web-wasm/export-corpus.mjs。若引文发生变化，更新标注。查询向量需要使用与现有索引兼容的 BGE-M3 模型。

## 方法与指标

- lexical 使用中文相邻字对 BM25，包含标题。
- semantic 使用归一化向量内积。
- hybrid 使用语义与关键词排名的倒数排名融合，候选各取前 100，参数为 60。
- app 使用浏览器当前的语义排序及同名人物页面加权。

各方法使用相同的显示去重规则。证据召回@K 是前 K 个展示段落覆盖的标注引文组比例。文档召回@K 按来源去重后计算。MRR@K 与 nDCG@K 使用去重文档顺序，nDCG 的增益为 2^grade−1。命中率、已标注文档比例、分类型结果和不同 K 的结果见 JSON。

拒答实验以首个结果的排序分数作为置信信号，在 dev 集选择平衡准确率最高的阈值，再用于 test。该阈值没有接入网页。无答案题只参与拒答统计。现有样本很少，阈值需要更多真实标注校准。

报告还提供 app 与 lexical 的证据召回差值及配对 bootstrap 区间。相同来源的题目可能相关，区间仅供探索。

## 生成与评审

先生成包含全部方法和题目的检索报告

    node reading-knowledge/evaluation/run.mjs --split all

启动本机 Ollama 并选择已安装的本地生成模型和评审模型。下面的模型名只是本机示例，执行前可用 ollama list 查看。

    node reading-knowledge/evaluation/generation.mjs \
      --generator huihui_ai/deepseek-r1-abliterated:8b \
      --judge huihui_ai/deepseek-r1-abliterated:8b \
      --method app --split test --limit 5

生成过程仅使用前五个检索段落，要求逐条事实附引用。评审输出每条事实是否由上下文支持、引用是否支持、与参考答案是否一致，并估计回答相关性和参考覆盖率。报告记录失败次数，失败项不计入均值。引用编号有效性由程序检查。拒答正确率单独计算。评审模型可能有偏差，未知的参考关系不纳入一致性分母。参考答案并不穷尽所有正确表述。相同模型自评尤其需要人工复核。完整运行可能耗时较长。

## 回归检查

保存一次报告，再运行对比。数据集、知识库和划分必须一致。

    cp reading-knowledge/evaluation/reports/retrieval-test.json /tmp/knolo-baseline.json
    node reading-knowledge/evaluation/run.mjs --baseline /tmp/knolo-baseline.json --max-regression 0.03

应用证据召回@5 下降超过阈值时返回非零退出码。阈值是初始工程设置，建议结合独立测试集与人工复核调整。模型或知识库改变时应建立新基线。

## 调研依据

- [BEIR 指标说明](https://github.com/beir-cellar/beir/wiki/Metrics-available) 提供检索指标参考。
- [RAGAS](https://arxiv.org/abs/2309.15217) 讨论生成答案的依据性、相关性与上下文质量。
- [RAGChecker](https://arxiv.org/abs/2408.08067) 提供按事实拆解检索与生成错误的思路。
- [MIRACL](https://aclanthology.org/2023.tacl-1.63/) 提供多语言人工标注检索评测参考。其语料与个人笔记不同，可作为外部补充测试。

本实现采用上述思路构建轻量本地评测，未直接运行这些框架的官方评测程序。

## 报告入口

启动 web-wasm 开发服务后，搜索页底部可打开检索评测报告。也可以直接打开 reports/retrieval-test.html。每题可展开查看各方法的前五条来源及匹配到的标注证据。

Precision@K 的分母为 K，按展示顺序对来源去重后计数。报告中未标注的结果按不相关处理。生成采用本地模型的结构化原始生成模式，避免部分推理模型仅返回思考内容。使用 --ids q024,q039,q050 可指定样例题。
