# 读书知识库

知识库由本目录的 docs/ 和 content/ 副本生成，原始 wiki 不参与写入。

## 语义查询

本机 Ollama 需要运行，且已安装 bge-m3:latest。

    node search.mjs "王兴的方法论"

搜索使用 V5 镜像的文本和独立保存的段落向量索引。相似度为余弦相似度，带“对象的主题”形式的问题会优先展示同名页面。结果包含来源及行号。关键词检索仍可使用 node search-lexical.mjs "问题"，它读取 V4 文件。

## 更新

修改本目录的副本后，在本目录执行

    node ../packages/cli/bin/knolo.mjs build
    node migrate-v5.mjs
    node build-semantic.mjs

最后一步会调用本机模型重新生成向量。V4 文件、V5 镜像和语义索引分别保存在 dist/。镜像变化或模型变化时需要重建语义索引。

## V6 证据试点

见 [v6-pilot/README.md](v6-pilot/README.md)。试点使用 KAR 和 Cortex 检查王兴产品思维的证据覆盖，运行 `node v6-pilot/run.mjs` 查看结果。

## V6 全库

见 [v6-library/README.md](v6-library/README.md)。先运行 `node v6-library/build.mjs` 构建全库索引，再用 `node v6-library/query.mjs "问题"` 查询。
