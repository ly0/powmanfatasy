'use strict';
(() => {
  const { restore, $ } = Bell;
  const slot = 'bell.party.v1';
  const remember = (entry) => {
    try {
      if (entry) sessionStorage.setItem(slot, JSON.stringify(entry));
      else sessionStorage.removeItem(slot);
    } catch {}
  };
  class Party {
    constructor(app) {
      this.a = app;
      this.sequence = 0;
      this.attempts = 0;
      this.resume = null;
      this.ws = null;
    }
    async discover() {
      const a = this.a;
      if (!a.networked) return;
      try {
        const response = await fetch('/health', { cache: 'no-store' });
        if (!response.ok) throw Error();
        const info = await response.json();
        a.invite = !!info.invite;
        if (info.lanHost && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
          this.lanHost = info.lanHost;
        if (a.invite && a.layer === 'party') a.ui.renderPop();
        if (info.partySize !== 4) throw Error();
      } catch {
        a.networked = false;
        return;
      }
      let data;
      try {
        data = JSON.parse(sessionStorage.getItem(slot));
      } catch {}
      if (data && (!a.joinCode || a.joinCode === data.code) && !a.s) {
        this.resume = data;
        a.show('recover');
        this.connect({ op: 'resume', ...data });
      } else if (a.joinCode && !a.s) a.show('party');
    }
    inviteUrl() {
      const link = new URL(location.pathname, location.origin);
      if (this.lanHost) link.host = this.lanHost;
      link.hash = 'join=' + this.a.room.code;
      return link;
    }
    async drawCode(canvas) {
      const link = this.inviteUrl();
      try {
        if (!window.qrcode) {
          this.qrLoading ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/room-qr.js';
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
          await this.qrLoading;
        }
        if (!canvas.isConnected) return;
        const qr = window.qrcode(0, 'M');
        qr.addData(link.href);
        qr.make();
        const size = qr.getModuleCount(),
          scale = 6;
        canvas.width = canvas.height = (size + 8) * scale;
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#091629';
        for (let row = 0; row < size; row++)
          for (let col = 0; col < size; col++) {
            if (qr.isDark(row, col)) context.fillRect((col + 4) * scale, (row + 4) * scale, scale, scale);
          }
        canvas.hidden = false;
      } catch {
        this.qrLoading = null;
        canvas.hidden = true;
      }
    }
    connect(payload) {
      const a = this.a;
      clearTimeout(this.retry);
      if (this.ws) {
        this.ws.onclose = null;
        this.ws.close();
      }
      const url = new URL('/party', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = (this.ws = new WebSocket(url));
      ws.onopen = () => {
        if (this.ws === ws) ws.send(JSON.stringify(payload));
      };
      ws.onmessage = (e) => {
        if (this.ws !== ws) return;
        const msg = JSON.parse(e.data);
        if (msg.type === 'replaced') {
          // A duplicated browser tab can inherit sessionStorage. Let only
          // the new tab drive the hero, never reconnect the two in a loop.
          this.leave();
          a.home();
          a.toast('角色已在另一个页面进入房间');
          return;
        }
        if (msg.type === 'refused') {
          if (payload.op === 'resume' && a.layer === 'recover') {
            this.leave();
            a.home();
            a.toast(msg.error);
          } else if (!a.room) {
            this.leave();
            const tip = $('#entry-error');
            if (tip) tip.textContent = msg.error;
          } else a.toast(msg.error);
          return;
        }
        if (msg.type === 'joined') {
          a.me = msg.id;
          this.resume = { token: msg.token, code: msg.code };
          this.attempts = this.sequence = 0;
          remember(this.resume);
          if (a.joinCode) {
            a.joinCode = '';
            history.replaceState(null, '', location.pathname + location.search);
          }
        }
        if (msg.type === 'lobby') {
          const back = a.layer === 'recover';
          if (a.layer === 'share' && a.room) {
            const added = msg.players.find((p) => !a.room.players.some((q) => q.id === p.id));
            if (added) a.toast(added.name + ' 已入队 · ' + msg.players.length + '/4');
          }
          a.room = msg;
          const person = msg.players.find((p) => p.id === a.me);
          a.hero = person.hero;
          a.nick = person.name;
          a.savePrefs();
          if (!msg.running) {
            a.s = null;
            a.ui.home();
            if (!['select', 'share'].includes(a.layer)) a.show('lobby');
          } else if (a.layer === 'score' && !back) a.ui.renderPop();
          return;
        }
        if (msg.type === 'frame' && msg.round === a.room?.round) {
          const first = !a.s || a.layer === 'recover';
          a.s = restore(msg.state);
          if (first) a.enter();
          a.events(msg.events);
          a.checkScore();
        }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.resume) {
          a.show('recover');
          this.retry = setTimeout(
            () => this.connect({ op: 'resume', ...this.resume }),
            Math.min(5500, 450 * 1.55 ** this.attempts++)
          );
        } else a.toast('连接失败，请重新加入');
      };
    }
    command(data) {
      if (this.ws?.readyState !== WebSocket.OPEN) return false;
      this.ws.send(JSON.stringify({ ...data, seq: ++this.sequence, round: this.a.room?.round }));
      return true;
    }
    leave() {
      clearTimeout(this.retry);
      if (this.ws) {
        this.ws.onclose = null;
        if (this.a.room) this.command({ op: 'leave' });
        this.ws.close();
        this.ws = null;
      }
      this.resume = null;
      this.a.room = null;
      remember(null);
    }
  }
  Bell.Party = Party;
})();
