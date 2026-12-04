/**
 * 投递链取证脚本（0.3.3 起）。
 *
 *   node scripts/capture-nudge-chain.mjs [--since <ISO>] [--log <path>] [--follow]
 *
 * 为什么需要它：`scheduled → delivered → claimed` 这一段是本插件唯一没有真机证据
 * 的环节（历史上只成功过 1 次，2026-11-19）。判定层可以靠 `stats: turns` 自证，
 * 投递层不行 —— 必须抓到完整三段，且三段的 session tag 要能对上同一个会话。
 *
 * 用法（取证三步）：
 *   1) 临时把 profile 配置里的 `minVisibleChars` 调大（例如 9999），重启宿主；
 *   2) 在任意会话里发一句话 —— 助手那一回合的正常回答会被判成「空回合」，
 *      从而触发补写；
 *   3) 跑本脚本（或加 --follow 边看边等）。看到三段齐全即取证成功，
 *      随后把 `minVisibleChars` 改回 1 并再次重启。
 *
 * 退出码：0 = 抓到完整链；1 = 只抓到一段或没有（附缺失环节）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const logPath = opt('log', path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'),
  'logs', 'turn-recovery.log'));
const since = opt('since', '');
const follow = args.includes('--follow');

if (!fs.existsSync(logPath)) {
  console.error('找不到日志：' + logPath);
  process.exit(1);
}

const STAGES = [
  { key: 'scheduled', re: /nudge SCHEDULED turn=(\d+)/ },
  { key: 'delivered', re: /nudge DELIVERED via (\S+)/ },
  { key: 'claimed', re: /guard message claimed( \(LATE, from guardIds\))? turn=(\S+) matched=true/ },
];

function parse(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^\[(\S+)\] (.*)$/.exec(line);
    if (!m) continue;
    const [, at, body] = m;
    if (since && at < since) continue;
    // session tag 不一定在行尾：`nudge SCHEDULED turn=4 … [5f884825] (empty completed turn)`
    // 后面还有括号说明。取行内最后一个方括号标识符即可（id 前缀是裸十六进制、不带方括号）。
    const tags = body.match(/\[([A-Za-z0-9_-]{4,24})\]/g);
    const session = tags && tags.length > 0
      ? tags[tags.length - 1].replace(/^\[|\]$/g, '')
      : '';
    for (const s of STAGES) {
      if (s.re.test(body)) {
        out.push({ at, stage: s.key, session, body });
        break;
      }
    }
  }
  return out;
}

function report(events) {
  const bySession = new Map();
  for (const e of events) {
    if (!e.session) continue;
    if (!bySession.has(e.session)) bySession.set(e.session, []);
    bySession.get(e.session).push(e);
  }
  const complete = [];
  for (const [session, list] of bySession) {
    const got = new Set(list.map((x) => x.stage));
    if (got.has('scheduled') && got.has('delivered') && got.has('claimed')) {
      complete.push({ session, list });
    }
  }
  return { bySession, complete };
}

const events = parse(fs.readFileSync(logPath, 'utf8'));
const { bySession, complete } = report(events);

console.log('日志：' + logPath + (since ? '（since ' + since + '）' : ''));
console.log('三段事件总数：' + events.length + '，涉及会话：' + bySession.size);

if (complete.length === 0) {
  console.log('\n未捕到完整链。各会话进度：');
  if (bySession.size === 0) console.log('  （没有任何 scheduled/delivered/claimed 行）');
  for (const [session, list] of bySession) {
    const stages = [...new Set(list.map((x) => x.stage))].join(' → ');
    console.log('  [' + session + '] ' + stages);
  }
  console.log('\n判定层是否在工作，另看：stats: turns=N emptyCompleted=M');
}

for (const { session, list } of complete) {
  console.log('\n=== 完整链：[' + session + '] ===');
  for (const e of list) console.log('[' + e.at + '] ' + e.body);
}

if (follow) {
  console.log('\n--follow 模式：等待新行（Ctrl+C 结束）');
  let size = fs.statSync(logPath).size;
  fs.watchFile(logPath, { interval: 500 }, () => {
    try {
      const st = fs.statSync(logPath);
      if (st.size <= size) { size = st.size; return; }
      const fd = fs.openSync(logPath, 'r');
      const len = st.size - size;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size);
      fs.closeSync(fd);
      size = st.size;
      const fresh = parse(buf.toString('utf8'));
      for (const e of fresh) console.log('[' + e.at + '] ' + e.stage.toUpperCase() + ' [' + e.session + ']');
    } catch { /* 轮转/删除时忽略 */ }
  });
} else {
  process.exitCode = complete.length > 0 ? 0 : 1;
}
