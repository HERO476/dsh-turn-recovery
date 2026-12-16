/**
 * 发布前元数据检查（挂在 prepublishOnly 上，检查不过就不许发）。
 *
 *   node scripts/check-metadata.mjs
 *
 * 校验：占位符是否清理、必要字段是否齐全、files 白名单里的路径是否真实存在、
 * cordis.patch.yml 的 insert 是否与 package.json 的 name 对齐。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const errors = [];
const fail = (msg) => errors.push(msg);

const pkg = JSON.parse(read('package.json'));

const requiredStrings = ['name', 'version', 'description', 'license', 'type', 'main', 'author'];
for (const key of requiredStrings) {
  if (typeof pkg[key] !== 'string' || pkg[key].trim() === '') fail('package.json 缺少 ' + key);
}
if (pkg.license !== 'MIT') fail('license 应为 MIT，实际 ' + pkg.license);
if (pkg.type !== 'module') fail('type 应为 module（DSH 插件是 ESM）');
if (!pkg.repository || !pkg.repository.url) fail('缺少 repository.url');
else if (!pkg.repository.url.includes(pkg.name)) fail('repository.url 与包名不一致：' + pkg.repository.url);
if (!pkg.homepage) fail('缺少 homepage');
if (!pkg.bugs || !pkg.bugs.url) fail('缺少 bugs.url');
if (!pkg.exports || !pkg.exports['.']) fail("缺少 exports['.']");
const norm = (p) => path.posix.normalize(String(p).replace(/\\/g, '/'));
if (pkg.exports && pkg.exports['.'] && norm(pkg.exports['.']) !== norm(pkg.main)) {
  fail("exports['.'] 与 main 不一致：" + pkg.exports['.'] + ' vs ' + pkg.main);
}
if (pkg.exports && !pkg.exports['./cordis.patch.yml']) fail("缺少 exports['./cordis.patch.yml']");
if (!pkg.engines || !pkg.engines.node) fail('缺少 engines.node');
if (!pkg.engines || !pkg.engines.dsh) fail('缺少 engines.dsh');
// 上界必须是显式的预发布截断（x.y.z-0）。宿主用 semver 的 includePrerelease:true
// 解析 engines.dsh，写成 "<0.3.0" 时 0.3.0-alpha.1 / 0.3.0-beta.2 都会被判定满足，
// 结果是插件在还没适配的主线版本上照常加载。实测：semver.satisfies('0.3.0-alpha.1',
// '>=0.2.1-rc.1 <0.3.0', {includePrerelease:true}) === true。
if (pkg.engines && typeof pkg.engines.dsh === 'string') {
  const upper = pkg.engines.dsh.split('<')[1];
  if (upper === undefined) fail('engines.dsh 缺少上界（会一路放行到未来版本）');
  else if (!/^\d+\.\d+\.\d+-0$/.test(upper.trim())) {
    fail('engines.dsh 上界必须写成 x.y.z-0（含预发布截断），实际：' + upper.trim());
  }
}
if (!pkg.publishConfig || pkg.publishConfig.access !== 'public') fail("缺少 publishConfig.access = 'public'");
if (!Array.isArray(pkg.files) || pkg.files.length === 0) fail('缺少 files 白名单');
if (!pkg.scripts || !pkg.scripts.test) fail('缺少 scripts.test');
if (!pkg.scripts || !pkg.scripts.prepublishOnly) fail('缺少 scripts.prepublishOnly');
if (!pkg.dsh || !pkg.dsh.bundle || !pkg.dsh.bundle.patch) fail('缺少 dsh.bundle.patch（bundle patch 指针）');

for (const entry of pkg.files || []) {
  const rel = entry.replace(/\/+$/, '');
  if (!fs.existsSync(path.join(root, rel))) fail('files 里的路径不存在：' + entry);
}

// CHANGELOG 不扫 TODO：它本来就要说明「本脚本会检查 TODO 占位符」。
for (const rel of ['package.json', 'LICENSE', 'README.md', 'cordis.patch.yml', pkg.main]) {
  let text = '';
  try { text = read(rel); } catch { fail('缺少文件：' + rel); continue; }
  for (const line of text.split('\n')) {
    if (line.includes('TODO')) fail(rel + ' 里残留占位符 TODO：' + line.trim().slice(0, 80));
  }
}

try {
  const patch = read('cordis.patch.yml');
  if (!patch.includes('name: ' + pkg.name)) fail('cordis.patch.yml 里的 name 与 package.json 不一致');
  if (!/^\s*- insert:/m.test(patch)) fail('cordis.patch.yml 缺少 - insert:（没有它插件不会进 Cordis 图）');
} catch {
  fail('缺少 cordis.patch.yml');
}

try {
  const entry = await import(new URL('../' + pkg.main, import.meta.url));
  if (entry.name !== 'turn-recovery') fail('运行时导出的 name 不是 turn-recovery：' + entry.name);
  if (typeof entry.apply !== 'function') fail('运行时缺少 apply 函数');
  if (!Array.isArray(entry.inject)) fail('运行时缺少 inject 数组');
} catch (err) {
  fail('无法 import 插件入口：' + err.message);
}

/**
 * 3) 源码 ↔ 已加载副本一致性（0.3.1，评审 A-3）。
 *
 * 本插件的实际运行路径是 profile 里的 `link:C:/…/.dsh/plugins/dsh-turn-recovery`，
 * 和工作副本（D:\…）不是同一个目录，两份靠手工同步。于是「npm test 全绿」
 * 证明的是工作副本，而宿主加载的是另一份 —— 历史故障里出现过版本漂移。
 * 这里逐文件比对内容哈希，不一致就 fail。
 *
 * 副本路径：优先 env DSH_PLUGIN_INSTALL_DIR，其次 ~/.dsh/plugins/<name>。
 * 副本不存在（CI / 干净 clone）时跳过，只打一行提示。
 */
const COMPARED = [
  'package.json', 'cordis.patch.yml', 'lib/index.js',
  'test/guard.test.mjs', 'scripts/check-metadata.mjs', 'README.md', 'CHANGELOG.md',
];
try {
  const { createHash } = await import('node:crypto');
  const os = await import('node:os');
  const installed = process.env.DSH_PLUGIN_INSTALL_DIR
    || path.join(os.homedir(), '.dsh', 'plugins', pkg.name);
  if (fs.existsSync(installed)) {
    // 0.3.6：先判断两边是不是同一个目录。在已加载副本（~/.dsh/plugins/<name>）里
    // 直接运行本脚本时，root 与 installed 默认是同一路径 —— 旧版仍然逐文件哈希比对，
    // 必然"全一致"，把「没比过」说成了「已核对」。Windows 下还要按大小写不敏感比较，
    // 并解开 junction / 符号链接（realpath）再比。
    const realOrResolve = (p) => {
      try { return fs.realpathSync.native(p); } catch { /* 继续尝试 */ }
      try { return fs.realpathSync(p); } catch { return path.resolve(p); }
    };
    const normDir = (p) => (process.platform === 'win32' ? realOrResolve(p).toLowerCase() : realOrResolve(p));
    if (normDir(root) === normDir(installed)) {
      const message = '当前目录就是已加载副本本身（' + realOrResolve(root) + '），不能自己跟自己比；'
        + '请在工作副本里跑 npm run check，或把 DSH_PLUGIN_INSTALL_DIR 指向另一份副本';
      if (process.env.npm_lifecycle_event === 'prepublishOnly') {
        // 发布门禁：从安装目录发布等于绕过了源码↔副本比对，必须拦下。
        fail('无法在已加载副本目录里执行发布前一致性校验：' + message);
      } else {
        console.log('一致性检查：跳过（' + message + '）。');
      }
    } else {
      const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      let compared = 0;
      for (const rel of COMPARED) {
        const a = path.join(root, rel);
        const b = path.join(installed, rel);
        if (!fs.existsSync(a) || !fs.existsSync(b)) {
          fail('已加载副本缺文件：' + path.join(pkg.name, rel) + '（' + installed + '）');
          continue;
        }
        compared += 1;
        if (sha(a) !== sha(b)) {
          fail('源码与已加载副本内容不一致：' + rel + '（' + installed + '）—— 先同步再发布');
        }
      }
      if (compared > 0 && errors.length === 0) {
        console.log('一致性检查：工作副本与已加载副本 ' + compared + ' 个文件哈希一致（' + installed + '）。');
      }
    }
  } else {
    console.log('一致性检查：跳过（未找到已加载副本 ' + installed + '）。');
  }
} catch (err) {
  fail('一致性检查执行失败：' + err.message);
}

if (errors.length > 0) {
  console.error('发布前检查失败（' + errors.length + ' 项）：\n');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('元数据检查通过：字段齐全、files 路径存在、无占位符、bundle patch 对齐、入口可 import。');
