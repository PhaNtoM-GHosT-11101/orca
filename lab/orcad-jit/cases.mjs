// LAB ONLY. Real servers switching what runs their terminals. node cases.mjs [case,...]
import { spawn } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  chmodSync,
  renameSync
} from 'node:fs'
import { join } from 'node:path'
import { createConnection } from 'node:net'
const W = import.meta.dirname,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const only = process.argv[2]?.split(',')
let failures = 0
class Host {
  constructor(name) {
    this.root = join(W, 'runs/cases', name)
    rmSync(this.root, { recursive: true, force: true })
    this.slots = join(this.root, 's')
    this.h = join(this.root, 'h')
    this.u = join(this.root, 'u')
    this.repo = join(this.root, 'repo')
    for (const d of [this.h, this.u, this.repo]) {
      mkdirSync(d, { recursive: true })
    }
    cpSync(join(W, 'slots/aot'), this.slots, { recursive: true })
    this.P = JSON.parse(readFileSync(join(this.slots, 'orcad-runtime-fallback.json'))).pairs[0]
    this.nodeBin = join(
      this.slots,
      'runtimes',
      readdirSync(join(this.slots, 'runtimes')).find((d) => d.startsWith('node-')),
      'bin/node'
    )
    this.log = ''
  }
  on() {
    writeFileSync(join(this.slots, 'orcad-bun-daemon.json'), '{"schemaVersion":1,"enabled":true}\n')
  }
  off() {
    rmSync(join(this.slots, 'orcad-bun-daemon.json'), { force: true })
  }
  failure() {
    try {
      return JSON.parse(readFileSync(join(this.slots, 'orcad-bun-daemon-failure.json'))).reason
    } catch {
      return null
    }
  }
  async boot(kind = 'bun', extra = {}) {
    const [node, dir] =
      kind === 'old'
        ? [
            join(
              W,
              'old/x/runtimes',
              readdirSync(join(W, 'old/x/runtimes')).find((d) => d.startsWith('node-')),
              'bin/node'
            ),
            join(W, 'old/x/orcad')
          ]
        : [this.nodeBin, join(this.slots, `orcad-${this.P.node}`)]
    const cmd =
      kind === 'bun'
        ? [join(this.slots, `orcad-${this.P.bun}`, 'orcad')]
        : [node, '--max-semi-space-size=8', join(dir, 'orcad.js')]
    const c = (this.c = spawn(cmd[0], [...cmd.slice(1), '--json', '--port', '0', '--no-pairing'], {
      cwd: this.h,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        HOME: this.h,
        USER: 'b',
        SHELL: '/bin/bash',
        PATH: '/usr/bin:/bin',
        LANG: 'C.UTF-8',
        TERM: 'xterm-256color',
        ORCA_USER_DATA: this.u,
        ORCA_BACKGROUND_LAUNCH: '1',
        ORCA_TELEMETRY_DISABLED: '1',
        DO_NOT_TRACK: '1',
        ORCA_ORCAD_MANAGED_ACTIVATION_ROOT: join(this.root, 'act'),
        ...(process.env.XDG_RUNTIME_DIR ? { XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR } : {}),
        ...(process.env.DBUS_SESSION_BUS_ADDRESS
          ? { DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS }
          : {}),
        ...extra
      }
    }))
    c.stderr.on('data', (d) => (this.log = (this.log + d).slice(-20000)))
    const t = Date.now()
    const r = await new Promise((ok, no) => {
      let o = ''
      c.stdout.on('data', (d) => {
        o += d
        const l = o.split('\n').find((x) => x.includes('orca_server_ready') && x.endsWith('}'))
        if (l) {
          ok(JSON.parse(l))
        }
      })
      c.on('exit', (k) => no(new Error(`server exit ${k}: ${this.log.slice(-1500)}`)))
      setTimeout(() => no(new Error('boot timeout')), 90000).unref()
    })
    this.m = JSON.parse(readFileSync(join(this.u, 'orca-runtime.json')))
    this.state = r.health.terminalDaemon.state
    return Date.now() - t
  }
  rpc(method, params = null) {
    return new Promise((ok, no) => {
      const s = createConnection(this.m.transports.find((t) => t.kind === 'unix').endpoint)
      let b = ''
      s.on('error', no)
      s.setTimeout(60000, () => {
        s.destroy()
        no(new Error(`${method} timeout`))
      })
      s.on('connect', () =>
        s.write(`${JSON.stringify({ id: '1', authToken: this.m.authToken, method, params })}\n`)
      )
      s.on('data', (d) => {
        b += d
        if (!b.endsWith('\n')) {
          return
        }
        const l = b
          .trim()
          .split('\n')
          .map((x) => JSON.parse(x))
          .find((x) => !x._keepalive)
        if (l) {
          s.destroy()
          if (l.ok) {
            ok(l.result)
          } else {
            no(new Error(method + JSON.stringify(l.error)))
          }
        }
      })
    })
  }
  record() {
    const dir = join(this.u, 'daemon')
    const f = readdirSync(dir)
      .filter((x) => /^daemon-v\d+\.pid$/.test(x))
      .sort()
      .at(-1)
    return { path: join(dir, f), ...JSON.parse(readFileSync(join(dir, f), 'utf8')) }
  }
  daemon() {
    const { pid } = this.record()
    const a = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')
    return { pid, on: a[0].endsWith('/node') ? 'node' : a[0].endsWith('/orcad') ? 'bun' : a[0] }
  }
  async stop(sig = 'SIGTERM') {
    const c = this.c
    c.removeAllListeners('exit')
    if (c.exitCode === null && c.signalCode === null) {
      const p = new Promise((r) => c.once('exit', r))
      c.kill(sig)
      await p
    }
  }
  async open() {
    if (!this.wt) {
      await this.rpc('repo.add', { path: this.repo, kind: 'folder' })
      this.wt = (await this.rpc('worktree.list', {})).worktrees[0].id
    }
    const t = (await this.rpc('terminal.create', { worktree: `id:${this.wt}` })).terminal.handle
    await this.rpc('terminal.send', {
      terminal: t,
      text: 'export KEEP=x$((40+2)); echo S_$$_',
      enter: true
    })
    return { t, shell: await this.read(t, /S_(\d+)_/) }
  }
  async read(t, re, n = 150) {
    for (let i = 0; i < n; i++) {
      const x = re.exec(
        JSON.stringify(
          (await this.rpc('terminal.read', { terminal: t }).catch(() => ({ terminal: {} })))
            .terminal.tail ?? ''
        )
      )
      if (x) {
        return x[1]
      }
      await sleep(200)
    }
    throw new Error(`no ${re}`)
  }
  async survived(shell) {
    const k = Math.floor(Math.random() * 1e6)
    for (const x of (await this.rpc('terminal.list', {})).terminals.filter(
      (q) => q.connected !== false
    )) {
      await this.rpc('terminal.send', {
        terminal: x.handle,
        text: `echo "R${k}"_$KEEP"_"$$_`,
        enter: true
      }).catch(() => {})
      const got = await this.read(x.handle, new RegExp(`R${k}_x42_(\\d+)`), 40).catch(() => null)
      if (got === shell) {
        return true
      }
    }
    return false
  }
  async end() {
    await this.stop('SIGKILL').catch(() => {})
    for (const p of readdirSync('/proc')) {
      if (/^\d+$/.test(p) && +p !== process.pid) {
        try {
          if (readFileSync(`/proc/${p}/environ`, 'utf8').includes(`${this.root}/`)) {
            process.kill(+p, 'SIGKILL')
          }
        } catch {}
      }
    }
  }
}
const eq = (what, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
  }
}
const waitFor = async (f, ms, what) => {
  const t = Date.now()
  while (Date.now() - t < ms) {
    try {
      if (await f()) {
        return Date.now() - t
      }
    } catch {}
    await sleep(250)
  }
  throw new Error(`timeout: ${what}`)
}
const CASES = {
  async off(x) {
    await x.boot()
    eq('daemon', x.daemon().on, 'node')
    eq('failure', x.failure(), null)
  },
  async switchOnOff(x) {
    await x.boot()
    const { shell } = await x.open()
    eq('first', x.daemon().on, 'node')
    for (const [turn, want] of [
      ['on', 'bun'],
      ['off', 'node'],
      ['on', 'bun']
    ]) {
      await x.stop()
      x[turn]()
      await x.boot()
      await waitFor(() => x.daemon().on === want, 30000, `daemon on ${want}`)
      eq(`${turn} state`, x.state, 'live')
      eq(`${turn} terminal`, await x.survived(shell), true)
    }
    eq('failure', x.failure(), null)
  },
  async restartKeepsDaemon(x) {
    x.on()
    await x.boot()
    const { shell } = await x.open()
    const d = x.daemon()
    eq('on', d.on, 'bun')
    for (const s of ['SIGTERM', 'SIGKILL', 'SIGTERM']) {
      await x.stop(s)
      await x.boot()
      eq(`${s} daemon`, x.daemon(), d)
      eq(`${s} terminal`, await x.survived(shell), true)
    }
    eq('failure', x.failure(), null)
  },
  async serverFallsBackToNode(x) {
    x.on()
    await x.boot()
    const { shell } = await x.open()
    for (const k of ['node', 'bun', 'node']) {
      await x.stop(k === 'node' ? 'SIGKILL' : 'SIGTERM')
      await x.boot(k)
      eq(`${k} state`, x.state, 'live')
      eq(`${k} terminal`, await x.survived(shell), true)
      console.log('   ', k, 'server, daemon on', x.daemon().on)
    }
  },
  async downgradeToOldNode(x) {
    if (!existsSync(join(W, 'old/x/orcad/orcad.js'))) {
      throw new Error('SKIPPED: no old release')
    }
    x.on()
    await x.boot()
    const { shell } = await x.open()
    await x.stop()
    await x.boot('old')
    eq('state', x.state, 'live')
    eq('terminal', await x.survived(shell), true)
    console.log('    old Node server, daemon on', x.daemon().on)
    await x.stop()
    await x.boot()
    eq('back', await x.survived(shell), true)
  },
  async updateBunToBun(x) {
    x.on()
    await x.boot()
    const { shell } = await x.open()
    await x.stop()
    const name = readdirSync(join(W, 'slots/next'))[0]
    const next = name.slice('orcad-'.length)
    cpSync(join(W, 'slots/next', name), join(x.slots, name), { recursive: true })
    const f = join(x.slots, 'orcad-runtime-fallback.json'),
      s = JSON.parse(readFileSync(f))
    s.pairs.push({ ...s.pairs[0], bun: next })
    writeFileSync(f, JSON.stringify(s))
    x.P.bun = next
    await x.boot()
    eq('state', x.state, 'live')
    eq('terminal', await x.survived(shell), true)
    await waitFor(
      () => readFileSync(`/proc/${x.daemon().pid}/cmdline`, 'utf8').includes(next),
      30000,
      'new build runs the daemon'
    )
    eq('failure', x.failure(), null)
  },
  async startExits(x) {
    x.on()
    const ms = await x.boot('bun', { LAB_DAEMON: 'exit' })
    eq('daemon', x.daemon().on, 'node')
    eq('reason', x.failure(), 'start_failed')
    await x.open()
    console.log('    ready after', ms, 'ms')
    await x.stop()
    await x.boot()
    eq('stays', x.daemon().on, 'node')
  },
  async startHangs(x) {
    x.on()
    const ms = await x.boot('bun', { LAB_DAEMON: 'hang' })
    eq('daemon', x.daemon().on, 'node')
    eq('reason', x.failure(), 'start_failed')
    await x.open()
    console.log('    ready after', ms, 'ms')
  },
  async crash(x) {
    x.on()
    await x.boot()
    await x.open()
    process.kill(x.daemon().pid, 'SIGKILL')
    await waitFor(
      async () => {
        await x.open()
        return x.daemon().on === 'node'
      },
      60000,
      'Node after a crash'
    )
    eq('reason', x.failure(), 'crashed')
    await x.stop()
    await x.boot()
    eq('stays', x.daemon().on, 'node')
  },
  async crashWhileServerDown(x) {
    x.on()
    await x.boot()
    await x.open()
    await x.stop()
    process.kill(x.daemon().pid, 'SIGKILL')
    await sleep(500)
    await x.boot()
    eq('daemon', x.daemon().on, 'node')
    eq('reason', x.failure(), 'crashed')
  },
  async hang(x) {
    x.on()
    await x.boot()
    await x.open()
    const { pid } = x.daemon()
    process.kill(pid, 'SIGSTOP')
    const ms = await waitFor(
      async () => {
        await Promise.race([x.open(), sleep(8000)])
        return x.daemon().pid !== pid
      },
      150000,
      'recovery from a hang'
    ).catch((e) => e.message)
    console.log('    in service:', ms)
    if (typeof ms === 'string') {
      await x.stop('SIGKILL')
      await x.boot()
    }
    eq('daemon', x.daemon().on, 'node')
    eq('reason', x.failure(), 'hung')
  },
  async hangNodeToday(x) {
    await x.boot()
    await x.open()
    const { pid } = x.daemon()
    process.kill(pid, 'SIGSTOP')
    const ms = await waitFor(
      async () => {
        await Promise.race([x.open(), sleep(8000)])
        return x.daemon().pid !== pid
      },
      150000,
      'recovery from a hang'
    ).catch((e) => e.message)
    console.log('    in service, Node daemon:', ms)
    eq('failure', x.failure(), null)
  },
  async failedBuildThenUpdate(x) {
    x.on()
    await x.boot('bun', { LAB_DAEMON: 'exit' })
    eq('daemon', x.daemon().on, 'node')
    const { shell } = await x.open()
    await x.stop()
    const name = readdirSync(join(W, 'slots/next'))[0]
    cpSync(join(W, 'slots/next', name), join(x.slots, name), { recursive: true })
    const f = join(x.slots, 'orcad-runtime-fallback.json'),
      s = JSON.parse(readFileSync(f))
    s.pairs.push({ ...s.pairs[0], bun: name.slice('orcad-'.length) })
    writeFileSync(f, JSON.stringify(s))
    x.P.bun = name.slice('orcad-'.length)
    await x.boot()
    await waitFor(() => x.daemon().on === 'bun', 30000, 'the next build tries Bun again')
    eq('terminal', await x.survived(shell), true)
  },
  async shellEnv(x) {
    const environ = (pid) => {
      const raw = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').filter(Boolean)
      return Object.fromEntries(
        raw.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
      )
    }
    const runtimeKey = (k) => /^(BUN_|JSC_|MIMALLOC|MALLOC_|GLIBC_TUNABLES|NODE_|ELECTRON_)/.test(k)
    const user = { BUN_INSTALL: '/opt/user-bun', BUN_OPTIONS: '--user-flag-kept' }
    for (const [label, extra] of [
      ['plain', {}],
      ['user has own Bun settings', user]
    ]) {
      const seen = {}
      for (const turn of ['off', 'on']) {
        x[turn]()
        await x.boot('bun', turn === 'on' || label === 'plain' ? extra : extra)
        const on = turn === 'on' ? 'bun' : 'node'
        await waitFor(() => x.daemon().on === on, 30000, `daemon on ${on}`)
        const { t, shell } = await x.open()
        const env = environ(shell)
        // What a program started from the shell gets, after the shell's own startup files.
        await x.rpc('terminal.send', { terminal: t, text: 'sleep 77 & echo C_$!_', enter: true })
        const child = environ(await x.read(t, /C_(\d+)_/))
        seen[on] = { env, child }
        const pick = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => runtimeKey(k)))
        console.log(
          `    ${label}, ${on} daemon ${JSON.stringify(pick(environ(x.daemon().pid)))} shell ${JSON.stringify(pick(env))} child ${JSON.stringify(pick(child))}`
        )
        await x.stop()
      }
      for (const which of ['env', 'child']) {
        const { node, bun } = { node: seen.node[which], bun: seen.bun[which] }
        eq(`${label} ${which} names`, Object.keys(bun).sort(), Object.keys(node).sort())
        const differ = Object.keys(node).filter((k) => node[k] !== bun[k])
        console.log(
          `    ${label} ${which}: ${Object.keys(node).length} variables, values that differ: ${differ.join(' ') || 'none'}`
        )
        eq(
          `${label} --smol`,
          Object.values(bun).some((v) => v.includes('--smol')),
          false
        )
      }
    }
  },
  async reboot(x) {
    x.on()
    await x.boot()
    await x.open()
    await x.stop()
    const r = x.record(),
      { path, ...rec } = r
    process.kill(r.pid, 'SIGKILL')
    await sleep(300)
    writeFileSync(path, JSON.stringify({ ...rec, bootId: '00000000-0000-0000-0000-000000000000' }))
    await x.boot()
    eq('daemon', x.daemon().on, 'bun')
    eq('failure', x.failure(), null)
  },
  async readOnlyHost(x) {
    x.on()
    chmodSync(x.slots, 0o555)
    try {
      await x.boot('bun', { LAB_DAEMON: 'exit' })
      eq('daemon', x.daemon().on, 'node')
      eq('failure', x.failure(), null)
    } finally {
      chmodSync(x.slots, 0o755)
    }
  },
  async noPartner(x) {
    x.on()
    renameSync(join(x.slots, 'orcad-runtime-fallback.json'), join(x.slots, 'gone'))
    await x.boot()
    eq('daemon', x.daemon().on, 'bun')
    await x.open()
  },
  async damagedSwitch(x) {
    writeFileSync(join(x.slots, 'orcad-bun-daemon.json'), '{"schemaVersion":1,"ena')
    await x.boot()
    eq('daemon', x.daemon().on, 'node')
  }
}
for (const [name, run] of Object.entries(CASES)) {
  if (only && !only.includes(name)) {
    continue
  }
  const x = new Host(name)
  try {
    await run(x)
    console.log('PASS', name)
  } catch (e) {
    failures++
    console.log(
      'FAIL',
      name,
      e.message,
      '\n   log:',
      x.log
        .split('\n')
        .filter((l) => l.includes('daemon'))
        .slice(-8)
        .join('\n        ')
    )
  } finally {
    await x.end()
    rmSync(x.root, { recursive: true, force: true })
  }
}
console.log('failed cases', failures)
process.exit(failures ? 1 : 0)
