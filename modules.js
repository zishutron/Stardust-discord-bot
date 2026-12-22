/* ═══════════════════════════════════════════════════════════
   STARDUST — Dashboard modules (v1)
   Log channels, AutoMod rules, Level gate, Confessions, Bump
   reminder, Partnerships and the Coin gift card.
   Loaded after server.js; fills the empty panels lazily.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var API = window.StardustAPI;
  if (!API) return;
  var GID = new URLSearchParams(window.location.search).get('guild');
  if (!GID) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function toast(msg, type) { if (window.stardustToast) window.stardustToast(msg, type || 'info'); }
  function $(root, sel) { return root.querySelector(sel); }
  function base(path) { return '/api/guilds/' + GID + path; }

  // ── shared data (channels / roles / config), fetched once ──────────────
  var shared = null;
  function loadShared() {
    if (shared) return shared;
    shared = Promise.all([API.request(base('/channels')), API.request(base('/roles')), API.getConfig(GID)])
      .then(function (r) {
        return {
          channels: (r[0].ok && Array.isArray(r[0].data) ? r[0].data : []).filter(function (c) { return c.type === 'text'; }),
          roles: r[1].ok && Array.isArray(r[1].data) ? r[1].data : [],
          config: r[2].ok ? (r[2].data || {}) : {}
        };
      });
    return shared;
  }
  function chanOptions(d) { return d.channels.map(function (c) { return { id: c.id, label: '#' + c.name }; }); }
  function roleOptions(d) { return d.roles.map(function (r) { return { id: r.id, label: '@' + r.name }; }); }

  // ── tiny UI toolkit (re-uses the dashboard's own CSS classes) ──────────
  function head(title, sub) {
    return '<div class="panel-head"><h1 class="panel-title">' + esc(title) + '</h1><p class="panel-sub">' + esc(sub) + '</p></div>';
  }
  function card(title, inner, extra) {
    return '<div class="form-card">' + (title ? '<h3 class="card-h3">' + esc(title) + '</h3>' : '') + (extra || '') + inner + '</div>';
  }
  function row(label, hint, control) {
    return '<div class="form-row"><label class="form-label">' + esc(label) + '</label>' +
      (hint ? '<p class="form-hint">' + esc(hint) + '</p>' : '') + control + '</div>';
  }
  function toggleRow(key, label, hint, on) {
    return '<div class="form-row form-row-toggle"><div><label class="form-label">' + esc(label) + '</label>' +
      (hint ? '<p class="form-hint">' + esc(hint) + '</p>' : '') + '</div>' + toggleBtn(key, on) + '</div>';
  }
  function toggleBtn(key, on) {
    return '<button class="toggle" data-toggle="' + esc(key) + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '"><span class="toggle-knob"></span></button>';
  }
  function select(key, options, value, placeholder) {
    return '<select class="form-select" data-key="' + esc(key) + '"><option value="">' + esc(placeholder || '— Not set —') + '</option>' +
      options.map(function (o) {
        return '<option value="' + esc(o.id) + '"' + (String(o.id) === String(value) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
  }
  function num(key, value, min, max, ph) {
    return '<input type="number" class="form-input" data-key="' + esc(key) + '" min="' + min + '" max="' + max + '" value="' +
      (value == null ? '' : esc(value)) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>';
  }
  function saveBar(id) {
    return '<div class="form-actions-sticky"><button class="btn btn-primary" id="' + id + '">Save changes</button></div>';
  }
  function bindToggles(root) {
    root.querySelectorAll('[data-toggle]').forEach(function (b) {
      b.addEventListener('click', function () { b.setAttribute('aria-checked', b.getAttribute('aria-checked') === 'true' ? 'false' : 'true'); });
    });
  }
  function tval(root, key) { var b = $(root, '[data-toggle="' + key + '"]'); return !!b && b.getAttribute('aria-checked') === 'true'; }
  function val(root, key) { var e = $(root, '[data-key="' + key + '"]'); return e ? e.value : ''; }
  function ival(root, key, fallback) { var v = parseInt(val(root, key), 10); return isNaN(v) ? fallback : v; }
  function nullable(v) { return v === '' ? null : v; }

  // chip picker: pick several channels / roles
  function picker(root, key, options, selected) {
    var el = $(root, '[data-picker="' + key + '"]');
    var chosen = (selected || []).slice();
    var chips = $(el, '.word-chips'), sel = $(el, 'select');
    function label(id) { var o = options.filter(function (x) { return String(x.id) === String(id); })[0]; return o ? o.label : id; }
    function draw() {
      chips.innerHTML = chosen.map(function (id) {
        return '<span class="word-chip">' + esc(label(id)) + ' <button type="button" data-id="' + esc(id) + '" aria-label="Remove">×</button></span>';
      }).join('') || '<span class="form-hint">None</span>';
      chips.querySelectorAll('button[data-id]').forEach(function (b) {
        b.addEventListener('click', function () { chosen = chosen.filter(function (x) { return x !== b.dataset.id; }); draw(); });
      });
    }
    sel.innerHTML = '<option value="">+ Add…</option>' + options.map(function (o) {
      return '<option value="' + esc(o.id) + '">' + esc(o.label) + '</option>';
    }).join('');
    sel.addEventListener('change', function () {
      if (sel.value && chosen.indexOf(sel.value) < 0) chosen.push(sel.value);
      sel.value = ''; draw();
    });
    draw();
    return { get: function () { return chosen.slice(); } };
  }
  function pickerHtml(key) {
    return '<div data-picker="' + key + '"><div class="word-chips" style="margin-bottom:8px"></div><select class="form-select"></select></div>';
  }

  async function patchSection(section, body, okMsg) {
    var res = await API.request(base('/modules/' + section), { method: 'PATCH', body: JSON.stringify(body) });
    if (!res.ok) { toast((res.error && res.error.message) || 'Save failed.', 'error'); return null; }
    toast(okMsg || 'Settings saved.', 'success');
    return res.data;
  }
  async function getSection(section) {
    var res = await API.request(base('/modules/' + section));
    return res.ok ? res.data : null;
  }
  function failed(panel) { panel.innerHTML = head('Could not load', 'The bot did not answer. Reload the page in a few seconds.'); }

  // ═══ LOG CHANNELS ═════════════════════════════════════════
  var LOGS = [
    ['server', 'Server Log', 'Channels, roles, server settings, invites and emojis'],
    ['chat', 'Chat Log', 'Deleted, edited and purged messages'],
    ['member', 'Member Log', 'Joins, leaves, nickname, role, profile picture and username changes'],
    ['voice', 'Voice Log', 'Voice channel joins, leaves and moves'],
    ['mod', 'Mod Log', 'Warns, timeouts, kicks, bans (with case numbers) and coin gifts'],
    ['automod', 'AutoMod Log', 'Messages removed by AutoMod and by the level gate'],
    ['confess', 'Confess Log', 'Every confession, with the author visible to staff']
  ];
  async function initLogs(panel) {
    var d = await loadShared(), s = await getSection('logs');
    if (!s) return failed(panel);
    panel.innerHTML = head('Log Channels', 'Send each type of log to its own channel.') +
      card('Channels', LOGS.map(function (l) {
        return row(l[1], l[2], select(l[0], chanOptions(d), s[l[0]], '— Off —'));
      }).join('')) + saveBar('logsSave');
    $(panel, '#logsSave').addEventListener('click', async function () {
      var body = {}; LOGS.forEach(function (l) { body[l[0]] = nullable(val(panel, l[0])); });
      this.disabled = true; await patchSection('logs', body, 'Log channels saved.'); this.disabled = false;
    });
  }

  // ═══ AUTOMOD RULES ════════════════════════════════════════
  var RULES = [
    ['spam', 'Message spam', 'Too many messages in a short time', 'messages', true],
    ['duplicate', 'Repeated messages', 'The same message again and again', 'copies', true],
    ['links', 'Links', 'Any link that is not on the allowed list', null, false],
    ['invites', 'Discord invites', 'Invite links to other servers', null, false],
    ['mentions', 'Mass mentions', 'Too many users or roles in one message', 'mentions', false],
    ['caps', 'Excessive caps', 'Percentage of capital letters', '% caps', false],
    ['emojis', 'Emoji spam', 'Too many emojis in one message', 'emojis', false],
    ['attachments', 'Attachment spam', 'Too many files in a short time', 'files', true],
    ['newlines', 'Wall of text', 'Too many lines in one message', 'lines', false]
  ];
  async function initAutomod(panel) {
    var d = await loadShared(), s = await getSection('automod');
    if (!s) return failed(panel);
    var cfg = d.config;
    var rows = RULES.map(function (r) {
      var rule = s.rules[r[0]] || {};
      return '<div class="form-row" data-rule="' + r[0] + '" style="border-top:1px solid var(--border,#2a2a3a);padding-top:12px">' +
        '<div class="form-row-toggle" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div><label class="form-label">' + esc(r[1]) +
        '</label><p class="form-hint">' + esc(r[2]) + '</p></div>' + toggleBtn(r[0] + '.on', rule.on) + '</div>' +
        '<div class="form-grid-2" style="margin-top:8px">' +
        (rule.limit != null ? '<div>' + '<label class="form-hint">Limit (' + esc(r[3]) + ')</label>' + num(r[0] + '.limit', rule.limit, 1, 1000) + '</div>' : '') +
        (rule.window != null ? '<div>' + '<label class="form-hint">Within (seconds)</label>' + num(r[0] + '.window', rule.window, 1, 300) + '</div>' : '') +
        '<div><label class="form-hint">Action</label><select class="form-select" data-key="' + r[0] + '.action">' +
        [['delete', 'Delete only'], ['warn', 'Delete + warning'], ['timeout', 'Delete + timeout']].map(function (a) {
          return '<option value="' + a[0] + '"' + (rule.action === a[0] ? ' selected' : '') + '>' + a[1] + '</option>';
        }).join('') + '</select></div></div></div>';
    }).join('');
    panel.innerHTML = head('AutoMod Rules', 'Advanced protection against spam, links, invites and more.') +
      card('General',
        toggleRow('cfg.automod_enabled', 'AutoMod enabled', 'Master switch for every rule and the blocked-word list.', cfg.automod_enabled !== false) +
        toggleRow('cfg.automod_ignore_staff', 'Ignore staff', 'Admins and members with Manage Messages are never punished. Turn off to test with your own account.', cfg.automod_ignore_staff !== false) +
        '<button class="btn btn-secondary" id="amQuick" type="button">Enable all recommended rules</button>') +
      card('Rules', rows) +
      card('Repeat offenders',
        '<p class="form-hint">When a member breaks rules several times in a short time, they are timed out automatically.</p>' +
        '<div class="form-grid-2"><div>' + '<label class="form-hint">Violations (0 = off)</label>' + num('strike_limit', s.strike_limit, 0, 50) + '</div>' +
        '<div><label class="form-hint">Within (minutes)</label>' + num('strike_window_min', Math.round(s.strike_window / 60), 1, 1440) + '</div>' +
        '<div><label class="form-hint">Strike timeout (minutes)</label>' + num('strike_timeout', s.strike_timeout, 1, 40320) + '</div>' +
        '<div><label class="form-hint">"Timeout" action length (minutes)</label>' + num('timeout_minutes', s.timeout_minutes, 1, 40320) + '</div></div>') +
      card('Exemptions',
        row('Exempt channels', 'AutoMod ignores these channels.', pickerHtml('exCh')) +
        row('Exempt roles', 'Members with these roles are ignored.', pickerHtml('exRole')) +
        row('Allowed link domains', 'One per line. Used by the Links rule, e.g. youtube.com',
          '<textarea class="form-textarea" data-key="domains" rows="4" placeholder="youtube.com\ntenor.com">' + esc((s.allowed_domains || []).join('\n')) + '</textarea>')) +
      saveBar('amSave');
    bindToggles(panel);
    var pc = picker(panel, 'exCh', chanOptions(d), s.exempt_channels);
    var pr = picker(panel, 'exRole', roleOptions(d), s.exempt_roles);

    $(panel, '#amQuick').addEventListener('click', function () {
      RULES.forEach(function (r) { $(panel, '[data-toggle="' + r[0] + '.on"]').setAttribute('aria-checked', 'true'); });
      $(panel, '[data-toggle="cfg.automod_enabled"]').setAttribute('aria-checked', 'true');
      toast('All rules switched on. Press Save changes to apply.', 'info');
    });
    $(panel, '#amSave').addEventListener('click', async function () {
      var btn = this; btn.disabled = true;
      var rules = {};
      RULES.forEach(function (r) {
        var o = { on: tval(panel, r[0] + '.on'), action: val(panel, r[0] + '.action') };
        if ($(panel, '[data-key="' + r[0] + '.limit"]')) o.limit = ival(panel, r[0] + '.limit', 1);
        if ($(panel, '[data-key="' + r[0] + '.window"]')) o.window = ival(panel, r[0] + '.window', 1);
        rules[r[0]] = o;
      });
      var body = {
        rules: rules,
        strike_limit: ival(panel, 'strike_limit', 0),
        strike_window: ival(panel, 'strike_window_min', 10) * 60,
        strike_timeout: ival(panel, 'strike_timeout', 30),
        timeout_minutes: ival(panel, 'timeout_minutes', 10),
        exempt_channels: pc.get(), exempt_roles: pr.get(),
        allowed_domains: val(panel, 'domains').split('\n').map(function (x) { return x.trim(); }).filter(Boolean)
      };
      var ok = await patchSection('automod', body, 'AutoMod saved.');
      var c = await API.updateConfig(GID, {
        automod_enabled: tval(panel, 'cfg.automod_enabled'),
        automod_ignore_staff: tval(panel, 'cfg.automod_ignore_staff')
      });
      if (!c.ok) toast((c.error && c.error.message) || 'Could not save the master switches.', 'error');
      else if (d.config) { d.config.automod_enabled = tval(panel, 'cfg.automod_enabled'); d.config.automod_ignore_staff = tval(panel, 'cfg.automod_ignore_staff'); }
      btn.disabled = false; return ok;
    });
  }

  // ═══ LEVEL GATE ═══════════════════════════════════════════
  async function initGate(panel) {
    var d = await loadShared(), s = await getSection('media_gate');
    if (!s) return failed(panel);
    var chOpts = chanOptions(d);
    var overrides = Object.keys(s.channels || {}).map(function (id) {
      return { id: id, media: s.channels[id].media, links: s.channels[id].links };
    });
    function chName(id) { var o = chOpts.filter(function (x) { return x.id === id; })[0]; return o ? o.label : id; }
    panel.innerHTML = head('Level Gate', 'Choose which level members need before they can send media or links. Levels are counted per server.') +
      card('Server default',
        '<div class="form-grid-2"><div>' + row('Level for media', 'Images, videos, GIFs and stickers. 0 = anyone.', num('media_level', s.media_level, 0, 1000)) + '</div>' +
        '<div>' + row('Level for links', 'Any link. 0 = anyone.', num('links_level', s.links_level, 0, 1000)) + '</div></div>') +
      card('Channel rules',
        '<p class="form-hint">Give one channel its own levels. Leave a box empty to use the server default there.</p>' +
        '<div class="form-grid-2"><div>' + select('ovChannel', chOpts, '', 'Choose channel…') + '</div>' +
        '<div class="form-grid-2"><div>' + num('ovMedia', '', 0, 1000, 'Media level') + '</div><div>' + num('ovLinks', '', 0, 1000, 'Links level') + '</div></div></div>' +
        '<div style="margin:10px 0"><button class="btn btn-secondary" id="ovAdd" type="button">Add channel rule</button></div>' +
        '<div id="ovList"></div>') +
      card('Free channels', row('Exempt channels', 'Anyone can send media and links here (for example #memes or #selfies).', pickerHtml('exCh'))) +
      card('Bypass roles', row('Roles that skip the gate', 'For example Booster or VIP. Admins and members with Manage Messages always skip it.', pickerHtml('byRole'))) +
      saveBar('gateSave');
    var pc = picker(panel, 'exCh', chOpts, s.exempt_channels);
    var pr = picker(panel, 'byRole', roleOptions(d), s.bypass_roles);
    var list = $(panel, '#ovList');
    function drawOv() {
      list.innerHTML = overrides.map(function (o, i) {
        return '<div class="lb-row"><div class="lb-name">' + esc(chName(o.id)) + '</div><div class="form-hint" style="flex:1">media ' +
          (o.media == null ? 'default' : 'level ' + o.media) + ' · links ' + (o.links == null ? 'default' : 'level ' + o.links) +
          '</div><button class="btn btn-secondary" data-i="' + i + '" type="button">Remove</button></div>';
      }).join('') || '<div class="empty-mini">No channel rules.</div>';
      list.querySelectorAll('button[data-i]').forEach(function (b) {
        b.addEventListener('click', function () { overrides.splice(parseInt(b.dataset.i, 10), 1); drawOv(); });
      });
    }
    drawOv();
    $(panel, '#ovAdd').addEventListener('click', function () {
      var id = val(panel, 'ovChannel');
      if (!id) return toast('Choose a channel first.', 'error');
      var m = val(panel, 'ovMedia'), l = val(panel, 'ovLinks');
      overrides = overrides.filter(function (o) { return o.id !== id; });
      overrides.push({ id: id, media: m === '' ? null : parseInt(m, 10), links: l === '' ? null : parseInt(l, 10) });
      drawOv();
    });
    $(panel, '#gateSave').addEventListener('click', async function () {
      var ch = {}; overrides.forEach(function (o) { ch[o.id] = { media: o.media, links: o.links }; });
      this.disabled = true;
      await patchSection('media_gate', {
        media_level: ival(panel, 'media_level', 0), links_level: ival(panel, 'links_level', 0),
        channels: ch, exempt_channels: pc.get(), bypass_roles: pr.get()
      }, 'Level gate saved.');
      this.disabled = false;
    });
  }

  // ═══ CONFESSIONS ══════════════════════════════════════════
  async function initConfess(panel) {
    var d = await loadShared(), s = await getSection('confess');
    if (!s) return failed(panel);
    panel.innerHTML = head('Confessions', 'Anonymous confessions, polls and replies with buttons.') +
      card('Settings',
        row('Confession channel', 'Where confessions are posted.', select('channel', chanOptions(d), s.channel, '— Select channel —')) +
        row('Cooldown (seconds)', 'Time a member must wait between submissions.', num('cooldown', s.cooldown, 0, 3600)) +
        toggleRow('log_author', 'Show the author in the Confess Log', 'Lets staff act on abuse. Members are told about this when they submit. Turn off for fully anonymous confessions.', s.log_author)) +
      card('Panel', '<p class="form-hint">Posts the message with the Submit buttons in the confession channel (save first). Every confession also carries the buttons.</p>' +
        '<button class="btn btn-secondary" id="cfPanel" type="button">Post confession panel</button>' +
        '<p class="form-hint" style="margin-top:10px">Blocked members: <b>' + esc(s.banned_count) + '</b>. Manage with /confess-ban and /confess-unban. Set the Confess Log under Log Channels.</p>') +
      saveBar('cfSave');
    bindToggles(panel);
    $(panel, '#cfSave').addEventListener('click', async function () {
      this.disabled = true;
      await patchSection('confess', { channel: nullable(val(panel, 'channel')), cooldown: ival(panel, 'cooldown', 60), log_author: tval(panel, 'log_author') }, 'Confession settings saved.');
      this.disabled = false;
    });
    $(panel, '#cfPanel').addEventListener('click', async function () {
      this.disabled = true;
      var res = await API.request(base('/modules/confess/panel'), { method: 'POST', body: '{}' });
      toast(res.ok ? 'Panel posted.' : ((res.error && res.error.message) || 'Could not post the panel.'), res.ok ? 'success' : 'error');
      this.disabled = false;
    });
  }

  // ═══ BUMP REMINDER ════════════════════════════════════════
  async function initBump(panel) {
    var d = await loadShared(), s = await getSection('bump');
    if (!s) return failed(panel);
    panel.innerHTML = head('Bump Reminder', 'Reminds your server to bump on Disboard every 2 hours.') +
      card('Settings',
        toggleRow('enabled', 'Enable bump reminders', 'After someone uses Disboard\'s /bump, Stardust thanks them and reminds the server 2 hours later.', s.enabled) +
        row('Reminder channel', 'Leave empty to remind in the channel where the bump happened.', select('channel', chanOptions(d), s.channel, '— Same channel as the bump —')) +
        row('Role to ping', 'Optional.', select('role', roleOptions(d), s.role, '— No ping —'))) + saveBar('bpSave');
    bindToggles(panel);
    $(panel, '#bpSave').addEventListener('click', async function () {
      this.disabled = true;
      await patchSection('bump', { enabled: tval(panel, 'enabled'), channel: nullable(val(panel, 'channel')), role: nullable(val(panel, 'role')) }, 'Bump reminder saved.');
      this.disabled = false;
    });
  }

  // ═══ PARTNERSHIPS ═════════════════════════════════════════
  function lbList(rows) {
    if (!rows || !rows.length) return '<div class="empty-mini">No partnerships recorded yet.</div>';
    return '<div class="lb-list">' + rows.map(function (u, i) {
      var cls = i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : '';
      return '<div class="lb-row"><div class="lb-rank ' + cls + '">#' + (i + 1) + '</div><img class="lb-avatar" src="' +
        esc(u.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png') + '" alt=""><div class="lb-name">' + esc(u.name) +
        '</div><div class="lb-balance">' + esc(u.points) + ' pts</div></div>';
    }).join('') + '</div>';
  }
  async function initPartners(panel) {
    var d = await loadShared(), s = await getSection('partner');
    if (!s) return failed(panel);
    panel.innerHTML = head('Partnerships', 'Track partnership points. Record one with /partnership-add.') +
      card('Settings',
        row('Announcement channel', 'Where partnership messages are posted.', select('channel', chanOptions(d), s.channel, '— Select channel —')) +
        row('Partnership manager role', 'Members with this role can use /partnership-add. Admins always can.', select('role', roleOptions(d), s.role, '— Admins only —'))) +
      '<div class="form-card"><div class="card-head"><h3>This week</h3></div><div id="pwWeek"><div class="empty-mini">Loading…</div></div></div>' +
      '<div class="form-card"><div class="card-head"><h3>All time</h3></div><div id="pwAll"></div></div>' + saveBar('ptSave');
    $(panel, '#ptSave').addEventListener('click', async function () {
      this.disabled = true;
      await patchSection('partner', { channel: nullable(val(panel, 'channel')), role: nullable(val(panel, 'role')) }, 'Partnership settings saved.');
      this.disabled = false;
    });
    var lb = await API.request(base('/modules/partner/leaderboard'));
    $(panel, '#pwWeek').innerHTML = lb.ok ? lbList(lb.data.weekly) : '<div class="empty-mini">Could not load.</div>';
    $(panel, '#pwAll').innerHTML = lb.ok ? lbList(lb.data.all_time) : '';
  }

  // ═══ COIN GIFT (injected into the Economy panel) ═════════
  async function initGift(panel) {
    if ($(panel, '#giftCard')) return;
    var me = await API.me();
    var myId = me.ok && me.data ? String(me.data.id) : null;
    var myName = me.ok && me.data ? (me.data.global_name || me.data.username) : 'me';
    var box = document.createElement('div');
    box.className = 'form-card'; box.id = 'giftCard';
    box.innerHTML = '<h3 class="card-h3">Gift coins</h3><p class="form-hint">Give any amount to a member, or to yourself. Every gift is written to the Mod Log. Moderators can use /gift-coins in Discord.</p>' +
      row('Member', 'Search by name or paste a user ID.', '<input type="text" class="form-input" id="gfSearch" placeholder="Start typing a name…" autocomplete="off">' +
        '<div id="gfResults"></div><div id="gfPicked" class="form-hint" style="margin-top:6px"></div>') +
      '<div class="form-grid-2"><div>' + row('Amount', '', '<input type="number" class="form-input" id="gfAmount" min="1" max="1000000000" placeholder="e.g. 5000">') + '</div>' +
      '<div>' + row('Note (optional)', '', '<input type="text" class="form-input" id="gfReason" maxlength="200" placeholder="Event prize">') + '</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" id="gfSend" type="button">Gift coins</button>' +
      (myId ? '<button class="btn btn-secondary" id="gfSelf" type="button">Pick myself</button>' : '') + '</div>';
    var anchor = $(panel, '.form-actions-sticky');
    panel.insertBefore(box, anchor);

    var picked = null, timer = null;
    var results = $(box, '#gfResults'), pickedEl = $(box, '#gfPicked');
    function pick(id, name) { picked = { id: id, name: name }; pickedEl.innerHTML = 'Selected: <b>' + esc(name) + '</b>'; results.innerHTML = ''; }
    $(box, '#gfSearch').addEventListener('input', function () {
      var q = this.value.trim(); clearTimeout(timer);
      if (/^\d{15,21}$/.test(q)) { pick(q, 'User ' + q); return; }
      if (q.length < 2) { results.innerHTML = ''; return; }
      timer = setTimeout(async function () {
        var r = await API.request(base('/members/search?q=' + encodeURIComponent(q)));
        var list = r.ok && Array.isArray(r.data) ? r.data : [];
        results.innerHTML = list.length ? '<div class="lb-list">' + list.map(function (m) {
          return '<div class="lb-row" style="cursor:pointer" data-id="' + esc(m.id) + '" data-name="' + esc(m.display_name) + '"><img class="lb-avatar" src="' + esc(m.avatar) +
            '" alt=""><div class="lb-name">' + esc(m.display_name) + ' <span class="form-hint">@' + esc(m.name) + '</span></div></div>';
        }).join('') + '</div>' : '<div class="empty-mini">No members found.</div>';
        results.querySelectorAll('[data-id]').forEach(function (r2) {
          r2.addEventListener('click', function () { pick(r2.dataset.id, r2.dataset.name); });
        });
      }, 300);
    });
    var self = $(box, '#gfSelf');
    if (self) self.addEventListener('click', function () { pick(myId, myName + ' (you)'); });
    $(box, '#gfSend').addEventListener('click', async function () {
      var amount = parseInt($(box, '#gfAmount').value, 10);
      if (!picked) return toast('Choose a member first.', 'error');
      if (!amount || amount < 1) return toast('Enter an amount of 1 or more.', 'error');
      if (amount >= 1000000 && !window.confirm('Give ' + amount.toLocaleString() + ' coins to ' + picked.name + '?')) return;
      this.disabled = true;
      var res = await API.request(base('/coins/gift'), { method: 'POST', body: JSON.stringify({ user_id: picked.id, amount: amount, reason: $(box, '#gfReason').value.trim() }) });
      this.disabled = false;
      if (!res.ok) return toast((res.error && res.error.message) || 'Gift failed.', 'error');
      toast('Gave ' + res.data.amount.toLocaleString() + ' coins to ' + res.data.name + '.', 'success');
      $(box, '#gfAmount').value = ''; $(box, '#gfReason').value = '';
    });
  }

  // ── lazy start: initialise a panel the first time it becomes active ──
  var INITS = { logchannels: initLogs, automodrules: initAutomod, levelgate: initGate, confess: initConfess, bump: initBump, partners: initPartners, economy: initGift };
  var done = {};
  function maybeInit(panel) {
    var name = panel.getAttribute('data-panel');
    if (!INITS[name] || done[name] || !panel.classList.contains('active')) return;
    done[name] = true;
    if (name !== 'economy') panel.innerHTML = '<div class="empty-mini">Loading…</div>';
    Promise.resolve(INITS[name](panel)).catch(function (e) {
      console.error('[modules]', name, e);
      done[name] = false;
      if (name !== 'economy') failed(panel);
    });
  }
  function start() {
    var obs = new MutationObserver(function (list) { list.forEach(function (m) { maybeInit(m.target); }); });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      obs.observe(p, { attributes: true, attributeFilter: ['class'] });
      maybeInit(p);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
