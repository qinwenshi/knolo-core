import { loadLibrary, loadVectors, rankLibrary, traceSelection } from './library.mjs';
import { embed, model, modelDigest } from '../embedding.mjs';

export function v6LibraryPlugin() {
  let library, vectors;
  return {
    name: 'reading-v6-library',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/api/v6/query') return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const send = (status, value) => { res.statusCode = status; res.end(JSON.stringify(value)); };
        if (req.method !== 'POST') return send(405, { error: '请使用 POST 查询' });
        try {
          let body = '';
          for await (const part of req) {
            body += part.toString();
            if (body.length > 16000) return send(400, { error: '问题过长' });
          }
          const { question, mode = 'lexical' } = JSON.parse(body);
          if (typeof question !== 'string' || !question.trim() || question.length > 1000 ||
              !['lexical', 'semantic', 'hybrid'].includes(mode))
            return send(400, { error: '请填写问题并选择检索方式' });
          library ??= loadLibrary();
          let queryVector;
          if (mode !== 'lexical') {
            if (library.manifest.model !== model || library.manifest.modelDigest !== await modelDigest())
              throw new Error('本机模型与索引不匹配');
            [queryVector] = await embed([question]);
            vectors ??= loadVectors(library.manifest);
          }
          const hits = rankLibrary(library, { question, mode, queryVector, vectors });
          const traces = await traceSelection(question, hits);
          const passages = hits.map(({ source, line, heading, text, start, end, score }) =>
            ({ source, line, heading, text, start, end, score }));
          const related = Object.fromEntries([...new Set(passages.map(p => p.source))].map(source =>
            [source, [...(library.adjacency.get(source) ?? [])].slice(0, 8)]));
          send(200, { passages, related, documentsVerified: traces.length,
            statuses: traces.map(t => ({ document: t.document, kar: t.karStatus, cortex: t.trace.answer.status })) });
        } catch (error) {
          send(400, { error: error.message });
        }
      });
    },
  };
}
