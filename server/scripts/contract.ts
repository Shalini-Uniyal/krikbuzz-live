/**
 * Contract test - exercises every endpoint in the brief against a running server.
 *
 * Usage:
 *   npx tsx scripts/contract.ts                  # localhost:8080
 *   BASE_URL=https://my-app.onrender.com npx tsx scripts/contract.ts
 */
import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:8080';
const WS_BASE = BASE.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.dev';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin12345';

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

async function req(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

const rand = () => Math.random().toString(36).slice(2, 8);

async function main(): Promise<void> {
  console.log(`\nKrikbuzz contract test against ${BASE}\n`);

  // 1. Health
  const health = await req('GET', '/api/health');
  check('GET /api/health returns {status:"ok"}', health.status === 200 && health.json?.status === 'ok');

  // 2. Signup
  const email = `fan_${rand()}@test.dev`;
  const signup = await req('POST', '/api/auth/signup', { email, password: 'secret123', name: 'Test Fan' });
  check('POST /api/auth/signup -> {token,user}', signup.status === 201 && !!signup.json?.token && !!signup.json?.user);
  check('signup user has role "fan"', signup.json?.user?.role === 'fan');

  // 3. Login
  const login = await req('POST', '/api/auth/login', { email, password: 'secret123' });
  check('POST /api/auth/login -> {token,user}', login.status === 200 && !!login.json?.token);
  const userToken: string = login.json?.token;

  const badLogin = await req('POST', '/api/auth/login', { email, password: 'wrong' });
  check('login with wrong password -> 401', badLogin.status === 401);

  // 4. Matches
  const matches = await req('GET', '/api/matches');
  check('GET /api/matches -> {matches[]}', matches.status === 200 && Array.isArray(matches.json?.matches));
  check('demo match is listed', (matches.json?.matches || []).some((m: any) => m.id === 'demo'));

  // 5. Balls
  const balls = await req('GET', '/api/matches/demo/balls?since=0');
  check('GET /api/matches/demo/balls?since=0 -> {balls[]}', balls.status === 200 && Array.isArray(balls.json?.balls));
  const ballList: any[] = balls.json?.balls || [];
  check('balls are sequenced ascending', ballList.every((b, i) => i === 0 || b.seq > ballList[i - 1].seq));
  const sinceCut = ballList.length > 3 ? ballList[Math.floor(ballList.length / 2)].seq : 0;
  const after = await req('GET', `/api/matches/demo/balls?since=${sinceCut}`);
  check(`balls?since=${sinceCut} returns only later balls`, (after.json?.balls || []).every((b: any) => b.seq > sinceCut));

  // 6. Simulate (admin only)
  const adminLogin = await req('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('admin can log in', adminLogin.status === 200 && adminLogin.json?.user?.role === 'admin');
  const adminToken: string = adminLogin.json?.token;
  const simulateAsFan = await req('POST', '/api/matches/demo/simulate', { count: 1 }, userToken);
  check('POST /simulate as fan -> 403', simulateAsFan.status === 403);
  const simulateAsAdmin = await req('POST', '/api/matches/demo/simulate', { count: 2 }, adminToken);
  check('POST /simulate as admin -> 200', simulateAsAdmin.status === 200);

  // 7. Predictions
  const detail = await req('GET', '/api/matches/demo');
  const curInn = detail.json?.current?.innings ?? 1;
  const curOver = detail.json?.current?.over ?? 0;
  let targetInn = curInn;
  let targetOver = curOver + 1;
  if (targetOver > 19) {
    targetInn = Math.min(2, curInn + 1);
    targetOver = 0;
  }

  const predOk = await req('POST', '/api/matches/demo/predictions', { innings: targetInn, over: targetOver, bucket: 1 }, userToken);
  check(`predict innings ${targetInn} over ${targetOver} -> 201`, predOk.status === 201, JSON.stringify(predOk.json));

  const predDup = await req('POST', '/api/matches/demo/predictions', { innings: targetInn, over: targetOver, bucket: 2 }, userToken);
  check('duplicate prediction for same over -> 409', predDup.status === 409);

  const predLocked = await req('POST', '/api/matches/demo/predictions', { innings: curInn, over: curOver, bucket: 0 }, userToken);
  check('prediction for an in-progress over -> 409 (locked)', predLocked.status === 409);

  const leaderboard = await req('GET', '/api/matches/demo/leaderboard');
  check('GET /leaderboard -> {leaderboard[]}', leaderboard.status === 200 && Array.isArray(leaderboard.json?.leaderboard));

  // 8. Chat
  const abuser = await req('POST', '/api/auth/signup', { email: `abuse_${rand()}@test.dev`, password: 'secret123', name: 'Abuser' });
  const abuserToken: string = abuser.json?.token;
  const abuse = await req('POST', '/api/matches/demo/chat', { text: 'you are a fucking idiot' }, abuserToken);
  check('abusive chat -> 422 (AI moderation)', abuse.status === 422, `got ${abuse.status}`);

  const rlUser = await req('POST', '/api/auth/signup', { email: `rl_${rand()}@test.dev`, password: 'secret123', name: 'RL' });
  const rlToken: string = rlUser.json?.token;
  let okCount = 0;
  let rateLimited = false;
  for (let i = 0; i < 6; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const r = await req('POST', '/api/matches/demo/chat', { text: `nice shot number ${i}` }, rlToken);
    if (r.status === 201) okCount += 1;
    if (r.status === 429) rateLimited = true;
  }
  check('first 5 chat messages accepted', okCount === 5, `accepted ${okCount}`);
  check('6th message within 10s -> 429 (rate limited)', rateLimited);

  // 9. Ask the match
  const askTop = await req('POST', '/api/matches/demo/ask', { question: 'who is the top scorer?' });
  check('POST /ask -> {answer}', askTop.status === 200 && typeof askTop.json?.answer === 'string' && askTop.json.answer.length > 0);
  const askOff = await req('POST', '/api/matches/demo/ask', { question: 'what is the weather in London tomorrow?' });
  check('off-data question is refused (no invention)', askOff.status === 200 && /only answer|cannot|don't have/i.test(askOff.json?.answer || ''));

  // 10. WebSocket live + replay
  await wsTest();

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

function wsTest(): Promise<void> {
  return new Promise((resolve) => {
    const seen: number[] = [];
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=0`);
    const done = (ok: boolean, name: string) => {
      check(name, ok);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      resolve();
    };

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') seen.push(msg.seq);
    });
    ws.on('error', () => done(false, 'WebSocket connects to /ws'));

    setTimeout(() => {
      const ascending = seen.every((s, i) => i === 0 || s > seen[i - 1]);
      done(seen.length > 0 && ascending, `WebSocket streamed ${seen.length} balls with increasing seq`);
    }, 9000);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
