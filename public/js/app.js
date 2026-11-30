// ChatGPT Legacy front end. Markup and class names mirror chat.openai.com as served on Dec 2, 2022
// (build 1fc9535ae72011bd); the styled-components class hashes are kept so the original CSS applies as-is.
(() => {
  'use strict';

  const I = window.ICONS;
  const boot = JSON.parse(document.getElementById('bootstrap').textContent);
  const root = document.getElementById('__next');

  const FOOTER = 'Free Research Preview: ChatGPT is optimized for dialogue. Our goal is to make AI systems more natural to interact with, and your feedback will help us improve our systems and make them safer.';
  const GENERIC_ERROR = 'An error occurred. If this issue persists please contact us through our help center at help.openai.com.';
  const MANAGE_USAGE_URL = 'https://chatgpt.com/settings/usage';
  const REPO_URL = 'https://github.com/dan2756/chatgpt-legacy';
  const EXAMPLES = [
    'Explain quantum computing in simple terms',
    'Got any creative ideas for a 10 year old’s birthday?',
    'How do I make an HTTP request in Javascript?',
  ];
  const CAPABILITIES = [
    'Remembers what user said earlier in the conversation',
    'Allows user to provide follow-up corrections',
    'Trained to decline inappropriate requests',
  ];
  const LIMITATIONS = [
    'May occasionally generate incorrect information',
    'May occasionally produce harmful instructions or biased content',
    'Limited knowledge of world and events after 2021',
  ];

  const storage = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isDark = () => document.documentElement.classList.contains('dark');

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(path, {
      method,
      headers: { 'x-legacy-csrf': boot.csrf, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || GENERIC_ERROR), { terminal: data.terminal });
    return data;
  }

  // The fixed banner from _app (_app__AlertWrapper), used for sign-in problems.
  function showAlert(message, kind = 'warning') {
    document.querySelector('.excuTy')?.remove();
    const colors = kind === 'danger' ? 'border-red-500 bg-red-500/80' : 'border-orange-500 bg-orange-500/80';
    const wrap = document.createElement('div');
    wrap.className = '_app__AlertWrapper-sc-11darqx-0 excuTy';
    wrap.innerHTML = `<div class="px-6 py-3 rounded-md inline-flex flex-row border pointer-events-auto flex ${colors}" role="alert"><div class="flex gap-2">${esc(message)}<button>${I.close('w-4 h-4')}</button></div></div>`;
    wrap.querySelector('button').addEventListener('click', () => wrap.remove());
    document.body.appendChild(wrap);
  }

  // ---------------------------------------------------------------- Modal (headlessui Dialog look)

  function openModal({ icon = '', iconClass = '', title, body, actions, onMount, onClose }) {
    const el = document.createElement('div');
    el.className = 'relative z-50';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `
      <div class="fixed inset-0 bg-gray-500/75 transition-opacity dark:bg-gray-800/75"></div>
      <div class="fixed inset-0 z-10 overflow-y-auto">
        <div class="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0" data-modal-backdrop>
          <div class="relative transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all dark:bg-gray-900 sm:my-8 sm:w-full sm:max-w-lg sm:p-6">
            <div class="sm:flex sm:items-start">
              ${icon ? `<div class="mx-auto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full sm:mx-0 sm:h-10 sm:w-10 ${iconClass}">${icon}</div>` : ''}
              <div class="mt-3 w-full text-center sm:mt-0 ${icon ? 'sm:ml-4' : ''} sm:text-left">
                <h3 class="text-lg font-medium leading-6 text-gray-900 dark:text-gray-200">${esc(title)}</h3>
                <div class="mt-2">${body}</div>
              </div>
            </div>
            <div class="mt-5 flex flex-row-reverse gap-3 sm:mt-4">${actions}</div>
          </div>
        </div>
      </div>`;
    const close = () => {
      el.remove();
      document.removeEventListener('keydown', onKey);
      onClose?.();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', (e) => {
      if (e.target.matches('[data-modal-backdrop]') || e.target.closest('[data-modal-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    onMount?.(el, close);
    return close;
  }

  // ---------------------------------------------------------------- Login

  function renderLogin() {
    root.innerHTML = `
      <div class="AuthPage-sc-1h33emj-0 dRJcBi">
        <div class="AuthPage__AuthPageContent-sc-1h33emj-1 ccUOIt">
          <div class="AuthPage__AuthPageHeaderContainer-sc-1h33emj-2 ddPTvX">${I.openai('')}</div>
          <div class="mb-2 text-center">Welcome to ChatGPT Legacy</div>
          <div class="mb-4 text-center" id="auth-subtitle">Log in with your ChatGPT account to continue</div>
          <div class="flex flex-row gap-3" id="auth-actions">
            ${boot.features?.chatgptSignIn
              ? `<a class="btn flex gap-2 justify-center btn-primary" data-oai-siwc-button href="/auth/chatgpt?csrf=${encodeURIComponent(boot.csrf)}">${I.openai('w-4 h-4')}Sign in with ChatGPT</a>`
              : `<button class="btn flex gap-2 justify-center btn-primary" id="siwc-desktop-only">${I.openai('w-4 h-4')}Sign in with ChatGPT</button>`}
            <button class="btn flex gap-2 justify-center btn-primary" id="use-api-key">${I.key('w-4 h-4')}Use API key</button>
          </div>
          <div class="legacy-disclaimer">Unofficial fan project, not affiliated with OpenAI. <a href="${REPO_URL}" target="_blank" rel="noreferrer" class="underline">Source</a></div>
        </div>
      </div>`;

    root.querySelector('#use-api-key').addEventListener('click', renderApiKeyForm);
    root.querySelector('#siwc-desktop-only')?.addEventListener('click', () => {
      showAlert(`Sign in with ChatGPT works in the desktop version: OpenAI only allows it from your own computer. Run "npx github:dan2756/chatgpt-legacy", or use an API key here.`);
    });
    const params = new URLSearchParams(location.search);
    if (params.get('error')) {
      showAlert(params.get('error'), 'danger');
      history.replaceState(null, '', '/auth/login');
    }
  }

  function renderApiKeyForm() {
    root.querySelector('#auth-subtitle').textContent = 'Enter an OpenAI API key to continue';
    const actions = root.querySelector('#auth-actions');
    actions.outerHTML = `
      <form class="flex w-full flex-col gap-3" id="api-key-form" autocomplete="off">
        <input type="password" name="apiKey" spellcheck="false" placeholder="sk-..." class="legacy-input" required>
        <div class="flex flex-row justify-center gap-3">
          <button type="submit" class="btn flex gap-2 justify-center btn-primary">Continue</button>
          <button type="button" class="btn flex gap-2 justify-center btn-neutral" id="api-key-back">Back</button>
        </div>
        <div class="text-center text-xs text-gray-500 dark:text-gray-400">${boot.features?.hosted
          ? 'The key is kept in an encrypted cookie in this browser and only passes through this site on its way to OpenAI. It is never stored on the server.'
          : 'The key is kept on this computer and is never sent to the browser again.'}</div>
      </form>`;
    const form = root.querySelector('#api-key-form');
    const input = form.querySelector('input');
    input.focus();
    root.querySelector('#api-key-back').addEventListener('click', renderLogin);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try {
        await api('/api/auth/apikey', { method: 'POST', body: { apiKey: input.value } });
        location.href = '/chat';
      } catch (err) {
        showAlert(err.message, 'danger');
        button.disabled = false;
      }
    });
  }

  // ---------------------------------------------------------------- Chat state

  const state = {
    session: boot.session,
    models: [],
    modelsError: null,
    model: storage.get('legacy.model'),
    persona: storage.get('legacy.persona') === '1',
    tree: loadTree(),
    generating: null,
    editing: null,
    stick: true,
  };

  function emptyTree() {
    return { root: { id: 'root', children: [], selected: 0 } };
  }

  function loadTree() {
    try {
      const tree = JSON.parse(storage.get('legacy.thread'));
      if (tree?.root) return tree;
    } catch { /* corrupt or missing thread */ }
    return emptyTree();
  }

  const saveTree = () => storage.set('legacy.thread', JSON.stringify(state.tree));

  function addNode(parentId, data) {
    const node = { id: crypto.randomUUID(), parent: parentId, children: [], selected: 0, ...data };
    const parent = state.tree[parentId];
    state.tree[node.id] = node;
    parent.children.push(node.id);
    parent.selected = parent.children.length - 1;
    return node;
  }

  function currentPath() {
    const path = [];
    let node = state.tree.root;
    while (node.children.length) {
      node = state.tree[node.children[Math.min(node.selected, node.children.length - 1)]];
      path.push(node);
    }
    return path;
  }

  function pathTo(id) {
    const path = [];
    for (let node = state.tree[id]; node && node.id !== 'root'; node = state.tree[node.parent]) path.unshift(node);
    return path;
  }

  const currentModel = () => state.models.find((m) => m.id === state.model);

  // ---------------------------------------------------------------- Markdown

  window.marked.setOptions({ gfm: true, breaks: false });
  const BLOCK_PARENTS = new Set(['UL', 'OL', 'LI', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR']);

  function codeBlock(code) {
    const lang = (code.className.match(/language-([\w+#.-]+)/) || [])[1];
    const text = code.textContent.replace(/\n$/, '');
    let html;
    let langClass = lang ? `language-${lang}` : '';
    try {
      if (lang && window.hljs.getLanguage(lang)) {
        html = window.hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
      } else {
        const auto = window.hljs.highlightAuto(text);
        html = auto.value;
        if (!lang && auto.language) langClass = `language-${auto.language}`;
      }
    } catch {
      html = esc(text);
    }
    return `<div class="CodeSnippet__Wrapper-sc-1ifybgh-0 ekUQru"><div class="CodeSnippet__ActionBar-sc-1ifybgh-1 hOQdcR"><button class="CopyButton__StyledButton-sc-qcg84k-0 bQFhZN" data-action="copy-code">${I.clipboard('w-4 h-4')}Copy code</button></div><div class="CodeSnippet__CodeContainer-sc-1ifybgh-3 ddOSmB"><code class="CodeSnippet__CodeContent-sc-1ifybgh-4 gqYyQN hljs ${langClass}">${html}</code></div></div>`;
  }

  function renderMarkdown(text) {
    const clean = window.DOMPurify.sanitize(window.marked.parse(text), { USE_PROFILES: { html: true } });
    const tpl = document.createElement('template');
    tpl.innerHTML = clean;
    // marked separates blocks with "\n" text nodes; react-markdown did not, and the message
    // container is whitespace-pre-wrap, so those would show up as blank lines.
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
    const blank = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const parent = n.parentNode;
      const between = parent === tpl.content || BLOCK_PARENTS.has(parent.nodeName);
      if (between && /^\s*\n\s*$/.test(n.nodeValue)) blank.push(n);
    }
    blank.forEach((n) => n.remove());
    tpl.content.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, td, th').forEach((el) => {
      if (el.lastChild?.nodeType === Node.TEXT_NODE) el.lastChild.nodeValue = el.lastChild.nodeValue.replace(/\n+$/, '');
    });
    tpl.content.querySelectorAll('pre > code').forEach((code) => { code.parentElement.innerHTML = codeBlock(code); });
    tpl.content.querySelectorAll('a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noreferrer'; });
    return tpl.innerHTML;
  }

  // ---------------------------------------------------------------- Chat markup

  function userAvatar() {
    const user = state.session.user;
    if (user?.avatar) {
      return `<span class="legacy-avatar"><img alt="${esc(user.email || user.name || '')}" src="${esc(user.avatar)}" decoding="async" class="rounded-sm" width="30" height="30"></span>`;
    }
    return `<div class="relative flex h-[30px] w-[30px] items-center justify-center rounded-sm p-1 text-white bg-[#5436DA]">${I.user('w-4 h-4')}</div>`;
  }

  function branchNav(node) {
    const siblings = state.tree[node.parent].children;
    if (siblings.length < 2) return '';
    const index = siblings.indexOf(node.id);
    return `<div class="text-xs flex items-center justify-center gap-1 absolute left-0 -translate-x-full top-2 -ml-4 invisible group-hover:visible">`
      + `<button class="dark:text-white disabled:text-gray-300 dark:disabled:text-gray-400" data-action="branch" data-dir="-1" data-id="${node.id}"${index === 0 || state.generating ? ' disabled=""' : ''}>${I.chevronLeft('w-3 h-3')}</button>`
      + `<span class="flex-grow flex-shrink-0">${index + 1} / ${siblings.length}</span>`
      + `<button class="dark:text-white disabled:text-gray-300 dark:disabled:text-gray-400" data-action="branch" data-dir="1" data-id="${node.id}"${index === siblings.length - 1 || state.generating ? ' disabled=""' : ''}>${I.chevronRight('w-3 h-3')}</button>`
      + '</div>';
  }

  function actionButtons(node) {
    const btn = (action, icon, extra = '', disabled = false) =>
      `<button class="ConversationItem__ActionButton-sc-18srrdc-3 gXxdUH${extra}" data-action="${action}" data-id="${node.id}"${disabled ? ' disabled=""' : ''}>${icon}</button>`;
    let inner = '';
    if (node.role === 'user') {
      if (state.editing !== node.id) inner = btn('edit', I.edit('w-4 h-4'));
    } else if (!node.error && state.generating?.id !== node.id) {
      const rating = node.feedback?.rating;
      const chosen = ' bg-gray-100 text-gray-700 dark:bg-gray-700 !dark:text-gray-200';
      if (rating === 'up') inner = btn('feedback-up', I.thumbsUp('w-4 h-4'), chosen, true);
      else if (rating === 'down') inner = btn('feedback-down', I.thumbsDown('w-4 h-4'), chosen, true);
      else inner = btn('feedback-up', I.thumbsUp('w-4 h-4')) + btn('feedback-down', I.thumbsDown('w-4 h-4'));
    }
    return `<div class="ConversationItem__ActionButtons-sc-18srrdc-4 eZArOl">${inner}</div>`;
  }

  function messageBody(node, index) {
    if (node.role === 'user') {
      if (state.editing === node.id) {
        return `<textarea class="m-0 resize-none border-0 bg-transparent p-0 focus:ring-0 focus-visible:ring-0 legacy-edit" data-edit-id="${node.id}">${esc(node.content)}</textarea>`
          + '<div class="text-center mt-2 flex justify-center">'
          + `<button class="btn flex gap-2 justify-center btn-primary mr-2" data-action="save-edit" data-id="${node.id}">Save &amp; Submit</button>`
          + `<button class="btn flex gap-2 justify-center btn-neutral" data-action="cancel-edit">Cancel</button></div>`;
      }
      return esc(node.content);
    }
    const streaming = state.generating?.id === node.id;
    let html = '';
    if (node.content || streaming || !node.error) {
      html += `<div class="request-:R2dm:-${index} markdown prose dark:prose-invert break-words ${isDark() ? 'dark' : 'light'}${streaming ? ' result-streaming' : ''}">${node.content ? renderMarkdown(node.content) : '<p></p>'}</div>`;
    }
    if (node.error) {
      html += `<div class="py-2 px-3 border text-gray-600 rounded-md text-sm dark:text-gray-100 border-red-500 bg-red-500/10">${esc(node.error)}</div>`;
    }
    return html;
  }

  function itemHTML(node, index) {
    const isUser = node.role === 'user';
    const wrapper = isUser ? 'group dark:bg-gray-800' : 'group bg-gray-50 dark:bg-[#444654]';
    const avatar = isUser
      ? `<div class="Avatar__Wrapper-sc-1yo2jqv-3 hQqhqY">${userAvatar()}</div>`
      : `<div class="Avatar-sc-1yo2jqv-0 bDWVMv" style="background-color: rgb(16, 163, 127);">${I.openai('w-6 h-6', ' stroke-width="1.5"')}</div>`;
    return `<div class="ConversationItem__ConversationItemWrapper-sc-18srrdc-0 iaEgGV ${wrapper}" data-node-id="${node.id}">`
      + '<div class="ConversationItem__Message-sc-18srrdc-1 ixLEsD">'
      + `<div class="ConversationItem__Role-sc-18srrdc-2 kYuXcM">${avatar}${branchNav(node)}</div>`
      + '<div class="relative lg:w-[calc(100%-115px)] w-full flex flex-col">'
      + `<div class="min-h-[20px] whitespace-pre-wrap flex flex-col items-start gap-4">${messageBody(node, index)}</div>`
      + actionButtons(node)
      + '</div></div></div>';
  }

  function emptyStateHTML() {
    const column = (icon, title, items, itemClass, clickable = false) =>
      `<div class="shared__Column-sc-1r13js9-3 eZNqLk">${icon}<h2 class="shared__ColumnTitle-sc-1r13js9-4 kdRJql">${title}</h2>`
      + `<ul class="shared__List-sc-1r13js9-5 goNRyP">${items.map((t) => (clickable
        ? `<li class="${itemClass} legacy-example" role="button" tabindex="0" data-action="example" data-text="${esc(t)}">${esc(t)}</li>`
        : `<li class="${itemClass}">${esc(t)}</li>`)).join('')}</ul></div>`;
    return '<div class="shared__Wrapper-sc-1r13js9-0 hgiXon">'
      + '<h1 class="shared__Title-sc-1r13js9-1 fGZtJx">ChatGPT</h1>'
      + '<div class="shared__Columns-sc-1r13js9-2 ULQvK">'
      + column(I.sunThin('w-6 h-6 m-auto'), 'Examples', EXAMPLES, 'shared__ListItemQuote-sc-1r13js9-7 hytRhH', true)
      + column(I.zap('w-6 h-6 m-auto'), 'Capabilities', CAPABILITIES, 'shared__ListItem-sc-1r13js9-6 lmWXlV')
      + column(I.alert('w-6 h-6 m-auto'), 'Limitations', LIMITATIONS, 'shared__ListItem-sc-1r13js9-6 lmWXlV')
      + '</div></div>';
  }

  function navHTML() {
    const item = (inner, attrs) => `<a class="Navigation__NavMenuItem-sc-rtsy24-0 dWwJhv" ${attrs}>${inner}</a>`;
    const model = currentModel();
    const modelLabel = model ? model.name : state.modelsError ? 'Model unavailable' : 'Loading models…';
    return '<nav class="flex-1 space-y-1 m-2 pb-2">'
      + item(`${I.refresh('w-4 h-4')}Reset Thread`, 'data-action="reset"')
      + item(`${I.cpu('w-4 h-4')}<span class="truncate">${esc(modelLabel)}</span>`, 'data-action="model" title="Choose model"')
      + item(isDark() ? `${I.sun('w-4 h-4')}Light<!-- --> Mode` : `${I.moon('w-4 h-4')}Dark<!-- --> Mode`, 'data-action="theme"')
      + item(`${I.discord('w-4 h-4')}OpenAI Discord`, 'href="https://discord.gg/openai" target="_blank"')
      + item(`${I.external('w-4 h-4')}Learn More`, 'href="https://openai.com/blog/chatgpt/" target="_blank"')
      + item(`${I.logout('w-4 h-4')}Log out`, 'data-action="logout"')
      + '</nav>';
  }

  function planNoticeHTML() {
    if (state.session.mode !== 'chatgpt') return '';
    return `<div class="legacy-plan-notice">Using ChatGPT plan · <a href="${MANAGE_USAGE_URL}" target="_blank" rel="noreferrer" class="underline">Manage usage</a></div>`;
  }

  function sidebarHTML() {
    return `<div class="flex min-h-0 h-full flex-col "><div class="flex flex-1 w-full items-start border-white/20">${navHTML()}</div>${planNoticeHTML()}</div>`;
  }

  function renderChatShell() {
    root.innerHTML = `
      <div class="Thread__Wrapper-sc-15plnpr-0 itwlde">
        <div class="flex flex-1 flex-col md:pl-52 h-full">
          <div class="sticky top-0 z-10 bg-white border-b dark:bg-gray-800 dark:text-gray-100 dark:border-gray-600 text-gray-600 pl-1 pt-1 sm:pl-3 sm:pt-3 md:hidden">
            <button type="button" class="-ml-0.5 -mt-0.5 inline-flex h-10 w-10 items-center justify-center rounded-md hover:text-gray-900 dark:hover:text-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white" data-action="open-sidebar"><span class="sr-only">Open sidebar</span>${I.menu('w-6 h-6')}</button>
          </div>
          <main class="Thread__Content-sc-15plnpr-1 bQtMye flex-1 ">
            <div class="Thread__StyledThread-sc-15plnpr-2 crCFRb">
              <div class="react-scroll-to-bottom--css-zndnm-79elbk h-full dark:bg-gray-800">
                <div class="react-scroll-to-bottom--css-zndnm-1n7m0yu" id="scroller">
                  <div class="ThreadLayout__NodeWrapper-sc-wfs93o-0 izqTqW" id="thread"></div>
                </div>
              </div>
            </div>
            <button class="ThreadLayout__ScrollButton-sc-wfs93o-2 fLqGzp" id="scroll-button" hidden>${I.arrowDown('h-4 w-4 m-1')}</button>
            <div class="Thread__PositionForm-sc-15plnpr-3 kWvvEa">
              <form class="flex flex-row stretch gap-3 mx-2 lg:mx-auto pt-2 lg:pt-6 lg:max-w-3xl last:mb-2 md:last:mb-6" id="composer">
                <div class="relative flex-1 h-full flex flex-col">
                  <div id="last-item-actions"></div>
                  <div class="PromptTextarea__TextareaWrapper-sc-4snkpf-0 jpDygc">
                    <textarea tabindex="0" style="max-height: 200px; height: 24px; overflow-y: hidden;" rows="1" placeholder="" class="w-full resize-none focus:ring-0 focus-visible:ring-0 p-0 pr-7 m-0 border-0 bg-transparent dark:bg-transparent" id="prompt"></textarea>
                    <button class="PromptTextarea__PositionSubmit-sc-4snkpf-1 cRnjze" id="submit">${I.send('w-4 h-4 rotate-90')}</button>
                  </div>
                </div>
              </form>
              <div class="text-xs text-black/50 dark:text-white/50 pt-2 pb-3 px-3 md:pt-3 md:pb-6 md:px-4 text-center">${FOOTER}</div>
            </div>
          </main>
        </div>
        <div class="hidden md:fixed md:inset-y-0 md:flex md:w-52 md:flex-col bg-gray-900" id="sidebar">${sidebarHTML()}</div>
        <div id="mobile-sidebar"></div>
      </div>`;

    const prompt = root.querySelector('#prompt');
    prompt.addEventListener('input', () => autosize(prompt));
    prompt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submitPrompt();
      }
    });
    root.querySelector('#composer').addEventListener('submit', (e) => {
      e.preventDefault();
      submitPrompt();
    });

    const scroller = root.querySelector('#scroller');
    scroller.addEventListener('scroll', () => {
      state.stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;
      root.querySelector('#scroll-button').hidden = state.stick;
    });
    root.querySelector('#scroll-button').addEventListener('click', () => scrollToBottom(true));
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-action=example]')) {
        e.preventDefault();
        askExample(e.target.dataset.text);
      }
    });
    renderThread();
    prompt.focus();
  }

  function autosize(textarea) {
    textarea.style.height = '24px';
    const height = Math.min(textarea.scrollHeight, 200);
    textarea.style.height = `${height}px`;
    textarea.style.overflowY = textarea.scrollHeight > 200 ? 'auto' : 'hidden';
  }

  function scrollToBottom(smooth = false) {
    const scroller = root.querySelector('#scroller');
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  function renderSidebar() {
    root.querySelector('#sidebar').innerHTML = sidebarHTML();
    const mobileNav = root.querySelector('#mobile-sidebar [data-mobile-nav]');
    if (mobileNav) mobileNav.innerHTML = sidebarHTML();
  }

  let dotsTimer = null;

  function renderComposerState() {
    const submit = root.querySelector('#submit');
    clearInterval(dotsTimer);
    if (state.generating) {
      submit.className = 'PromptTextarea__PositionSubmit-sc-4snkpf-1 eVAyGj';
      submit.disabled = true;
      submit.innerHTML = '<div class="text-2xl"><span>·</span><span>·</span><span>·</span></div>';
      let step = 0;
      const dots = submit.querySelectorAll('span');
      const tick = () => {
        dots.forEach((d, i) => d.classList.toggle('invisible', i > step));
        step = (step + 1) % 3;
      };
      tick();
      dotsTimer = setInterval(tick, 400);
    } else {
      submit.className = 'PromptTextarea__PositionSubmit-sc-4snkpf-1 cRnjze';
      submit.disabled = false;
      submit.innerHTML = I.send('w-4 h-4 rotate-90');
    }

    const showRetry = !state.generating && currentPath().length > 0;
    root.querySelector('#last-item-actions').innerHTML = showRetry
      ? `<div class="PromptTextarea__LastItemActions-sc-4snkpf-3 gRmLdg"><button class="btn flex gap-2 justify-center btn-neutral" data-action="try-again">${I.refreshThin('w-3 h-3')}Try again</button></div>`
      : '';
  }

  function renderThread() {
    const path = currentPath();
    const thread = root.querySelector('#thread');
    thread.innerHTML = (path.length ? path.map((node, i) => itemHTML(node, i)).join('') : emptyStateHTML())
      + '<div class="ThreadLayout__BottomSpacer-sc-wfs93o-1 lfNMZU"></div>';
    const edit = thread.querySelector('.legacy-edit');
    if (edit) {
      autosizeEdit(edit);
      edit.addEventListener('input', () => autosizeEdit(edit));
      edit.focus();
      edit.setSelectionRange(edit.value.length, edit.value.length);
    }
    renderComposerState();
    if (state.stick) scrollToBottom();
  }

  function autosizeEdit(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }

  let streamFrame = 0;

  function renderStreaming(node) {
    if (streamFrame) return;
    streamFrame = requestAnimationFrame(() => {
      streamFrame = 0;
      const el = root.querySelector(`[data-node-id="${node.id}"] .markdown`);
      if (!el) return;
      el.innerHTML = renderMarkdown(node.content);
      if (state.stick) scrollToBottom();
    });
  }

  // ---------------------------------------------------------------- Generation

  async function* readEvents(res) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (line.startsWith('data: ')) yield JSON.parse(line.slice(6));
      }
    }
  }

  async function generate(userNode) {
    const reply = addNode(userNode.id, { role: 'assistant', content: '' });
    const controller = new AbortController();
    state.generating = { id: reply.id, controller };
    state.stick = true;
    saveTree();
    renderThread();

    const messages = pathTo(userNode.id)
      .filter((n) => n.role === 'user' || (!n.error && n.content))
      .map((n) => ({ role: n.role, content: n.content }));

    try {
      if (!state.model) throw new Error(state.modelsError || 'No model is available for this account yet.');
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-legacy-csrf': boot.csrf },
        body: JSON.stringify({ model: state.model, messages, persona: state.persona }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw Object.assign(new Error(data.error || GENERIC_ERROR), { terminal: data.terminal });
      }
      let finished = false;
      for await (const ev of readEvents(res)) {
        if (ev.t === 'delta') {
          reply.content += ev.v;
          renderStreaming(reply);
        } else if (ev.t === 'error') {
          throw Object.assign(new Error(ev.message || GENERIC_ERROR), { terminal: ev.terminal });
        } else if (ev.t === 'done') {
          finished = true;
        }
      }
      if (!finished) throw new Error('Network error. The response was interrupted.');
    } catch (err) {
      if (controller.signal.aborted) return;
      reply.error = err.message || GENERIC_ERROR;
      if (err.terminal) {
        saveTree();
        location.href = '/auth/login';
        return;
      }
    } finally {
      if (state.generating?.id === reply.id) {
        state.generating = null;
        saveTree();
        renderThread();
      }
    }
  }

  function submitPrompt() {
    const prompt = root.querySelector('#prompt');
    const text = prompt.value.trim();
    if (!text || state.generating) return;
    prompt.value = '';
    autosize(prompt);
    const path = currentPath();
    const parentId = path.length ? path.at(-1).id : 'root';
    const node = addNode(parentId, { role: 'user', content: text });
    generate(node);
  }

  function askExample(text) {
    const prompt = root.querySelector('#prompt');
    prompt.value = text;
    submitPrompt();
  }

  function tryAgain() {
    if (state.generating) return;
    const last = currentPath().at(-1);
    if (!last) return;
    generate(last.role === 'assistant' ? state.tree[last.parent] : last);
  }

  function resetThread() {
    state.generating?.controller.abort();
    state.generating = null;
    state.editing = null;
    state.tree = emptyTree();
    saveTree();
    renderThread();
    root.querySelector('#prompt').focus();
  }

  // ---------------------------------------------------------------- Modals

  function openFeedback(node, rating) {
    const up = rating === 'up';
    const options = up ? [] : ['This is harmful / unsafe', 'This isn’t true', 'This isn’t helpful'];
    const body = `
      <textarea id="feedback-text" rows="3" class="legacy-input legacy-textarea mt-4 mb-1" placeholder="${up ? 'What do you like about the response?' : 'What was the issue with the response? How could it be improved?'}"></textarea>
      ${options.map((label, i) => `<label class="legacy-check"><input type="checkbox" value="${esc(label)}" id="feedback-opt-${i}">${esc(label)}</label>`).join('')}`;
    openModal({
      icon: (up ? I.thumbsUp : I.thumbsDown)('h-6 w-6'),
      iconClass: up ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600',
      title: 'Provide additional feedback',
      body,
      actions: '<button class="btn flex gap-2 justify-center btn-neutral" data-submit-feedback>Submit feedback</button>',
      onMount(el, close) {
        el.querySelector('#feedback-text').focus();
        el.querySelector('[data-submit-feedback]').addEventListener('click', () => {
          node.feedback = {
            rating,
            text: el.querySelector('#feedback-text').value,
            tags: [...el.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value),
          };
          saveTree();
          close();
          renderThread();
        });
      },
    });
  }

  function modelOptionsHTML() {
    if (state.modelsError) return `<p class="text-sm text-red-600">${esc(state.modelsError)}</p>`;
    if (!state.models.length) return '<p class="text-sm text-gray-500">Loading models…</p>';
    const group = (title, models) => !models.length ? '' : `
      <div class="legacy-model-group">${title}</div>
      ${models.map((m) => {
        const detail = [m.name !== m.id && m.id, m.note].filter(Boolean).join(' · ');
        return `
        <label class="legacy-model-option">
          <input type="radio" name="model" value="${esc(m.id)}"${m.id === state.model ? ' checked' : ''}>
          <span class="flex flex-col">
            <span class="text-sm text-gray-800 dark:text-gray-100">${esc(m.name)}</span>
            ${detail ? `<span class="text-xs text-gray-500 dark:text-gray-400">${esc(detail)}</span>` : ''}
          </span>
        </label>`;
      }).join('')}`;
    return `<div class="legacy-model-list">${group('Latest models', state.models.filter((m) => !m.legacy))}${group('Legacy models', state.models.filter((m) => m.legacy))}</div>`;
  }

  function openModelPicker() {
    const usage = state.session.mode === 'chatgpt'
      ? `Using ChatGPT plan · <a href="${MANAGE_USAGE_URL}" target="_blank" rel="noreferrer" class="underline">Manage usage</a>`
      : 'Using an OpenAI API key · billed to your API account';
    openModal({
      icon: I.cpu('h-6 w-6'),
      iconClass: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
      title: 'Model',
      body: `
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-3">${usage}</p>
        ${modelOptionsHTML()}
        <label class="legacy-check mt-3"><input type="checkbox" id="persona"${state.persona ? ' checked' : ''}>Answer like Nov 2022 ChatGPT (concise, 2021 knowledge cutoff)</label>`,
      actions: '<button class="btn flex gap-2 justify-center btn-primary" data-modal-close>Done</button>',
      onMount(el) {
        el.addEventListener('change', (e) => {
          if (e.target.name === 'model') {
            state.model = e.target.value;
            storage.set('legacy.model', state.model);
            renderSidebar();
          } else if (e.target.id === 'persona') {
            state.persona = e.target.checked;
            storage.set('legacy.persona', state.persona ? '1' : '0');
          }
        });
      },
    });
  }

  function maybeWelcome() {
    const params = new URLSearchParams(location.search);
    if (params.has('welcome')) history.replaceState(null, '', '/chat');
    if (state.session.mode !== 'chatgpt' || storage.get('legacy.planWelcomeSeen')) return;
    openModal({
      icon: I.openai('h-6 w-6'),
      iconClass: 'bg-green-100 text-green-700',
      title: 'You’re using your ChatGPT plan',
      body: `<p class="text-sm text-gray-500 dark:text-gray-400">Messages you send in ChatGPT Legacy use your ChatGPT plan and count toward the same usage limits as ChatGPT. You can check your usage at any time in <a href="${MANAGE_USAGE_URL}" target="_blank" rel="noreferrer" class="underline">Manage usage</a>.</p>`,
      actions: '<button class="btn flex gap-2 justify-center btn-primary" data-modal-close>Got it</button>',
      onClose: () => storage.set('legacy.planWelcomeSeen', '1'),
    });
  }

  function openMobileSidebar() {
    const host = root.querySelector('#mobile-sidebar');
    host.innerHTML = `
      <div class="relative z-40 md:hidden" role="dialog" aria-modal="true">
        <div class="fixed inset-0 bg-gray-600 bg-opacity-75" data-close-sidebar></div>
        <div class="fixed inset-0 z-40 flex">
          <div class="relative flex w-full max-w-xs flex-1 flex-col bg-gray-900">
            <div class="absolute top-0 right-0 -mr-12 pt-2">
              <button type="button" class="ml-1 flex h-10 w-10 items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white" data-close-sidebar><span class="sr-only">Close sidebar</span>${I.close('h-6 w-6 text-white')}</button>
            </div>
            <div class="flex min-h-0 h-full flex-col" data-mobile-nav>${sidebarHTML()}</div>
          </div>
          <div class="w-14 flex-shrink-0" data-close-sidebar></div>
        </div>
      </div>`;
  }

  const closeMobileSidebar = () => { root.querySelector('#mobile-sidebar').innerHTML = ''; };

  // ---------------------------------------------------------------- Events

  function toggleTheme() {
    const next = isDark() ? 'light' : 'dark';
    storage.set('theme', next);
    const cl = document.documentElement.classList;
    cl.remove('light', 'dark');
    cl.add(next);
    document.documentElement.style.colorScheme = next;
    renderSidebar();
    renderThread();
  }

  async function copyCode(button) {
    const code = button.closest('.ekUQru').querySelector('code').textContent;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return;
    }
    button.innerHTML = `${I.check('w-4 h-4')}Copied!`;
    setTimeout(() => { button.innerHTML = `${I.clipboard('w-4 h-4')}Copy code`; }, 2000);
  }

  function onClick(e) {
    if (e.target.closest('[data-close-sidebar]')) return closeMobileSidebar();
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const { action, id } = target.dataset;
    const node = id ? state.tree[id] : null;
    if (target.closest('#mobile-sidebar') && ['reset', 'model', 'logout'].includes(action)) closeMobileSidebar();

    switch (action) {
      case 'open-sidebar': return openMobileSidebar();
      case 'reset': return resetThread();
      case 'model': return openModelPicker();
      case 'theme': return toggleTheme();
      case 'logout':
        return api('/api/auth/logout', { method: 'POST', body: {} }).finally(() => { location.href = '/auth/login'; });
      case 'try-again':
        e.preventDefault();
        return tryAgain();
      case 'copy-code': return copyCode(target);
      case 'example': return askExample(target.dataset.text);
      case 'feedback-up':
      case 'feedback-down':
        if (target.disabled) return;
        return openFeedback(node, action === 'feedback-up' ? 'up' : 'down');
      case 'edit':
        if (state.generating) return;
        state.editing = id;
        return renderThread();
      case 'cancel-edit':
        state.editing = null;
        return renderThread();
      case 'save-edit': {
        const text = root.querySelector(`[data-edit-id="${id}"]`).value.trim();
        state.editing = null;
        if (!text || state.generating) return renderThread();
        const edited = addNode(node.parent, { role: 'user', content: text });
        return generate(edited);
      }
      case 'branch': {
        const parent = state.tree[node.parent];
        parent.selected = Math.max(0, Math.min(parent.children.length - 1, parent.children.indexOf(id) + Number(target.dataset.dir)));
        saveTree();
        return renderThread();
      }
      default:
    }
  }

  async function loadModels() {
    try {
      const { models } = await api('/api/models');
      state.models = models;
      if (!models.some((m) => m.id === state.model)) {
        state.model = (models.find((m) => !m.legacy) || models[0])?.id || null;
        if (state.model) storage.set('legacy.model', state.model);
      }
      if (!models.length) state.modelsError = 'No models are available for this account.';
    } catch (err) {
      if (err.terminal) {
        location.href = '/auth/login';
        return;
      }
      state.modelsError = err.message;
    }
    renderSidebar();
  }

  // ---------------------------------------------------------------- Boot

  // A stream cut off by a page reload leaves an empty, unfinished reply; mark it as interrupted.
  for (const node of Object.values(state.tree)) {
    if (node.role === 'assistant' && !node.content && !node.error) {
      node.error = 'Network error. The response was interrupted.';
    }
  }

  if (boot.view === 'login') {
    renderLogin();
  } else {
    renderChatShell();
    loadModels();
    maybeWelcome();
  }
})();
