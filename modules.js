/* ═══════════════════════════════════════════════════════════
   STARDUST — Dashboard modules (v2)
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
    var wordsGet = await initWordsCard(panel, s);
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
        rules: rules, words: wordsGet(),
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
  // ═══ v4 helpers ═══════════════════════════════════════════
  function memberSearch(box, labelText) {
    box.innerHTML = '<input type="text" class="form-input" data-ms="q" placeholder="Start typing a name or paste a user ID…" autocomplete="off">' +
      '<div data-ms="res"></div><div data-ms="picked" class="form-hint" style="margin-top:6px">' + esc(labelText || '') + '</div>';
    var picked = null, timer = null, res = $(box, '[data-ms="res"]'), pk = $(box, '[data-ms="picked"]');
    function pick(id, name) { picked = { id: id, name: name }; pk.innerHTML = 'Selected: <b>' + esc(name) + '</b>'; res.innerHTML = ''; }
    $(box, '[data-ms="q"]').addEventListener('input', function () {
      var q = this.value.trim(); clearTimeout(timer);
      if (/^\d{15,21}$/.test(q)) { pick(q, 'User ' + q); return; }
      if (q.length < 2) { res.innerHTML = ''; return; }
      timer = setTimeout(async function () {
        var r = await API.request(base('/members/search?q=' + encodeURIComponent(q)));
        var list = r.ok && Array.isArray(r.data) ? r.data : [];
        res.innerHTML = list.length ? '<div class="lb-list">' + list.map(function (m) {
          return '<div class="lb-row" style="cursor:pointer" data-id="' + esc(m.id) + '" data-name="' + esc(m.display_name) + '"><img class="lb-avatar" src="' + esc(m.avatar) +
            '" alt=""><div class="lb-name">' + esc(m.display_name) + ' <span class="form-hint">@' + esc(m.name) + '</span></div></div>';
        }).join('') + '</div>' : '<div class="empty-mini">No members found.</div>';
        res.querySelectorAll('[data-id]').forEach(function (r2) { r2.addEventListener('click', function () { pick(r2.dataset.id, r2.dataset.name); }); });
      }, 300);
    });
    return { get: function () { return picked; } };
  }
  function opt(list, value) {
    return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  function plainSelect(key, list, value) { return '<select class="form-select" data-key="' + esc(key) + '">' + opt(list, value) + '</select>'; }
  function hourList() { var a = []; for (var h = 0; h < 24; h++) a.push([h, (h < 10 ? '0' : '') + h + ':00']); return a; }
  function tzList() {
    var a = [];
    for (var t = -12; t <= 14; t += 0.5) {
      var ab = Math.abs(t), hh = Math.floor(ab), mm = ab - hh ? '30' : '00';
      a.push([t, 'UTC' + (t < 0 ? '−' : '+') + hh + ':' + mm]);
    }
    return a;
  }
  function uploadRow(id, ph) {
    return '<div class="image-input-row"><input type="text" class="form-input" id="' + id + '" placeholder="' + esc(ph || 'https://… or upload') + '">' +
      '<label class="btn btn-secondary upload-btn"><input type="file" accept="image/*" class="upload-input" data-target="' + id + '" hidden>Upload</label></div>';
  }

  // ═══ PARTNERSHIPS (auto mode) ═════════════════════════════
  async function initPartners(panel) {
    var d = await loadShared(), s = await getSection('partner');
    if (!s) return failed(panel);
    panel.innerHTML = head('Partnerships', 'Post a partner invite in the partnership channel and Stardust records the points and thanks you automatically.') +
      card('Automatic mode',
        toggleRow('auto', 'Automatic partnership tracking', 'A manager posts a Discord invite in the channel below (and pings the partnership role if you set one). Stardust checks the invite, adds the points, and replies with the thank-you message and rankings.', s.auto !== false) +
        row('Partnership channel', 'Where managers post partner invites. The thank-you message is sent here.', select('channel', chanOptions(d), s.channel, '— Select channel —')) +
        row('Partnership manager role', 'Members with this role can record partnerships. Admins and Manage Server always can.', select('role', roleOptions(d), s.role, '— Admins only —')) +
        row('Role that must be pinged (optional)', 'If set, an invite only counts when the message pings this role, like the "@partnership" ping. Leave empty to count every invite from a manager.', select('trigger_role', roleOptions(d), s.trigger_role, '— No ping needed —')) +
        '<div class="form-grid-2"><div>' + row('Points per partnership', '', num('points', s.points, 1, 50)) + '</div>' +
        '<div>' + row('Same server again after (days)', 'Blocks double counting. 0 = allow always.', num('dup_days', s.dup_days, 0, 365)) + '</div></div>') +
      '<div class="form-card"><div class="card-head"><h3>This week</h3></div><div id="pwWeek"><div class="empty-mini">Loading…</div></div></div>' +
      '<div class="form-card"><div class="card-head"><h3>All time</h3></div><div id="pwAll"></div></div>' + saveBar('ptSave');
    bindToggles(panel);
    $(panel, '#ptSave').addEventListener('click', async function () {
      this.disabled = true;
      await patchSection('partner', { auto: tval(panel, 'auto'), channel: nullable(val(panel, 'channel')), role: nullable(val(panel, 'role')),
        trigger_role: nullable(val(panel, 'trigger_role')), points: ival(panel, 'points', 1), dup_days: ival(panel, 'dup_days', 30) }, 'Partnership settings saved.');
      this.disabled = false;
    });
    var lb = await API.request(base('/modules/partner/leaderboard'));
    $(panel, '#pwWeek').innerHTML = lb.ok ? lbList(lb.data.weekly) : '<div class="empty-mini">Could not load.</div>';
    $(panel, '#pwAll').innerHTML = lb.ok ? lbList(lb.data.all_time) : '';
  }

  // ═══ AUTO-ROLE ════════════════════════════════════════════
  async function initAutorole(panel) {
    var d = await loadShared(), s = await getSection('autorole');
    if (!s) return failed(panel);
    panel.innerHTML = head('Auto-Role', 'Give new members their starter roles the moment they join.') +
      card('Settings',
        toggleRow('enabled', 'Enable auto-role', 'My role must be above the roles you pick (Server Settings → Roles) and I need Manage Roles.', s.enabled) +
        toggleRow('wait_screening', 'Wait for rules screening', 'If your server uses Membership Screening, give the roles only after the member accepts the rules.', s.wait_screening !== false) +
        row('Roles for members', 'Up to 10 roles.', pickerHtml('roles')) +
        row('Roles for bots', 'Optional — roles given to bots that are added.', pickerHtml('botRoles'))) + saveBar('arSave');
    bindToggles(panel);
    var pr = picker(panel, 'roles', roleOptions(d), s.roles), pb = picker(panel, 'botRoles', roleOptions(d), s.bot_roles);
    $(panel, '#arSave').addEventListener('click', async function () {
      this.disabled = true;
      await patchSection('autorole', { enabled: tval(panel, 'enabled'), wait_screening: tval(panel, 'wait_screening'), roles: pr.get(), bot_roles: pb.get() }, 'Auto-role saved.');
      this.disabled = false;
    });
  }

  // ═══ REACTION ROLES ═══════════════════════════════════════
  async function initReactionRoles(panel) {
    var d = await loadShared(), s = await getSection('reaction_roles');
    if (!s) return failed(panel);
    var panels = (s.panels || []).slice(), ro = roleOptions(d), co = chanOptions(d);
    function render() {
      panel.innerHTML = head('Reaction Roles', 'Members react with an emoji to get a role — and lose it when they remove the reaction.') +
        (panels.length ? panels.map(function (p, pi) {
          return '<div class="form-card" data-p="' + pi + '"><h3 class="card-h3">Panel ' + (pi + 1) + (p.message_id ? ' · posted' : ' · not posted yet') + '</h3>' +
            '<div class="form-grid-2"><div>' + row('Channel', 'Where the panel message is posted.', select('p' + pi + '.channel', co, p.channel_id, '— Select channel —')) + '</div>' +
            '<div>' + row('Type', '', plainSelect('p' + pi + '.mode', [['normal', 'Normal — any number of roles'], ['unique', 'Unique — only one role at a time']], p.mode)) + '</div></div>' +
            '<div class="form-grid-2"><div>' + row('Title', '', '<input type="text" class="form-input" data-key="p' + pi + '.title" maxlength="100" value="' + esc(p.title) + '">') + '</div>' +
            '<div>' + row('Color', '', '<input type="color" class="form-input" data-key="p' + pi + '.color" value="' + esc(p.color || '#5865F2') + '" style="height:42px;padding:4px">') + '</div></div>' +
            row('Description', 'Shown above the list of emojis.', '<textarea class="form-textarea" rows="2" maxlength="500" data-key="p' + pi + '.desc">' + esc(p.description) + '</textarea>') +
            '<label class="form-label">Emoji → role</label><p class="form-hint">Type or paste an emoji (Windows: Win + . · Mac: Ctrl + Cmd + Space). Custom server emoji look like &lt;:name:123456789012345678&gt;.</p>' +
            '<div data-items="' + pi + '">' + (p.items || []).map(function (it, ii) {
              return '<div class="form-grid-2" style="align-items:center;margin-bottom:6px" data-i="' + ii + '"><input type="text" class="form-input" data-key="p' + pi + '.e' + ii + '" value="' + esc(it.emoji) + '" maxlength="40" placeholder="😀" style="font-size:20px">' +
                '<div style="display:flex;gap:6px">' + select('p' + pi + '.r' + ii, ro, it.role_id, 'Choose role…') + '<button class="btn btn-secondary" type="button" data-del="' + pi + ':' + ii + '">×</button></div></div>';
            }).join('') + '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn btn-secondary" type="button" data-add="' + pi + '">+ Add emoji</button>' +
            '<button class="btn btn-primary" type="button" data-post="' + pi + '">Save &amp; ' + (p.message_id ? 'update' : 'post') + ' panel</button>' +
            '<button class="btn btn-secondary" type="button" data-rm="' + pi + '">Delete panel</button></div></div>';
        }).join('') : card('', '<div class="empty-mini">No panels yet. Create one, add your emojis and roles, then post it.</div>')) +
        '<div class="form-actions-sticky"><button class="btn btn-secondary" id="rrNew" type="button">+ New panel</button> <button class="btn btn-primary" id="rrSave" type="button">Save all</button></div>';
      wire();
    }
    function collect() {
      return panels.map(function (p, pi) {
        var items = [];
        (p.items || []).forEach(function (it, ii) {
          items.push({ emoji: val(panel, 'p' + pi + '.e' + ii).trim(), role_id: val(panel, 'p' + pi + '.r' + ii) });
        });
        return { id: p.id, channel_id: val(panel, 'p' + pi + '.channel'), mode: val(panel, 'p' + pi + '.mode'), title: val(panel, 'p' + pi + '.title'),
          color: val(panel, 'p' + pi + '.color'), description: val(panel, 'p' + pi + '.desc'), items: items, message_id: p.message_id };
      });
    }
    async function save() {
      var data = await patchSection('reaction_roles', { panels: collect() }, 'Reaction roles saved.');
      if (data) { panels = data.panels; render(); }
      return data;
    }
    function wire() {
      $(panel, '#rrNew').addEventListener('click', function () {
        panels = collect(); if (panels.length >= 10) return toast('Maximum of 10 panels.', 'error');
        panels.push({ id: null, channel_id: '', mode: 'normal', title: 'Pick your roles', description: '', color: '#5865F2', items: [{ emoji: '', role_id: '' }] }); render();
      });
      $(panel, '#rrSave').addEventListener('click', async function () { this.disabled = true; await save(); this.disabled = false; });
      panel.querySelectorAll('[data-add]').forEach(function (b) { b.addEventListener('click', function () {
        panels = collect(); var p = panels[+b.dataset.add]; if (p.items.length >= 20) return toast('Maximum of 20 emojis per panel.', 'error'); p.items.push({ emoji: '', role_id: '' }); render();
      }); });
      panel.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () {
        panels = collect(); var a = b.dataset.del.split(':'); panels[+a[0]].items.splice(+a[1], 1); render();
      }); });
      panel.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () {
        if (!window.confirm('Delete this panel? The message already posted in Discord stays — delete it there yourself.')) return;
        panels = collect(); panels.splice(+b.dataset.rm, 1); save();
      }); });
      panel.querySelectorAll('[data-post]').forEach(function (b) { b.addEventListener('click', async function () {
        var pi = +b.dataset.post; b.disabled = true;
        var data = await save();
        if (data) {
          var id = data.panels[pi] && data.panels[pi].id;
          var res = await API.request(base('/modules/reaction_roles/' + id + '/post'), { method: 'POST', body: '{}' });
          if (res.ok) { toast('Panel posted in Discord.', 'success'); var again = await getSection('reaction_roles'); if (again) { panels = again.panels; render(); } }
          else toast((res.error && res.error.message) || 'Could not post the panel.', 'error');
        }
        b.disabled = false;
      }); });
    }
    render();
  }

  // ═══ BIRTHDAYS ════════════════════════════════════════════
  async function initBirthday(panel) {
    var d = await loadShared(), s = await getSection('birthday');
    if (!s) return failed(panel);
    var images = (s.images || []).slice();
    panel.innerHTML = head('Birthdays', 'Stardust wishes members on the anniversary of the day their Discord account was created.') +
      card('Settings',
        toggleRow('enabled', 'Enable birthday wishes', 'Discord does not share real birthdays, so Stardust uses each member\'s account creation date (their "Discord birthday").', s.enabled) +
        row('Birthday channel', 'Where the wishes are posted.', select('channel', chanOptions(d), s.channel, '— Select channel —')) +
        '<div class="form-grid-2"><div>' + row('Post at', 'Hour of the day (in the time zone on the right).', plainSelect('hour', hourList(), s.hour)) + '</div>' +
        '<div>' + row('Time zone', '', plainSelect('tz', tzList(), s.tz)) + '</div></div>') +
      card('Wish message',
        toggleRow('use_embed', 'Send as a fancy embed', 'Turn off for a plain text message.', s.use_embed !== false) +
        toggleRow('ping', 'Ping the member', 'The mention is placed outside the embed so it really notifies.', s.ping !== false) +
        row('Title', 'Embed title.', '<input type="text" class="form-input" data-key="title" maxlength="100" value="' + esc(s.title) + '">') +
        row('Message', 'Placeholders: {member} {name} {server} {age} {ordinal} {date}   ({age} = years since the account was created, {date} = creation date)',
          '<textarea class="form-textarea" rows="5" maxlength="1500" data-key="message">' + esc(s.message) + '</textarea>') +
        row('Embed color', '', '<input type="color" class="form-input" data-key="color" value="' + esc(s.color || '#F1C40F') + '" style="height:42px;padding:4px;max-width:120px">')) +
      card('Images / GIFs', '<p class="form-hint">Add one or more. If you add several, a random one is used each time.</p>' +
        uploadRow('bdImg') + '<div style="margin:8px 0"><button class="btn btn-secondary" id="bdAddImg" type="button">Add image</button></div><div id="bdImgs"></div>') +
      '<div class="form-card"><h3 class="card-h3">Preview</h3><div id="bdPrev"></div></div>' +
      '<div class="form-card"><h3 class="card-h3">Coming up</h3><div id="bdNext"><div class="empty-mini">Loading…</div></div></div>' +
      '<div class="form-actions-sticky"><button class="btn btn-secondary" id="bdTest" type="button">Send test wish</button> <button class="btn btn-primary" id="bdSave" type="button">Save changes</button></div>';
    bindToggles(panel);
    function drawImgs() {
      $(panel, '#bdImgs').innerHTML = images.map(function (u, i) {
        return '<div class="lb-row"><img class="lb-avatar" src="' + esc(u) + '" alt="" style="border-radius:8px;object-fit:cover"><div class="lb-name" style="overflow:hidden;text-overflow:ellipsis">' + esc(u) +
          '</div><button class="btn btn-secondary" type="button" data-i="' + i + '">Remove</button></div>';
      }).join('') || '<div class="empty-mini">No image — the wish is sent without one.</div>';
      panel.querySelectorAll('#bdImgs button[data-i]').forEach(function (b) { b.addEventListener('click', function () { images.splice(+b.dataset.i, 1); drawImgs(); preview(); }); });
    }
    function preview() {
      var msg = val(panel, 'message').replace(/\{member\}/g, '@Member').replace(/\{name\}/g, 'Member').replace(/\{server\}/g, 'Your Server')
        .replace(/\{age\}/g, '3').replace(/\{ordinal\}/g, '3rd').replace(/\{date\}/g, '15 June 2023');
      var col = val(panel, 'color') || '#F1C40F';
      $(panel, '#bdPrev').innerHTML = tval(panel, 'use_embed')
        ? '<div style="border-left:4px solid ' + esc(col) + ';background:rgba(255,255,255,.04);border-radius:8px;padding:12px 14px;max-width:460px"><b>' + esc(val(panel, 'title')) +
          '</b><div style="white-space:pre-wrap;margin-top:6px">' + esc(msg) + '</div>' + (images[0] ? '<img src="' + esc(images[0]) + '" alt="" style="max-width:100%;border-radius:8px;margin-top:8px">' : '') + '</div>'
        : '<div style="white-space:pre-wrap">' + esc(msg) + '</div>' + (images[0] ? '<img src="' + esc(images[0]) + '" alt="" style="max-width:320px;border-radius:8px;margin-top:8px">' : '');
    }
    drawImgs(); preview();
    ['message', 'title', 'color'].forEach(function (k) { $(panel, '[data-key="' + k + '"]').addEventListener('input', preview); });
    panel.querySelectorAll('[data-toggle]').forEach(function (b) { b.addEventListener('click', preview); });
    $(panel, '#bdAddImg').addEventListener('click', function () {
      var u = $(panel, '#bdImg').value.trim();
      if (!/^https:\/\/\S+$/.test(u)) return toast('Paste or upload an image first (link must start with https://).', 'error');
      if (images.length >= 10) return toast('Maximum of 10 images.', 'error');
      images.push(u); $(panel, '#bdImg').value = ''; drawImgs(); preview();
    });
    async function save() {
      return patchSection('birthday', { enabled: tval(panel, 'enabled'), channel: nullable(val(panel, 'channel')), hour: ival(panel, 'hour', 9),
        tz: parseFloat(val(panel, 'tz')) || 0, title: val(panel, 'title'), message: val(panel, 'message'), images: images,
        use_embed: tval(panel, 'use_embed'), ping: tval(panel, 'ping'), color: val(panel, 'color') }, 'Birthday settings saved.');
    }
    $(panel, '#bdSave').addEventListener('click', async function () { this.disabled = true; await save(); this.disabled = false; });
    $(panel, '#bdTest').addEventListener('click', async function () {
      this.disabled = true;
      if (await save()) {
        var r = await API.request(base('/modules/birthday/test'), { method: 'POST', body: '{}' });
        toast(r.ok ? 'Test wish sent to the birthday channel.' : ((r.error && r.error.message) || 'Could not send the test.'), r.ok ? 'success' : 'error');
      }
      this.disabled = false;
    });
    var up = await API.request(base('/modules/birthday/upcoming'));
    $(panel, '#bdNext').innerHTML = up.ok && up.data.length ? '<div class="lb-list">' + up.data.map(function (u) {
      return '<div class="lb-row"><img class="lb-avatar" src="' + esc(u.avatar) + '" alt=""><div class="lb-name">' + esc(u.name) + '</div><div class="lb-balance">' +
        esc(u.days === 0 ? 'today' : 'in ' + u.days + ' d') + ' · ' + esc(u.years) + ' yrs</div></div>';
    }).join('') + '</div>' : '<div class="empty-mini">No members found.</div>';
  }

  // ═══ LEVEL ROLES ══════════════════════════════════════════
  async function initLevelRoles(panel) {
    var d = await loadShared(), s = await getSection('level_roles');
    if (!s) return failed(panel);
    var rows = (s.roles || []).slice(), ro = roleOptions(d);
    function render() {
      panel.innerHTML = head('Level Roles', 'Reward members with a role when they reach a level — for example level 5 → Regular Member.') +
        card('Mode', row('When a member reaches a new role level', '', plainSelect('mode', [['stack', 'Keep every role they earned'], ['replace', 'Keep only the highest role (replace the old one)']], s.mode))) +
        card('Roles', '<div id="lrRows">' + rows.map(function (r, i) {
          return '<div class="form-grid-2" style="align-items:center;margin-bottom:6px"><div style="display:flex;gap:8px;align-items:center"><span class="form-hint">Level</span>' +
            '<input type="number" class="form-input" min="1" max="1000" data-key="l' + i + '" value="' + esc(r.level) + '" style="max-width:120px"></div>' +
            '<div style="display:flex;gap:6px">' + select('r' + i, ro, r.role_id, 'Choose role…') + '<button class="btn btn-secondary" type="button" data-del="' + i + '">×</button></div></div>';
        }).join('') + '</div><button class="btn btn-secondary" id="lrAdd" type="button">+ Add level role</button>' +
        '<p class="form-hint" style="margin-top:10px">My role must be above these roles. Roles are given on level-up; use the button below to give them to members who already reached the level.</p>') +
        '<div class="form-actions-sticky"><button class="btn btn-secondary" id="lrSync" type="button">Give roles to everyone now</button> <button class="btn btn-primary" id="lrSave" type="button">Save changes</button></div>';
      $(panel, '#lrAdd').addEventListener('click', function () { rows = collect(); if (rows.length >= 40) return toast('Maximum of 40.', 'error'); rows.push({ level: (rows.length ? rows[rows.length - 1].level + 5 : 5), role_id: '' }); render(); });
      panel.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () { rows = collect(); rows.splice(+b.dataset.del, 1); render(); }); });
      $(panel, '#lrSave').addEventListener('click', async function () { this.disabled = true; await save(); this.disabled = false; });
      $(panel, '#lrSync').addEventListener('click', async function () {
        this.disabled = true;
        if (await save()) {
          toast('Syncing roles… this can take a while on big servers.', 'info');
          var r = await API.request(base('/modules/level_roles/sync'), { method: 'POST', body: '{}' });
          toast(r.ok ? 'Updated roles for ' + r.data.updated + ' member(s).' : ((r.error && r.error.message) || 'Sync failed.'), r.ok ? 'success' : 'error');
        }
        this.disabled = false;
      });
    }
    function collect() { return rows.map(function (r, i) { return { level: ival(panel, 'l' + i, 1), role_id: val(panel, 'r' + i) }; }); }
    async function save() {
      var data = await patchSection('level_roles', { mode: val(panel, 'mode'), roles: collect() }, 'Level roles saved.');
      if (data) { s = data; rows = data.roles.slice(); render(); }
      return data;
    }
    render();
  }

  // ═══ REWARD RANKS ═════════════════════════════════════════
  async function initRankLadder(panel) {
    var D = await loadShared(), s = await getSection('ranks');
    if (!s) return failed(panel);
    var tiers = (s.tiers || []).slice();
    function render() {
      panel.innerHTML = head('Reward Ranks', 'Members climb from Rookie to Legend by levelling up. Each new rank pays a coin bonus and shows on the /rank card.') +
        card('Settings', toggleRow('enabled', 'Pay coin bonuses for new ranks', 'Ranks always show on the rank card; this controls the coin reward.', s.enabled !== false) +
          toggleRow('announce', 'Announce promotions', 'Posts a message when a member earns a new rank.', s.announce !== false) +
          row('Rank announcement channel', 'Where promotions are posted. Leave empty to use the level-up channel.', select('channel', chanOptions(D), s.channel, '— Level-up channel —'))) +
        card('Rank ladder' + (s.is_default ? ' (default)' : ' (custom)'), '<p class="form-hint">Each rank starts at the level shown. Edit the names, levels, colors and bonuses, or add your own.</p>' +
          '<div id="rkRows">' + tiers.map(function (t, i) {
            return '<div class="form-grid-2" style="align-items:center;margin-bottom:6px;grid-template-columns:1.4fr .8fr 70px 1fr 40px"><input type="text" class="form-input" maxlength="24" data-key="n' + i + '" value="' + esc(t.name) + '">' +
              '<input type="number" class="form-input" min="1" max="1000" data-key="l' + i + '" value="' + esc(t.level) + '" title="Level">' +
              '<input type="color" class="form-input" data-key="c' + i + '" value="' + esc(t.color) + '" style="height:42px;padding:4px">' +
              '<input type="number" class="form-input" min="0" max="10000000" data-key="b' + i + '" value="' + esc(t.bonus) + '" title="Coin bonus"><button class="btn btn-secondary" type="button" data-del="' + i + '">×</button></div>';
          }).join('') + '</div><p class="form-hint">Columns: name · level needed · color · coin bonus</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" id="rkAdd" type="button">+ Add rank</button><button class="btn btn-secondary" id="rkReset" type="button">Reset to default ladder</button></div>') +
        saveBar('rkSave');
      bindToggles(panel);
      $(panel, '#rkAdd').addEventListener('click', function () { tiers = collect(); if (tiers.length >= 30) return toast('Maximum of 30 ranks.', 'error'); tiers.push({ name: 'New rank', level: (tiers.length ? tiers[tiers.length - 1].level + 5 : 1), color: '#FFFFFF', bonus: 0 }); render(); });
      panel.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () { tiers = collect(); tiers.splice(+b.dataset.del, 1); render(); }); });
      $(panel, '#rkReset').addEventListener('click', async function () {
        if (!window.confirm('Go back to the default ladder?')) return;
        var d = await patchSection('ranks', { tiers: null }, 'Default ladder restored.'); if (d) { s = d; tiers = d.tiers.slice(); render(); }
      });
      $(panel, '#rkSave').addEventListener('click', async function () {
        this.disabled = true;
        var d = await patchSection('ranks', { enabled: tval(panel, 'enabled'), announce: tval(panel, 'announce'), channel: nullable(val(panel, 'channel')), tiers: collect() }, 'Reward ranks saved.');
        if (d) { s = d; tiers = d.tiers.slice(); render(); } else this.disabled = false;
      });
    }
    function collect() { return tiers.map(function (t, i) { return { name: val(panel, 'n' + i), level: ival(panel, 'l' + i, 1), color: val(panel, 'c' + i).toUpperCase(), bonus: ival(panel, 'b' + i, 0) }; }); }
    render();
  }

  // ═══ AUTOMOD: blocked-word punishment card (added to the rules panel) ═══
  async function initWordsCard(panel, s) {
    var w = s.words || {};
    var box = document.createElement('div');
    box.className = 'form-card'; box.id = 'wordsCard';
    box.innerHTML = '<h3 class="card-h3">Blocked words — punishment</h3><p class="form-hint">What happens when someone uses a word from your blocked-word list (AutoMod tab). The message is always deleted.</p>' +
      row('Punishment', '', plainSelect('w.action', [['', 'Use the AutoMod tab setting'], ['delete', 'Delete only'], ['warn', 'Delete + warning (recorded as a case)'], ['timeout', 'Delete + timeout'],
        ['kick', 'Delete + kick'], ['ban', 'Delete + ban']], w.action || '')) +
      '<div class="form-grid-2"><div>' + row('Timeout length (minutes)', 'Only for the timeout punishment. Empty = use the general timeout length.', num('w.timeout', w.timeout_minutes, 1, 40320)) + '</div></div>' +
      toggleRow('w.dm', 'Send a private warning (DM)', 'The member gets a direct message explaining what happened (before a kick or ban).', !!w.dm) +
      row('DM text', 'Placeholders: {member} {server} {action}', '<textarea class="form-textarea" rows="3" maxlength="500" data-key="w.dmtext" placeholder="You used a word that is not allowed in {server}, so {action}.">' + esc(w.dm_text || '') + '</textarea>');
    var anchor = $(panel, '.form-actions-sticky');
    panel.insertBefore(box, anchor);
    bindToggles(box);
    return function () {
      return { action: nullable(val(box, 'w.action')), timeout_minutes: val(box, 'w.timeout') === '' ? null : ival(box, 'w.timeout', 10), dm: tval(box, 'w.dm'), dm_text: val(box, 'w.dmtext') };
    };
  }

  // ═══ MODERATION ACTIONS + CASES ═══════════════════════════
  async function initModActions(panel) {
    var d = await loadShared();
    panel.innerHTML = head('Moderation Actions', 'Warn, time out, kick, ban or change roles without leaving the dashboard. Every action is logged as a case.') +
      card('Take action',
        row('Member', '', '<div id="maMember"></div>') +
        '<div class="form-grid-2"><div>' + row('Action', '', plainSelect('action', [['warn', 'Warn'], ['timeout', 'Timeout'], ['untimeout', 'Remove timeout'], ['kick', 'Kick'], ['ban', 'Ban'],
          ['unban', 'Unban (by user ID)'], ['role_add', 'Add a role'], ['role_remove', 'Remove a role']], 'warn')) + '</div>' +
        '<div id="maMinWrap">' + row('Timeout length (minutes)', '', num('minutes', 10, 1, 40320)) + '</div>' +
        '<div id="maRoleWrap">' + row('Role', '', select('role', roleOptions(d), '', 'Choose role…')) + '</div></div>' +
        row('Reason', 'Saved in the case and the audit log.', '<input type="text" class="form-input" data-key="reason" maxlength="300" placeholder="Reason">') +
        '<button class="btn btn-primary" id="maGo" type="button">Apply action</button>') +
      '<div class="form-card"><h3 class="card-h3">Recent cases</h3><div id="maCases"><div class="empty-mini">Loading…</div></div></div>';
    var ms = memberSearch($(panel, '#maMember'));
    function toggleFields() {
      var a = val(panel, 'action');
      $(panel, '#maMinWrap').style.display = a === 'timeout' ? '' : 'none';
      $(panel, '#maRoleWrap').style.display = a === 'role_add' || a === 'role_remove' ? '' : 'none';
    }
    $(panel, '[data-key="action"]').addEventListener('change', toggleFields); toggleFields();
    async function cases() {
      var r = await API.request(base('/moderation/cases'));
      $(panel, '#maCases').innerHTML = r.ok && r.data.length ? '<div class="lb-list">' + r.data.slice(0, 30).map(function (c) {
        return '<div class="lb-row"><div class="lb-rank">#' + esc(c.n) + '</div><div class="lb-name" style="flex:1"><b>' + esc(c.action) + '</b> · ' + esc(c.user_name) +
          '<div class="form-hint">' + esc(c.reason) + ' — by ' + esc(c.mod_name) + ' · ' + esc(new Date(c.ts * 1000).toLocaleString()) + '</div></div></div>';
      }).join('') + '</div>' : '<div class="empty-mini">No cases yet.</div>';
    }
    cases();
    $(panel, '#maGo').addEventListener('click', async function () {
      var m = ms.get(), a = val(panel, 'action');
      if (!m) return toast('Choose a member first.', 'error');
      if ((a === 'kick' || a === 'ban' || a === 'unban') && !window.confirm('Really ' + a + ' ' + m.name + '?')) return;
      var body = { user_id: m.id, action: a, reason: val(panel, 'reason') };
      if (a === 'timeout') body.minutes = ival(panel, 'minutes', 10);
      if (a === 'role_add' || a === 'role_remove') { body.role_id = val(panel, 'role'); if (!body.role_id) return toast('Choose a role.', 'error'); }
      this.disabled = true;
      var r = await API.request(base('/moderation/action'), { method: 'POST', body: JSON.stringify(body) });
      this.disabled = false;
      toast(r.ok ? r.data.message : ((r.error && r.error.message) || 'Action failed.'), r.ok ? 'success' : 'error');
      if (r.ok) cases();
    });
  }

  // ═══ COMMANDS ═════════════════════════════════════════════
  async function initCommands(panel) {
    var r = await API.request(base('/commands'));
    if (!r.ok) return failed(panel);
    var list = r.data;
    panel.innerHTML = head('Commands', 'Every slash command of Stardust. Switch off the ones you do not want on this server.') +
      '<div class="form-card"><input type="text" class="form-input" id="cmQ" placeholder="Search commands…" style="margin-bottom:10px">' +
      '<div class="lb-list" id="cmList"></div></div>' + saveBar('cmSave');
    function draw() {
      var q = $(panel, '#cmQ').value.trim().toLowerCase();
      $(panel, '#cmList').innerHTML = list.filter(function (c) { return !q || c.name.indexOf(q) >= 0 || (c.description || '').toLowerCase().indexOf(q) >= 0; }).map(function (c) {
        return '<div class="lb-row" style="gap:12px"><div class="lb-name" style="flex:1"><b>/' + esc(c.name) + '</b>' + (c.staff ? ' <span class="form-hint">staff</span>' : '') +
          '<div class="form-hint">' + esc(c.description) + '</div></div>' + (c.protected ? '<span class="form-hint">always on</span>' : toggleBtn('c.' + c.name, c.enabled)) + '</div>';
      }).join('') || '<div class="empty-mini">Nothing found.</div>';
      bindToggles(panel);
      panel.querySelectorAll('[data-toggle^="c."]').forEach(function (b) {
        b.addEventListener('click', function () { var n = b.dataset.toggle.slice(2); list.forEach(function (c) { if (c.name === n) c.enabled = b.getAttribute('aria-checked') === 'true'; }); });
      });
    }
    $(panel, '#cmQ').addEventListener('input', draw); draw();
    $(panel, '#cmSave').addEventListener('click', async function () {
      this.disabled = true;
      var res = await API.request(base('/commands'), { method: 'PATCH', body: JSON.stringify({ disabled: list.filter(function (c) { return !c.enabled && !c.protected; }).map(function (c) { return c.name; }) }) });
      toast(res.ok ? 'Commands saved.' : ((res.error && res.error.message) || 'Save failed.'), res.ok ? 'success' : 'error');
      this.disabled = false;
    });
  }

  // ═══ SHOP EDITOR ══════════════════════════════════════════
  async function initShop(panel) {
    var d = await loadShared(), s = await getSection('shop');
    if (!s) return failed(panel);
    var items = (s.items || []).slice(), ro = roleOptions(d), filter = '';
    var RAR = [['rare', 'Rare'], ['epic', 'Epic'], ['legendary', 'Legendary'], ['mythic', 'Mythic'], ['divine', 'Divine']];
    var TYP = [['badge', 'Name badge'], ['role', 'Server role'], ['collectible', 'Collectible']];
    function render() {
      var q = filter.toLowerCase();
      panel.innerHTML = head('Shop', 'Members open /shop in Discord to browse these items. Badges appear after the buyer\'s name; role items give a role; collectibles are only for show.') +
        card('Settings',
          toggleRow('enabled', 'Shop open', 'Turn off to close /shop and /buy on this server.', s.enabled !== false) +
          '<div class="form-grid-2"><div>' + row('Badges worn at once', 'How many badges a member can show after their name (1–5).', num('max_equipped', s.max_equipped, 1, 5)) + '</div></div>') +
        '<div class="form-card"><h3 class="card-h3">Items (' + items.length + ')' + (s.is_default ? ' — default catalog' : '') + '</h3>' +
        '<p class="form-hint">Prices are in coins. Default items start at 300,000 so they stay rare — change anything you like. Symbol = emoji shown after the name.</p>' +
        '<input type="text" class="form-input" id="shQ" placeholder="Search items…" value="' + esc(filter) + '" style="margin-bottom:10px">' +
        '<div id="shRows">' + items.map(function (it, i) {
          if (q && (it.name + ' ' + (it.category || '')).toLowerCase().indexOf(q) < 0) return '';
          return '<div class="form-card" style="padding:12px;margin:8px 0" data-it="' + i + '"><div class="form-grid-2" style="grid-template-columns:70px 1.6fr 1fr 1fr;gap:8px;align-items:center">' +
            '<input type="text" class="form-input" data-key="s' + i + '" maxlength="8" value="' + esc(it.symbol) + '" style="font-size:20px;text-align:center" title="Symbol">' +
            '<input type="text" class="form-input" data-key="n' + i + '" maxlength="28" value="' + esc(it.name) + '" placeholder="Name">' +
            '<input type="number" class="form-input" data-key="p' + i + '" min="1" value="' + esc(it.price) + '" title="Price">' + plainSelect('r' + i, RAR, it.rarity) + '</div>' +
            '<div class="form-grid-2" style="grid-template-columns:1fr 1fr 1fr 40px;gap:8px;margin-top:8px;align-items:center">' +
            '<input type="text" class="form-input" data-key="c' + i + '" maxlength="20" value="' + esc(it.category) + '" placeholder="Category">' + plainSelect('t' + i, TYP, it.type) +
            (it.type === 'role' ? select('x' + i, ro, it.role_id, 'Choose role…') : '<span class="form-hint">' + (it.type === 'badge' ? 'worn after the name' : 'display only') + '</span>') +
            '<button class="btn btn-secondary" type="button" data-del="' + i + '">×</button></div>' +
            '<input type="text" class="form-input" data-key="d' + i + '" maxlength="120" value="' + esc(it.desc) + '" placeholder="Description" style="margin-top:8px"></div>';
        }).join('') + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-secondary" id="shAdd" type="button">+ Add item</button>' +
        '<button class="btn btn-secondary" id="shReset" type="button">Reset to default catalog</button></div></div>' + saveBar('shSave');
      bindToggles(panel); wire();
    }
    function collect() {
      return items.map(function (it, i) {
        if (!$(panel, '[data-key="n' + i + '"]')) return it;   // hidden by the search filter
        var typ = val(panel, 't' + i), o = { id: it.id, name: val(panel, 'n' + i), symbol: val(panel, 's' + i), price: ival(panel, 'p' + i, 1), rarity: val(panel, 'r' + i),
          category: val(panel, 'c' + i), type: typ, desc: val(panel, 'd' + i) };
        if (typ === 'role') o.role_id = $(panel, '[data-key="x' + i + '"]') ? val(panel, 'x' + i) : it.role_id;
        return o;
      });
    }
    function wire() {
      $(panel, '#shQ').addEventListener('input', function () { items = collect(); filter = this.value; render(); var q = $(panel, '#shQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); });
      panel.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () { items = collect(); items.splice(+b.dataset.del, 1); render(); }); });
      panel.querySelectorAll('select[data-key^="t"]').forEach(function (sel) { sel.addEventListener('change', function () { items = collect(); render(); }); });
      $(panel, '#shAdd').addEventListener('click', function () {
        items = collect(); if (items.length >= 60) return toast('Maximum of 60 items.', 'error');
        items.unshift({ id: null, name: 'New item', symbol: '✨', price: 300000, rarity: 'rare', category: 'General', type: 'badge', desc: '' }); filter = ''; render();
      });
      $(panel, '#shReset').addEventListener('click', async function () {
        if (!window.confirm('Replace your item list with the default catalog? Members keep what they already bought.')) return;
        var r = await patchSection('shop', { items: null }, 'Default catalog restored.'); if (r) { s = r; items = r.items.slice(); render(); }
      });
      $(panel, '#shSave').addEventListener('click', async function () {
        this.disabled = true;
        var r = await patchSection('shop', { enabled: tval(panel, 'enabled'), max_equipped: ival(panel, 'max_equipped', 3), items: collect() }, 'Shop saved.');
        if (r) { s = r; items = r.items.slice(); render(); } else this.disabled = false;
      });
    }
    render();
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
  var INITS = { logchannels: initLogs, automodrules: initAutomod, levelgate: initGate, confess: initConfess, bump: initBump, partners: initPartners, economy: initGift,
    autorole: initAutorole, reactionroles: initReactionRoles, birthday: initBirthday, levelroles: initLevelRoles, rankladder: initRankLadder, modactions: initModActions, commandsmgr: initCommands, shop: initShop };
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
