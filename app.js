/*
 * Kemavy Plugins — мини-приложение магазина для Telegram.
 * Каталог берётся из catalog.json (его выгружает бот: python -m shop_bot.export).
 * Внутри Telegram используются родные кнопки «Назад» и «Купить», вне его — свои.
 * Весь текст выводится через textContent: HTML из каталога не исполняется.
 */
(function () {
  'use strict';

  const L = window.KemavyLogic;
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);
  const supports = function (version) {
    return !!(inTelegram && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(version));
  };

  const $ = function (id) { return document.getElementById(id); };
  const view = $('view');
  const tabbar = $('tabbar');
  const buybar = $('buybar');
  const buybtn = $('buybtn');
  const topbar = $('topbar');
  const topback = $('topback');
  const sheetEl = $('sheet');
  const modalEl = $('modal');

  let catalog = null;
  let currentRoute = null;
  let mainButtonHandler = null;
  let navKind = null;   // 'push' | 'replace' | null (назад/вперёд)
  let depth = 0;        // на сколько шагов можно вернуться через history.back()
  let keepChips = false; // смена категории, когда лента уже прокручена ниже обложки
  const scrollMemo = new Map();

  if (inTelegram) document.documentElement.classList.add('tg');

  // ------------------------------------------------------------------ DOM

  function h(tag, props) {
    const el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        const value = props[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') el.className = value;
        else if (key === 'style') Object.keys(value).forEach(function (k) { el.style.setProperty(k, value[k]); });
        else if (key.slice(0, 2) === 'on') el.addEventListener(key.slice(2), value);
        else el.setAttribute(key, value === true ? '' : value);
      });
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }

  // ------------------------------------------------------------------ Telegram-обвязка

  const haptic = {
    light: function () { if (supports('6.1')) tg.HapticFeedback.impactOccurred('light'); },
    select: function () { if (supports('6.1')) tg.HapticFeedback.selectionChanged(); },
    warn: function () { if (supports('6.1')) tg.HapticFeedback.notificationOccurred('warning'); },
  };

  function popup(title, message) {
    haptic.warn();
    if (supports('6.2')) {
      try {
        tg.showPopup({ title: title, message: message, buttons: [{ id: 'ok', type: 'default', text: 'Понятно' }] });
        return;
      } catch (err) { /* старый клиент — покажем своё окно */ }
    }
    openModal(title, message);
  }

  function openModal(title, message) {
    function close() { modalEl.hidden = true; modalEl.replaceChildren(); }
    modalEl.replaceChildren(
      h('div', { class: 'modal__backdrop', onclick: close }),
      h('div', { class: 'modal__card', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'modal__icon', 'aria-hidden': 'true' }, '🛠'),
        h('div', { class: 'modal__title' }, title),
        h('div', { class: 'modal__text' }, message),
        h('button', { class: 'btn btn--primary btn--block', type: 'button', onclick: close }, 'Понятно')));
    modalEl.hidden = false;
    modalEl.querySelector('button').focus();
  }

  function showBuyButton(plugin, onClick) {
    hideBuyButton();
    const text = L.buyLabel(plugin);
    tabbar.hidden = true;
    if (supports('6.1')) {
      const params = { text: text, is_visible: true, is_active: true };
      if (supports('7.10')) params.has_shine_effect = true;
      tg.MainButton.setParams(params);
      mainButtonHandler = onClick;
      tg.MainButton.onClick(mainButtonHandler);
    } else {
      buybtn.textContent = text;
      buybtn.onclick = onClick;
      buybar.hidden = false;
    }
  }

  function hideBuyButton() {
    if (supports('6.1')) {
      if (mainButtonHandler) tg.MainButton.offClick(mainButtonHandler);
      tg.MainButton.hide();
    }
    mainButtonHandler = null;
    buybar.hidden = true;
    buybtn.onclick = null;
    tabbar.hidden = false;
  }

  function setBackVisible(visible) {
    if (supports('6.1')) {
      if (visible) tg.BackButton.show(); else tg.BackButton.hide();
      topbar.hidden = true;
    } else {
      topbar.hidden = !visible;
    }
  }

  function goBack() {
    haptic.light();
    if (!sheetEl.hidden) { closeSheet(); return; }
    if (depth > 0) history.back();
    else navigate('#/', true);
  }

  // ------------------------------------------------------------------ навигация

  function navigate(hash, replace) {
    const current = location.hash || '#/';
    if (current === hash) { render(); return; }
    navKind = replace ? 'replace' : 'push';
    if (replace) location.replace(hash);
    else location.hash = hash;
  }

  function onHashChange() {
    if (currentRoute) scrollMemo.set(currentRoute.key, window.scrollY);
    const kind = navKind;
    navKind = null;
    if (kind === 'push') depth += 1;
    else if (kind === 'replace') depth = 0;
    else depth = Math.max(0, depth - 1);
    render(kind === null);
  }

  function setActiveTab(tab) {
    tabbar.querySelectorAll('[data-tab]').forEach(function (btn) {
      const active = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('tab--active', active);
      if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
  }

  function render(restoreScroll) {
    if (!catalog) return;
    const route = L.parseRoute(location.hash);
    route.key = location.hash || '#/';
    currentRoute = route;
    closeSheet(true);
    hideBuyButton();
    setActiveTab(route.tab);

    let page;
    if (route.name === 'plugin' && L.findPlugin(catalog, route.id)) page = renderPlugin(L.findPlugin(catalog, route.id));
    else if (route.name === 'pay') page = renderPay();
    else if (route.name === 'buys') page = renderBuys();
    else if (route.name === 'help') page = renderHelp();
    else page = renderCatalog(route.category || 'all');

    setBackVisible(route.name === 'plugin');
    view.replaceChildren(page);
    view.classList.remove('view--in');
    void view.offsetWidth; // перезапуск анимации появления
    view.classList.add('view--in');

    let y = 0;
    if (restoreScroll) y = scrollMemo.get(route.key) || 0;
    else if (keepChips && route.name === 'catalog') y = chipsTop();
    keepChips = false;
    window.scrollTo(0, y);
    centerActiveChip();
  }

  /** Где начинается лента категорий (сразу под обложкой магазина). */
  function chipsTop() {
    const hero = view.querySelector('.hero');
    if (!hero) return 0;
    // обложка — первый блок страницы; считаем без getBoundingClientRect, чтобы не мешала анимация появления
    return view.offsetTop + parseFloat(getComputedStyle(view).paddingTop) + hero.offsetHeight;
  }

  /** Выбранная категория всегда видна в ленте, даже если она в самом конце. */
  function centerActiveChip() {
    const chip = view.querySelector('.chip--active');
    if (!chip) return;
    const row = chip.parentElement;
    row.scrollLeft = Math.max(0, chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2);
  }

  // ------------------------------------------------------------------ общие блоки

  function tile(plugin, extra) {
    return h('div', { class: 'tile' + (extra ? ' ' + extra : ''), style: { '--c': plugin.color }, 'aria-hidden': 'true' },
      plugin.emoji);
  }

  function section(title, body) {
    return h('section', { class: 'section' }, h('h2', { class: 'section__title' }, title),
      Array.prototype.slice.call(arguments, 1));
  }

  function checklist(items) {
    return h('ul', { class: 'checklist' }, items.map(function (item) {
      return h('li', null, h('span', { class: 'check', 'aria-hidden': 'true' }, '✓'), h('span', null, item));
    }));
  }

  function bullets(items, icon) {
    return h('ul', { class: 'bullets' }, items.map(function (item) {
      const mark = icon ? h('span', { class: 'mark', 'aria-hidden': 'true' }, icon) : h('span', { class: 'dot', 'aria-hidden': 'true' });
      return h('li', null, mark, h('span', null, item));
    }));
  }

  function pluginCard(plugin) {
    return h('button', {
      class: 'card', type: 'button',
      onclick: function () { haptic.light(); navigate('#/p/' + plugin.id); },
    },
      tile(plugin),
      h('div', { class: 'card__body' },
        h('div', { class: 'card__name' }, plugin.name),
        h('div', { class: 'card__tagline' }, plugin.tagline)),
      h('div', { class: 'price' + (plugin.free ? ' price--free' : '') }, plugin.price_text));
  }

  function methodRows(plugin) {
    return h('div', { class: 'group' }, catalog.payments.map(function (method) {
      return h('button', {
        class: 'row', type: 'button',
        onclick: function () {
          const text = L.stubPopup(catalog, method, plugin);
          closeSheet();
          popup(text.title, text.message);
        },
      },
        h('div', { class: 'row__icon', 'aria-hidden': 'true' }, method.emoji),
        h('div', { class: 'row__body' },
          h('div', { class: 'row__title' }, method.title),
          h('div', { class: 'row__sub' }, method.about)),
        h('div', { class: 'row__chevron', 'aria-hidden': 'true' }, '›'));
    }));
  }

  // ------------------------------------------------------------------ экраны

  function renderCatalog(categoryId) {
    const shop = catalog.shop;
    const category = categoryId === 'all' ? null : L.findCategory(catalog, categoryId);
    const active = category ? category.id : 'all';
    const counts = L.categoryCounts(catalog);
    const user = inTelegram && tg.initDataUnsafe ? tg.initDataUnsafe.user : null;

    const hero = h('section', { class: 'hero' },
      h('div', { class: 'hero__brand' },
        h('div', { class: 'logo', 'aria-hidden': 'true' }, 'K'),
        h('div', null,
          h('div', { class: 'hero__name' }, shop.name),
          h('div', { class: 'hero__tagline' }, shop.tagline))),
      user && user.first_name ? h('div', { class: 'hero__hello' }, '👋 Привет, ' + user.first_name + '!') : null,
      h('p', { class: 'hero__about' }, shop.about),
      h('div', { class: 'perks' }, shop.perks.map(function (perk) { return h('span', { class: 'perk' }, perk); })));

    function chip(id, label, count) {
      const isActive = id === active;
      return h('button', {
        class: 'chip' + (isActive ? ' chip--active' : ''), type: 'button', role: 'tab',
        'aria-selected': isActive ? 'true' : 'false',
        onclick: function () {
          haptic.select();
          keepChips = window.scrollY > chipsTop();
          navigate(id === 'all' ? '#/' : '#/c/' + id, true);
        },
      }, label, h('span', { class: 'chip__count' }, String(count)));
    }

    const chips = h('div', { class: 'chips', role: 'tablist', 'aria-label': 'Категории' },
      chip('all', 'Все', catalog.plugins.length),
      catalog.categories.map(function (c) { return chip(c.id, c.emoji + ' ' + c.title, counts[c.id] || 0); }));

    const list = h('div', { class: 'list' });
    const shown = category ? [category] : catalog.categories;
    shown.forEach(function (c) {
      if (category) append(list, h('p', { class: 'section-about' }, c.about));
      else append(list, h('h2', { class: 'section-title' }, c.emoji + ' ' + c.title));
      append(list, h('div', { class: 'cards' }, L.pluginsIn(catalog, c.id).map(pluginCard)));
    });

    const footer = h('p', { class: 'footnote' },
      L.countPlugins(catalog.plugins.length) + ' · цены в $ · навсегда, без подписки');
    return h('div', { class: 'page' }, hero, chips, list, footer);
  }

  function renderPlugin(plugin) {
    const category = L.findCategory(catalog, plugin.category);
    const others = L.related(catalog, plugin);

    const hero = h('section', { class: 'phero', style: { '--c': plugin.color } },
      tile(plugin, 'tile--xl'),
      h('h1', { class: 'phero__name' }, plugin.name),
      h('p', { class: 'phero__tagline' }, plugin.tagline),
      h('div', { class: 'phero__price' }, plugin.price_text),
      h('div', { class: 'phero__sub' }, plugin.free ? 'навсегда' : 'навсегда, без подписки'),
      h('div', { class: 'badges' },
        category ? h('span', { class: 'badge' }, category.emoji + ' ' + category.title) : null,
        plugin.tag ? h('span', { class: 'badge' }, '🏷 Тег лотов ' + plugin.tag) : null,
        h('span', { class: 'badge' }, '🔄 Обновления бесплатно')));

    const more = others.length ? section('Ещё в категории',
      h('div', { class: 'hscroll' }, others.map(function (o) {
        return h('button', {
          class: 'mini', type: 'button',
          onclick: function () { haptic.light(); navigate('#/p/' + o.id); },
        }, tile(o, 'tile--sm'), h('div', { class: 'mini__name' }, o.name), h('div', { class: 'mini__price' }, o.price_text));
      }))) : null;

    showBuyButton(plugin, function () { openBuy(plugin); });
    return h('div', { class: 'page page--plugin' },
      hero,
      section('✨ Что умеет', checklist(plugin.features)),
      section('👤 Для кого', h('p', { class: 'text' }, plugin.for_whom)),
      section('⚙️ Что нужно', bullets(plugin.requirements)),
      plugin.safety.length ? section('🛡 Безопасность', bullets(plugin.safety, '🛡')) : null,
      more);
  }

  function openBuy(plugin) {
    haptic.light();
    if (plugin.free) {
      const text = L.stubPopup(catalog, null, plugin);
      popup(text.title, text.message);
      return;
    }
    openSheet(
      h('div', { class: 'sheet__head' },
        tile(plugin, 'tile--sm'),
        h('div', null,
          h('div', { class: 'sheet__title' }, plugin.name),
          h('div', { class: 'sheet__sub' }, 'К оплате ' + plugin.price_text + ' · навсегда')),
        h('button', { class: 'sheet__close', type: 'button', 'aria-label': 'Закрыть', onclick: function () { closeSheet(); } }, '✕')),
      h('p', { class: 'sheet__label' }, 'Способ оплаты'),
      methodRows(plugin));
  }

  function renderPay() {
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, '💳 Оплата'),
      h('p', { class: 'lead' }, catalog.shop.payment_note),
      methodRows(null),
      h('p', { class: 'hint' }, 'Выбери плагин в каталоге — способ оплаты предложим при покупке.'));
  }

  function renderBuys() {
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, '📦 Мои покупки'),
      h('div', { class: 'empty' },
        h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, '🫙'),
        h('div', { class: 'empty__title' }, 'Пока пусто'),
        h('p', { class: 'empty__text' }, catalog.shop.purchases_empty),
        h('button', {
          class: 'btn btn--primary', type: 'button',
          onclick: function () { haptic.light(); navigate('#/', true); },
        }, '🛍 Перейти в каталог')));
  }

  function renderHelp() {
    const shop = catalog.shop;
    const steps = h('ol', { class: 'steps' }, shop.install.steps.map(function (step, i) {
      return h('li', { class: 'step' },
        h('span', { class: 'step__num', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'step__text' }, step));
    }));
    const faq = h('div', { class: 'faq' }, catalog.faq.map(function (item) {
      return h('details', { class: 'faq__item', ontoggle: function () { haptic.select(); } },
        h('summary', { class: 'faq__q' }, item.q),
        h('p', { class: 'faq__a' }, item.a));
    }));
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, '💬 Помощь'),
      section('📖 Как установить', steps, shop.install.note ? h('p', { class: 'hint' }, '💡 ' + shop.install.note) : null),
      section('❓ Частые вопросы', faq),
      section('🆘 Поддержка',
        h('p', { class: 'text' }, shop.support),
        h('button', { class: 'btn btn--primary btn--block btn--gap', type: 'button', onclick: openSupport },
          '✍️ Написать в поддержку')));
  }

  function openSupport() {
    haptic.light();
    const url = L.botLink(catalog.shop.bot, 'support');
    if (supports('6.1')) tg.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  // ------------------------------------------------------------------ шторка оплаты

  function openSheet() {
    const content = Array.prototype.slice.call(arguments);
    sheetEl.replaceChildren(
      h('div', { class: 'sheet__backdrop', onclick: function () { closeSheet(); } }),
      h('div', { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true' },
        h('div', { class: 'sheet__grab', 'aria-hidden': 'true' }), content));
    sheetEl.hidden = false;
    if (supports('6.1')) tg.MainButton.hide();
    else buybar.hidden = true;
    requestAnimationFrame(function () { sheetEl.classList.add('sheet--open'); });
  }

  function closeSheet(instant) {
    if (sheetEl.hidden) return;
    sheetEl.classList.remove('sheet--open');
    const finish = function () { sheetEl.hidden = true; sheetEl.replaceChildren(); };
    if (instant) finish(); else setTimeout(finish, 220);
    if (currentRoute && currentRoute.name === 'plugin') {
      if (supports('6.1') && mainButtonHandler) tg.MainButton.show();
      else if (!supports('6.1') && buybtn.onclick) buybar.hidden = false;
    }
  }

  // ------------------------------------------------------------------ запуск

  function errorState() {
    return h('div', { class: 'empty empty--error' },
      h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, '📡'),
      h('div', { class: 'empty__title' }, 'Не удалось загрузить каталог'),
      h('p', { class: 'empty__text' }, 'Проверь интернет и попробуй ещё раз.'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: function () { location.reload(); } }, 'Обновить'));
  }

  async function init() {
    if (inTelegram) {
      tg.ready();
      tg.expand();
      if (supports('6.1')) {
        tg.setHeaderColor('secondary_bg_color');
        tg.setBackgroundColor('secondary_bg_color');
        tg.BackButton.onClick(goBack);
      }
      if (supports('7.10')) tg.setBottomBarColor('secondary_bg_color');
      if (supports('7.7')) tg.disableVerticalSwipes();
    }
    topback.addEventListener('click', goBack);
    tabbar.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-tab]');
      if (!btn) return;
      haptic.select();
      navigate(L.TAB_HASH[btn.getAttribute('data-tab')], true);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { closeSheet(); if (!modalEl.hidden) { modalEl.hidden = true; modalEl.replaceChildren(); } }
    });

    try {
      const response = await fetch('catalog.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      catalog = await response.json();
    } catch (err) {
      view.replaceChildren(errorState());
      return;
    }

    const startParam = inTelegram && tg.initDataUnsafe ? tg.initDataUnsafe.start_param : '';
    const startRoute = L.startParamRoute(startParam);
    if (startRoute && !location.hash) history.replaceState(null, '', startRoute);
    window.addEventListener('hashchange', onHashChange);
    render(false);
  }

  init();
})();
