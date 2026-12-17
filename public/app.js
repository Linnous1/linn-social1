const TEXT = {
  my: { name: 'အမည်', password: 'စကားဝှက် (၆ လုံးနှင့်အထက်)', login: 'ဝင်ရန်', register: 'အကောင့်ဖွင့်ရန်', logout: 'ထွက်ရန်', send: 'ပို့မည်', posts: 'ပို့စ်', chats: 'အဖွဲ့ Chat', videos: 'ဗီဒီယို', offline: 'Host နှင့် မချိတ်ဆက်နိုင်ပါ', online: 'Host နှင့် ချိတ်ဆက်ထားသည်', del: 'ဖျက်', block: 'ပိတ်ပင်', download: 'Download' },
  en: { name: 'Name', password: 'Password (6+ characters)', login: 'Log in', register: 'Sign up', logout: 'Log out', send: 'Send', posts: 'Posts', chats: 'Group chat', videos: 'Videos', offline: 'Cannot reach Host', online: 'Connected to Host', del: 'Delete', block: 'Block', download: 'Download' }
};
const $ = s => document.querySelector(s);
let lang = localStorage.lang || 'my';
let token = localStorage.token || '';
let tab = 'posts';
let state = null;
let last = '';

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text; // textContent keeps user text from running as HTML
  if (cls) e.className = cls;
  return e;
}

function translate() {
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = TEXT[lang][e.dataset.t]);
  $('#name').placeholder = TEXT[lang].name;
  $('#password').placeholder = TEXT[lang].password;
  $('#lang').textContent = lang === 'my' ? 'English' : 'မြန်မာ';
}

async function call(path, data) {
  const res = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { authorization: token },
    body: data ? JSON.stringify(data) : undefined
  });
  const out = await res.json();
  if (!res.ok) {
    if (res.status === 401 && path !== 'login') logout();
    throw new Error(out.error);
  }
  return out;
}

function show(inside) {
  $('#auth').hidden = inside;
  $('#app').hidden = !inside;
  $('#logout').hidden = !inside;
}

function logout() {
  token = '';
  localStorage.removeItem('token');
  state = null;
  last = '';
  $('#who').textContent = '';
  show(false);
}

function render() {
  if (!state) return;
  const t = TEXT[lang];
  $('#who').textContent = state.me.name + (state.me.role === 'host' ? ' (Host)' : '');
  for (const id of ['posts', 'chats', 'videos']) $('#' + id).hidden = id !== tab;
  $('#composer').hidden = tab === 'videos';
  // Redraw only on change, so a playing video is not reset.
  const key = JSON.stringify([state, lang]);
  if (key === last) return;
  const videosChanged = !last || JSON.stringify(JSON.parse(last)[0].videos) !== JSON.stringify(state.videos) || JSON.parse(last)[1] !== lang;
  last = key;

  for (const type of ['posts', 'chats']) {
    const items = type === 'posts' ? [...state[type]].reverse() : state[type];
    $('#' + type).replaceChildren(...items.map(item => {
      const card = el('div', '', 'card');
      card.append(el('small', item.name + ' · ' + new Date(item.time).toLocaleTimeString()), el('div', item.text));
      if (state.me.role === 'host') {
        for (const [label, block] of [[t.del, false], [t.block, true]]) {
          const b = el('button', label);
          b.onclick = () => call('moderate', { type, id: item.id, block }).then(refresh).catch(e => alert(e.message));
          card.append(b);
        }
      }
      return card;
    }));
  }

  if (!videosChanged) return;
  $('#videos').replaceChildren(...state.videos.map(file => {
    const card = el('div', '', 'card');
    const url = '/media/' + encodeURIComponent(file) + '?token=' + token;
    const video = el('video');
    video.controls = true;
    video.preload = 'none';
    video.src = url;
    const link = el('a', t.download);
    link.href = url;
    link.download = file;
    card.append(el('div', file), video, link);
    return card;
  }));
}

async function refresh() {
  if (!token) return;
  try {
    state = await call('state');
    $('#status').textContent = TEXT[lang].online;
    show(true);
    render();
  } catch (e) {
    $('#status').textContent = TEXT[lang].offline;
  }
}

$('#auth').onsubmit = async e => {
  e.preventDefault();
  $('#error').textContent = '';
  try {
    const out = await call(e.submitter.value, { name: $('#name').value, password: $('#password').value });
    token = localStorage.token = out.token;
    $('#password').value = '';
    refresh();
  } catch (err) {
    $('#error').textContent = err.message;
  }
};
$('#composer').onsubmit = async e => {
  e.preventDefault();
  try {
    await call(tab, { text: $('#text').value });
    $('#text').value = '';
    refresh();
  } catch (err) {
    alert(err.message);
  }
};
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  tab = b.dataset.tab;
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  render();
});
$('#lang').onclick = () => { lang = localStorage.lang = lang === 'my' ? 'en' : 'my'; translate(); render(); };
$('#logout').onclick = logout;

translate();
refresh();
setInterval(refresh, 3000);
