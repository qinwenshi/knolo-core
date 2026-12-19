# 浏览器 WASM 语义搜索

启动后访问 http://127.0.0.1:5173/ 。

当前机器已下载模型并准备好数据，可以直接执行

    npm run dev

在其他机器首次准备时，先生成上级目录的 V5 镜像与语义索引，再执行

    npm install --legacy-peer-deps
    npm run prepare:assets
    npm run dev

准备步骤会下载约 570 MB 的 BGE-M3 量化模型。页面在 Web Worker 内使用 WebAssembly 推理，搜索不需要 Ollama。网页复用 Ollama 生成的段落向量。六个样本中，网页 ONNX 模型与现有向量的余弦相似度约为 0.980–0.984。量化模型与 Ollama 的输出存在细微差异。

知识库更新后，重新生成上级目录的镜像和语义索引，然后运行 node export-corpus.mjs。模型文件和运行时保存在本地，开发服务仅监听本机。
