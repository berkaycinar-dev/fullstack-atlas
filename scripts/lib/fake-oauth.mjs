// Sahte OAuth sağlayıcısı (GitHub ve Google gibi davranır) — yalnız testler için.
// /<sağlayıcı>/authorize: kullanıcı onaylamış gibi redirect_uri'ye kod ve state ile döner.
// /<sağlayıcı>/token: istemci sırrı, redirect_uri, tek kullanımlık kod ve PKCE (S256) doğrulanır.
// /<sağlayıcı>/user: belirteçle kimlik döner (GitHub: { id, login, email }, Google: { sub, name, email }).
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

export const CLIENTS = {
  github: { clientId: 'gh-client', clientSecret: 'gh-secret' },
  google: { clientId: 'gg-client', clientSecret: 'gg-secret' },
};

export async function startFakeOAuth() {
  const codes = new Map();
  const tokens = new Map();
  const state = {
    // Sağlayıcıda o an "oturum açmış" kişi. Test değiştirir.
    as: { github: { id: 1001, login: 'alice', email: 'ayni@ornek.com' }, google: { sub: 'g-2002', name: 'Alice G', email: 'ayni@ornek.com' } },
    deny: false,
    authorizeLog: [],
    tokenLog: [],
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const [, provider, action] = url.pathname.split('/');
    const client = CLIENTS[provider];
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (!client) return send(404, { error: 'not_found' });

    if (action === 'authorize') {
      const q = Object.fromEntries(url.searchParams);
      state.authorizeLog.push({ provider, ...q });
      const back = new URL(q.redirect_uri);
      back.searchParams.set('state', q.state);
      if (state.deny) back.searchParams.set('error', 'access_denied');
      else {
        const code = randomBytes(8).toString('hex');
        codes.set(code, { provider, clientId: q.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, method: q.code_challenge_method, who: { ...state.as[provider] } });
        back.searchParams.set('code', code);
      }
      res.writeHead(302, { Location: back.href });
      return res.end();
    }

    if (action === 'token' && req.method === 'POST') {
      let raw = '';
      for await (const c of req) raw += c;
      const p = Object.fromEntries(new URLSearchParams(raw));
      const entry = codes.get(p.code);
      codes.delete(p.code);
      const pkceOk = Boolean(entry && entry.method === 'S256' && createHash('sha256').update(p.code_verifier || '').digest('base64url') === entry.challenge);
      const ok = entry && entry.provider === provider && p.client_id === client.clientId && p.client_secret === client.clientSecret
        && p.redirect_uri === entry.redirectUri && pkceOk;
      state.tokenLog.push({ provider, ok: Boolean(ok), pkceOk });
      // GitHub gibi: hata 200 ile { error } olarak döner.
      if (!ok) return send(200, { error: 'bad_verification_code' });
      const token = randomBytes(12).toString('hex');
      tokens.set(token, { provider, who: entry.who });
      return send(200, { access_token: token, token_type: 'bearer' });
    }

    if (action === 'user') {
      const t = tokens.get((req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!t || t.provider !== provider) return send(401, { message: 'Bad credentials' });
      return send(200, t.who);
    }
    return send(404, { error: 'not_found' });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const overrides = Object.fromEntries(Object.keys(CLIENTS).map((p) => [p, {
    authorizeUrl: `${base}/${p}/authorize`, tokenUrl: `${base}/${p}/token`, profileUrl: `${base}/${p}/user`,
  }]));
  return { base, overrides, state, close: () => new Promise((r) => server.close(r)) };
}
