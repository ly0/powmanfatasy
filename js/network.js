'use strict';
(() => {
  const { $ } = Valley;
  const tokenKey = 'powman.world.v1.token';
  const ids = (group) => group.map((a) => a.id);
  class Live {
    constructor(app) {
      this.app = app;
      this.status = app.ui.live = {
        enabled: false,
        pending: false,
        connected: false,
        recover: false,
        error: '',
        invite: false,
      };
      this.seq = 0;
      this.requests = new Map();
      this.tweens = new Map();
      try {
        this.token = localStorage.getItem(tokenKey);
      } catch {}
      this.status.hasKey = !!this.token;
      document.addEventListener('submit', (e) => {
        if (e.target.id === 'enter-world') {
          e.preventDefault();
          if (this.status.pending) return;
          const form = new FormData(e.target);
          this.connect(
            this.status.recover
              ? { token: form.get('recovery').trim() }
              : { name: form.get('name'), invite: form.get('invite') }
          );
        } else if (e.target.id === 'world-chat') {
          e.preventDefault();
          const field = e.target.elements.message;
          if (field.value.trim())
            this.send({ op: 'say', text: field.value.trim() }, () => {
              field.value = '';
              field.focus();
            });
        }
      });
      window.addEventListener('online', () => {
        if (this.reconnecting) this.connect({ token: this.token }, true);
      });
      if (location.protocol !== 'file:') this.discover();
    }
    async discover() {
      try {
        const response = await fetch('/health', { cache: 'no-store' });
        if (!response.ok) return;
        const health = await response.json();
        if (health.status !== 'ok' || !health.capacity) return;
        Object.assign(this.status, {
          enabled: true,
          invite: health.invite,
          count: health.online,
          capacity: health.capacity,
          settlers: health.settlers,
        });
        this.app.modal('join');
        this.app.refresh();
        if (this.token) this.connect({ token: this.token });
      } catch {}
    }
    connect(data, reconnecting = false) {
      clearTimeout(this.retry);
      const app = this.app,
        status = this.status;
      if (this.socket) {
        this.socket.onclose = null;
        this.socket.close();
      }
      this.reconnecting = reconnecting;
      status.pending = true;
      status.error = '';
      app.refresh();
      const url = new URL('/world', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = (this.socket = new WebSocket(url));
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', ...data }));
      ws.onmessage = ({ data: raw }) => {
        if (this.socket !== ws) return;
        const packet = JSON.parse(raw);
        if (packet.type === 'error') {
          status.pending = false;
          status.error = packet.error;
          this.reconnecting = false;
          ws.onclose = null;
          ws.close();
          this.socket = null;
          if (app.g.s.online) this.leave(true);
          app.modal('join');
          app.refresh();
          return;
        }
        if (packet.type === 'welcome') {
          if (!app.g.s.online) app.save();
          const back = this.reconnecting;
          this.reconnecting = false;
          this.delay = 0;
          this.token = packet.token || data.token;
          Object.assign(status, { connected: true, pending: false, hasKey: true, error: '', recover: false });
          try {
            localStorage.setItem(tokenKey, this.token);
          } catch {
            status.noStorage = true;
          }
          if (!back) {
            app.clear();
            app.modal('');
            app.ui.speed = 1;
            app.ui.paused = false;
            app.view.effects.length = 0;
            app.debt = 0;
          }
          this.tweens.clear();
          app.g.s = packet.state;
          app.g.nav.refresh(app.g.s.buildings);
          if (!back) app.centerHome();
          status.read = app.g.s.feed.at(-1)?.id || 0;
          app.refresh();
          app.toast(
            back
              ? '已重连，世界进度已同步'
              : status.noStorage
                ? '请在领主面板备份恢复码'
                : '已进入共享世界 · 城镇将持续经营'
          );
          return;
        }
        if (packet.type === 'state') this.update(packet);
      };
      ws.onclose = () => {
        if (this.socket !== ws) return;
        status.connected = status.pending = false;
        this.requests.clear();
        if (app.g.s.online && this.token) {
          this.reconnecting = true;
          this.delay = Math.min(12000, this.delay ? this.delay * 1.7 : 800);
          this.retry = setTimeout(() => this.connect({ token: this.token }, true), this.delay);
          app.toast('连接中断，正在重连…', true);
        } else {
          status.error = '暂时连不上世界服务，请稍后重试';
        }
        app.refresh();
      };
    }
    leave(keepError = false) {
      const app = this.app;
      clearTimeout(this.retry);
      this.reconnecting = false;
      this.requests.clear();
      this.tweens.clear();
      if (this.socket) {
        this.socket.onclose = null;
        this.socket.close();
        this.socket = null;
      }
      this.status.connected = this.status.pending = false;
      if (!keepError) this.status.error = '';
      if (app.g.s.online) app.restore('auto');
      else app.modal('');
      app.refresh();
    }
    update({ state, removed, events, acks }) {
      const app = this.app,
        s = app.g.s;
      const before = s.revision;
      const gone = new Set(removed);
      for (const id of gone) this.tweens.delete(id);
      const now = performance.now();
      for (const group of ['buildings', 'units', 'guests']) {
        if (!state[group] && !removed.length) continue;
        const rows = s[group].filter((o) => !gone.has(o.id)),
          byId = new Map(rows.map((o) => [o.id, o]));
        for (const next of state[group] || []) {
          const old = byId.get(next.id);
          if (!old) {
            rows.push(next);
            continue;
          }
          const { x, y } = old;
          if (group !== 'buildings') {
            this.tweens.delete(next.id);
            const d = Math.hypot(next.x - x, next.y - y);
            if (d > 0 && d < 64) {
              this.tweens.set(next.id, { old, x, y, tx: next.x, ty: next.y, start: now });
              next.x = x;
              next.y = y;
            }
          }
          for (const key of Object.keys(old)) if (!Object.hasOwn(next, key)) delete old[key];
          Object.assign(old, next);
        }
        s[group] = rows;
        delete state[group];
      }
      Object.assign(s, state);
      if (before !== s.revision) app.g.nav.refresh(s.buildings);
      if (app.ui.modal === 'members') this.status.read = s.feed.at(-1)?.id || 0;
      for (const [key, data] of events) if (!document.hidden) app.g.on(key, data);
      for (const ack of acks) {
        const request = this.requests.get(ack.seq);
        this.requests.delete(ack.seq);
        if (ack.ok && request) request(ack);
      }
      if (acks.length || removed.length) app.refresh();
    }
    animate(t) {
      for (const [id, f] of this.tweens) {
        const k = Math.max(0, Math.min(1, (t - f.start) / 100));
        f.old.x = f.x + (f.tx - f.x) * k;
        f.old.y = f.y + (f.ty - f.y) * k;
        if (k === 1) this.tweens.delete(id);
      }
    }
    send(cmd, done) {
      if (!this.status.connected || this.socket?.readyState !== WebSocket.OPEN) {
        this.app.toast('连接尚未恢复，请稍后再试', true);
        return false;
      }
      const seq = ++this.seq;
      if (done) this.requests.set(seq, done);
      this.socket.send(JSON.stringify({ ...cmd, type: 'cmd', seq }));
      return true;
    }
    order(group, dest) {
      const cmd = { ids: ids(group) };
      if (dest === 'hold') cmd.op = 'hold';
      else if (dest.enemy) {
        cmd.op = 'attack';
        cmd.id = dest.id;
      } else Object.assign(cmd, { op: 'move', x: dest.x, y: dest.y });
      return this.send(cmd);
    }
    action(key, id, obj, units) {
      const app = this.app,
        { ui, g } = app,
        n = Number(id),
        s = g.s;
      const close = () => app.modal('');
      switch (key) {
        case 'join':
          this.status.recover = false;
          this.status.error = '';
          app.modal('join');
          break;
        case 'recover':
          this.status.recover = !this.status.recover;
          this.status.error = '';
          break;
        case 'rejoin':
          this.connect({ token: this.token });
          break;
        case 'solo':
          this.leave();
          break;
        case 'members':
          this.status.read = s.feed.at(-1)?.id || 0;
          app.modal('members');
          break;
        case 'identity':
          app.modal('identity');
          break;
        case 'copykey': {
          const input = $('#my-code');
          input.select();
          if (!document.execCommand('copy')) app.toast('请复制选中的恢复码');
          else app.toast('恢复码已复制，请妥善保管');
          break;
        }
        case 'visit': {
          const hall = s.buildings.find((b) => b.owner === n && b.kind === 'hall');
          if (hall) {
            close();
            app.select([hall], true);
          }
          break;
        }
        case 'pin': {
          const entry = s.feed.find((m) => m.id === n);
          if (!entry || entry.x === undefined) break;
          ui.marker = s.buildings.find((b) => b.enemy && b.x === entry.x && b.y === entry.y) || {
            x: entry.x,
            y: entry.y,
          };
          app.modal('atlas');
          break;
        }
        case 'signal':
          this.send({ op: 'signal', id: obj?.id }, () => app.toast('已向所有领主发出集结信号'));
          break;
        case 'aid':
          this.send({ op: 'aid', id: n }, () => app.toast('已送出 50 金币'));
          break;
        case 'pause':
        case 'speed':
        case 'save':
        case 'reset':
        case 'restart':
        case 'load':
          if (!s.online) return false;
          app.toast('多人世界持续运行，进度由服务器保存');
          break;
        default: {
          if (!s.online) return false;
          const cmd = { op: key, id: obj?.id };
          let done;
          switch (key) {
            case 'confirm':
              if (ui.modal !== 'sell') return true;
              cmd.op = 'sell';
              done = () => {
                close();
                app.clear();
              };
              break;
            case 'train':
            case 'research':
            case 'main':
            case 'power':
            case 'retrain':
              cmd.kind = id;
              if (key === 'retrain' || key === 'power') done = close;
              if (key === 'main') done = () => app.toast('主修已切换为' + Valley.CIV[id].name);
              break;
            case 'auto':
              cmd.value = !obj?.auto;
              break;
            case 'cancel':
            case 'rate':
              cmd.n = n;
              break;
            case 'skill':
              if (!g.own(obj) || obj.w) return true;
              cmd.op = obj.skills.includes(n) ? 'cast' : 'learn';
              cmd.n = n;
              break;
            case 'upgrade':
            case 'repair':
              break;
            case 'hold':
              if (units.length === 1 && obj.order?.type === 'hold') cmd.op = 'release';
              else cmd.ids = ids(units);
              break;
            case 'transit': {
              const team = units.length ? units : g.allies;
              cmd.ids = ids(team);
              cmd.n = n;
              done = () => {
                close();
                app.select(team, true);
              };
              break;
            }
            default:
              return false;
          }
          this.send(cmd, done);
        }
      }
      app.refresh();
      return true;
    }
  }
  Valley.Live = Live;
})();
