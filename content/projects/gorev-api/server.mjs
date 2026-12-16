// HTTP katmanı: isteği okur, servisi çağırır, cevabı ve hataları yazar.
// Çalıştırma: node server.mjs  (sonra http://localhost:3000/tasks)
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createRepo } from './repo.mjs';
import { createService, AppError } from './service.mjs';

const MAX_BODY = 10 * 1024;

async function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
    throw new AppError(415, 'Content-Type application/json olmalı');
  }
  const chunks = [];
  let size = 0;
  // Sınır aşılsa da akış sonuna kadar okunur ama biriktirilmez; böylece istemci 413 cevabını alabilir.
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new AppError(413, 'Gövde çok büyük');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AppError(400, 'Geçersiz JSON');
  }
}

function sendJson(res, status, data, headers = {}) {
  if (status === 204) {
    res.writeHead(204, headers);
    res.end();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(data));
}

export function createServer(service = createService(createRepo())) {
  async function handle(req, res) {
    const [path, search = ''] = req.url.split('?');
    const collection = path === '/tasks';
    const item = /^\/tasks\/(\d+)$/.exec(path);
    if (!collection && !item) throw new AppError(404, 'Yol bulunamadı');

    if (collection) {
      if (req.method === 'GET') return sendJson(res, 200, service.list(new URLSearchParams(search)));
      if (req.method === 'POST') {
        const task = service.create(await readJson(req));
        return sendJson(res, 201, task, { Location: `/tasks/${task.id}` });
      }
      return sendJson(res, 405, { error: 'Metoda izin yok' }, { Allow: 'GET, POST' });
    }

    const id = Number(item[1]);
    if (req.method === 'GET') return sendJson(res, 200, service.get(id));
    if (req.method === 'PATCH') return sendJson(res, 200, service.update(id, await readJson(req)));
    if (req.method === 'DELETE') {
      service.remove(id);
      return sendJson(res, 204);
    }
    return sendJson(res, 405, { error: 'Metoda izin yok' }, { Allow: 'GET, PATCH, DELETE' });
  }

  return http.createServer((req, res) => {
    // Tek hata noktası: beklenen hatalar kendi durum koduyla, beklenmeyenler ayrıntı sızdırmadan 500 ile döner.
    handle(req, res).catch((err) => {
      if (err instanceof AppError) {
        sendJson(res, err.status, { error: err.message, ...(err.details ? { details: err.details } : {}) });
        return;
      }
      console.error(err);
      sendJson(res, 500, { error: 'Sunucu hatası' });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  createServer().listen(3000, () => console.log('http://localhost:3000/tasks'));
}
