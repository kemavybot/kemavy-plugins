/*
 * Kemavy Plugins — мини-приложение магазина для Telegram.
 * Каталог берётся из catalog.json (его выгружает бот: python -m shop_bot.export).
 * Внутри Telegram используются родные кнопки «Назад» и «Купить», вне его — свои.
 * Весь текст выводится через textContent: HTML из каталога не исполняется.
 */
(function () {
  'use strict';

  const L = window.KemavyLogic;
  const I = window.KemavyIcons;
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = !!(tg && tg.initData);
  const supports = function (version) {
    return !!(inTelegram && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(version));
  };

  // Тема всегда светлая: те же цвета, что в style.css.
  const COLORS = { bg: '#f4f4f6', bar: '#ffffff', accent: '#5b4ee8', accentText: '#ffffff' };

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
  let navKind = null;    // 'push' | 'replace' | null (назад/вперёд)
  let depth = 0;         // на сколько шагов можно вернуться через history.back()
  let keepChips = false; // смена категории, когда лента уже прокручена до категорий
  let searchQuery = '';  // строка поиска живёт, пока открыто приложение
  let sheetTimer = 0;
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

  const icon = I.icon;

  /** Положение элемента от начала страницы; transform (анимация появления) не влияет. */
  function docTop(el) {
    let y = 0;
    for (; el; el = el.offsetParent) y += el.offsetTop;
    return y;
  }

  /** Старые клиенты Telegram бросают ошибки на незнакомые параметры — приложение не должно из-за этого падать. */
  function attempt(fn) {
    try { fn(); } catch (err) { /* старый клиент Telegram */ }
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
        h('div', { class: 'modal__icon', 'aria-hidden': 'true' }, icon('alert')),
        h('div', { class: 'modal__title' }, title),
        h('div', { class: 'modal__text' }, message),
        h('button', { class: 'btn btn--dark btn--block', type: 'button', onclick: close }, 'Понятно')));
    modalEl.hidden = false;
    modalEl.querySelector('button').focus();
  }

  function showBuyButton(plugin, onClick) {
    hideBuyButton();
    const text = L.buyLabel(plugin);
    tabbar.hidden = true;
    if (supports('6.1')) {
      const params = { text: text, color: COLORS.accent, text_color: COLORS.accentText, is_visible: true, is_active: true };
      if (supports('7.10')) params.has_shine_effect = true;
      attempt(function () { tg.MainButton.setParams(params); });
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
    if (sheetEl.classList.contains('sheet--open')) { closeSheet(); return; }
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

  /** Где начинается лента категорий (метка стоит прямо перед ней и сама не «прилипает»). */
  function chipsTop() {
    const anchor = view.querySelector('.chips-anchor');
    return anchor ? docTop(anchor) : 0;
  }

  /** Выбранная категория всегда видна в ленте, даже если она в самом конце. */
  function centerActiveChip() {
    const chip = view.querySelector('.chip--active');
    if (!chip) return;
    const row = chip.parentElement;
    row.scrollLeft = Math.max(0, chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2);
  }

  // ------------------------------------------------------------------ общие блоки

  /** Плитка-значок плагина: пастельный фон и линейная иконка цвета плагина. */
  function tile(plugin, size) {
    return h('span', {
      class: 'ptile' + (size ? ' ptile--' + size : ''), style: { '--c': plugin.color }, 'aria-hidden': 'true',
    }, icon(L.pluginIcon(plugin)));
  }

  function methodTile(method) {
    const look = L.paymentStyle(method);
    return h('span', {
      class: 'ptile ptile--sm', style: { '--ti': look.color, '--tb': look.bg }, 'aria-hidden': 'true',
    }, icon(L.paymentIcon(method)));
  }

  function section(title) {
    return h('section', { class: 'section' }, h('h2', { class: 'section__title' }, title),
      Array.prototype.slice.call(arguments, 1));
  }

  function checklist(items, iconName, extraClass) {
    return h('ul', { class: 'checklist' + (extraClass ? ' ' + extraClass : '') }, items.map(function (item) {
      return h('li', null, icon(iconName || 'check'), h('span', null, item));
    }));
  }

  function bullets(items) {
    return h('ul', { class: 'bullets' }, items.map(function (item) {
      return h('li', null, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', null, item));
    }));
  }

  function priceClass(base, plugin) {
    return base + (plugin.free ? ' ' + base + '--free' : '');
  }

  function gridCard(plugin) {
    return h('article', { class: 'gcard' },
      h('button', {
        class: 'gcard__open', type: 'button',
        onclick: function () { haptic.light(); navigate('#/p/' + plugin.id); },
      },
        tile(plugin),
        h('span', { class: 'gcard__name' }, plugin.name),
        h('span', { class: 'gcard__tagline' }, plugin.tagline)),
      h('div', { class: 'gcard__foot' },
        h('span', { class: priceClass('gcard__price', plugin) }, plugin.price_text),
        h('button', {
          class: 'gcard__plus', type: 'button',
          'aria-label': (plugin.free ? 'Получить ' : 'Купить ') + plugin.name,
          onclick: function () { openBuy(plugin); },
        }, icon('plus'))));
  }

  function grid(plugins) {
    return h('div', { class: 'grid' }, plugins.map(gridCard));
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
        methodTile(method),
        h('span', { class: 'row__body' },
          h('span', { class: 'row__title' }, method.title),
          h('span', { class: 'row__sub' }, method.about)),
        icon('chevron', 'row__chevron'));
    }));
  }

  /** «Kemavy Plugins» → «Kemavy.plugins» с фиолетовой точкой. */
  function wordmark(name) {
    const parts = String(name).trim().split(/\s+/);
    const head = parts.shift();
    return h('h1', { class: 'wordmark' }, head, h('span', { class: 'wordmark__dot' }, '.'), parts.join(' ').toLowerCase());
  }

  // ------------------------------------------------------------------ экраны

  function renderCatalog(categoryId) {
    const shop = catalog.shop;
    const category = categoryId === 'all' ? null : L.findCategory(catalog, categoryId);
    const active = category ? category.id : 'all';

    const brand = h('header', { class: 'brandbar' },
      wordmark(shop.name),
      h('span', { class: 'brandbar__count' }, L.countPlugins(catalog.plugins.length)));

    const input = h('input', {
      class: 'search__input', type: 'search', placeholder: 'Найти плагин', 'aria-label': 'Найти плагин',
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
      enterkeyhint: 'search', maxlength: '40',
    });
    input.value = searchQuery;
    const clear = h('button', { class: 'search__clear', type: 'button', 'aria-label': 'Очистить поиск' }, icon('close'));
    const search = h('div', { class: 'search', role: 'search' }, icon('search', 'search__icon'), input, clear);

    const banner = shop.banner ? h('section', { class: 'banner' },
      h('div', { class: 'banner__title' }, shop.banner),
      shop.banner_note ? h('div', { class: 'banner__note' }, shop.banner_note) : null,
      icon('sparkles', 'banner__art')) : null;

    function chip(id, label) {
      const isActive = id === active;
      return h('button', {
        class: 'chip' + (isActive ? ' chip--active' : ''), type: 'button', role: 'tab',
        'aria-selected': isActive ? 'true' : 'false',
        onclick: function () {
          haptic.select();
          keepChips = window.scrollY > chipsTop();
          navigate(id === 'all' ? '#/' : '#/c/' + id, true);
        },
      }, label);
    }

    const chips = h('div', { class: 'chips', role: 'tablist', 'aria-label': 'Категории' },
      chip('all', 'Все'),
      catalog.categories.map(function (c) { return chip(c.id, c.short || c.title); }));

    const list = h('div', { class: 'list' });

    function noResults() {
      return h('div', { class: 'empty' },
        h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, icon('search')),
        h('div', { class: 'empty__title' }, 'Ничего не нашли'),
        h('p', { class: 'empty__text' }, category
          ? 'В категории «' + category.title + '» такого нет.'
          : 'Попробуй другое слово — например, «Steam» или «отзывы».'),
        category ? h('button', {
          class: 'btn btn--dark', type: 'button',
          onclick: function () { haptic.select(); navigate('#/', true); },
        }, 'Искать во всех категориях') : null);
    }

    function fill() {
      const query = searchQuery.trim();
      clear.hidden = !searchQuery;
      if (banner) banner.hidden = !!query;
      const blocks = [];
      if (query) {
        const found = L.searchPlugins(catalog, query, active);
        if (found.length) {
          blocks.push(h('p', { class: 'results-head' }, 'Найдено: ' + L.countPlugins(found.length)));
          blocks.push(grid(found));
        } else {
          blocks.push(noResults());
        }
      } else if (category) {
        blocks.push(h('p', { class: 'cat-about' }, category.about));
        blocks.push(grid(L.pluginsIn(catalog, category.id)));
      } else {
        catalog.categories.forEach(function (c) {
          const items = L.pluginsIn(catalog, c.id);
          if (!items.length) return;
          blocks.push(h('div', { class: 'cat-head' },
            h('h2', { class: 'cat-head__title' }, c.title),
            h('span', { class: 'cat-head__count' }, L.countPlugins(items.length))));
          blocks.push(grid(items));
        });
      }
      list.replaceChildren.apply(list, blocks);
    }

    input.addEventListener('input', function () { searchQuery = input.value; fill(); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') input.blur(); // спрятать клавиатуру
    });
    clear.addEventListener('click', function () {
      haptic.select();
      searchQuery = '';
      input.value = '';
      fill();
      input.focus();
    });
    fill();

    const footer = h('p', { class: 'footnote' },
      L.countPlugins(catalog.plugins.length) + ' · цены в $ · навсегда, без подписки');
    return h('div', { class: 'page' },
      brand, search, banner, h('div', { class: 'chips-anchor', 'aria-hidden': 'true' }), chips, list, footer);
  }

  function renderPlugin(plugin) {
    const category = L.findCategory(catalog, plugin.category);
    const others = L.related(catalog, plugin);

    const hero = h('section', { class: 'phero' },
      tile(plugin, 'lg'),
      h('h1', { class: 'phero__name' }, plugin.name),
      h('p', { class: 'phero__tagline' }, plugin.tagline),
      h('div', { class: 'phero__price' },
        h('span', { class: priceClass('phero__amount', plugin) }, plugin.price_text),
        h('span', { class: 'phero__per' }, plugin.free ? 'навсегда' : 'навсегда, без подписки')),
      h('div', { class: 'badges' },
        category ? h('span', { class: 'badge' }, icon(L.categoryIcon(category)), category.title) : null,
        plugin.tag ? h('span', { class: 'badge' }, icon('tag'), 'Тег лотов ' + plugin.tag) : null,
        h('span', { class: 'badge' }, icon('refresh'), 'Обновления бесплатно')));

    const more = others.length ? section('Ещё в категории',
      h('div', { class: 'hscroll' }, others.map(function (o) {
        return h('button', {
          class: 'mini', type: 'button',
          onclick: function () { haptic.light(); navigate('#/p/' + o.id); },
        },
          tile(o, 'sm'),
          h('span', { class: 'mini__name' }, o.name),
          h('span', { class: priceClass('mini__price', o) }, o.price_text));
      }))) : null;

    showBuyButton(plugin, function () { openBuy(plugin); });
    return h('div', { class: 'page page--plugin' },
      hero,
      section('Что умеет', checklist(plugin.features)),
      section('Для кого', h('p', { class: 'text' }, plugin.for_whom)),
      section('Что нужно', bullets(plugin.requirements)),
      plugin.safety.length ? section('Безопасность', checklist(plugin.safety, 'shield', 'checklist--safe')) : null,
      more);
  }

  function openBuy(plugin) {
    haptic.light();
    if (plugin.free) {
      const text = L.stubPopup(catalog, null, plugin);
      popup(text.title, text.message);
      return;
    }
    openSheet('Оплата: ' + plugin.name,
      h('div', { class: 'sheet__head' },
        tile(plugin, 'md'),
        h('div', { class: 'sheet__info' },
          h('div', { class: 'sheet__title' }, plugin.name),
          h('div', { class: 'sheet__sub' }, 'К оплате ' + plugin.price_text + ' · навсегда')),
        h('button', {
          class: 'sheet__close', type: 'button', 'aria-label': 'Закрыть', onclick: function () { closeSheet(); },
        }, icon('close'))),
      h('p', { class: 'sheet__label' }, 'Способ оплаты'),
      methodRows(plugin),
      h('p', { class: 'sheet__note' }, catalog.shop.payment_note));
  }

  function renderPay() {
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, 'Оплата'),
      h('p', { class: 'lead' }, catalog.shop.payment_note),
      methodRows(null),
      h('p', { class: 'hint' }, 'Выбери плагин в каталоге — способ оплаты предложим при покупке.'));
  }

  function renderBuys() {
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, 'Мои покупки'),
      h('div', { class: 'empty' },
        h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, icon('package')),
        h('div', { class: 'empty__title' }, 'Пока пусто'),
        h('p', { class: 'empty__text' }, catalog.shop.purchases_empty),
        h('button', {
          class: 'btn btn--dark', type: 'button',
          onclick: function () { haptic.light(); navigate('#/', true); },
        }, icon('grid'), 'Перейти в каталог')));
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
        h('summary', { class: 'faq__q' }, h('span', null, item.q), icon('chevron')),
        h('p', { class: 'faq__a' }, item.a));
    }));
    return h('div', { class: 'page' },
      h('h1', { class: 'title' }, 'Помощь'),
      section('Как установить', steps,
        shop.install.note ? h('p', { class: 'note' }, icon('lifebuoy'), h('span', null, shop.install.note)) : null),
      section('Частые вопросы', faq),
      section('Поддержка',
        h('p', { class: 'text' }, shop.support),
        h('button', { class: 'btn btn--dark btn--block btn--gap', type: 'button', onclick: openSupport },
          icon('send'), 'Написать в поддержку')));
  }

  function openSupport() {
    haptic.light();
    const url = L.botLink(catalog.shop.bot, 'support');
    if (supports('6.1')) tg.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  // ------------------------------------------------------------------ шторка оплаты

  function openSheet(label) {
    const content = Array.prototype.slice.call(arguments, 1);
    clearTimeout(sheetTimer);
    sheetEl.replaceChildren(
      h('div', { class: 'sheet__backdrop', onclick: function () { closeSheet(); } }),
      h('div', { class: 'sheet__panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
        h('div', { class: 'sheet__grab', 'aria-hidden': 'true' }), content));
    sheetEl.classList.remove('sheet--open');
    sheetEl.hidden = false;
    if (supports('6.1')) {
      tg.MainButton.hide();
      tg.BackButton.show(); // «Назад» в Telegram закрывает шторку
    } else {
      buybar.hidden = true;
    }
    requestAnimationFrame(function () { sheetEl.classList.add('sheet--open'); });
  }

  function closeSheet(instant) {
    if (sheetEl.hidden) return;
    sheetEl.classList.remove('sheet--open');
    clearTimeout(sheetTimer);
    const finish = function () { sheetEl.hidden = true; sheetEl.replaceChildren(); };
    if (instant) finish(); else sheetTimer = setTimeout(finish, 220);
    const onPlugin = !!(currentRoute && currentRoute.name === 'plugin');
    if (supports('6.1')) {
      if (!onPlugin) tg.BackButton.hide();
      if (onPlugin && mainButtonHandler) tg.MainButton.show();
    } else if (onPlugin && buybtn.onclick) {
      buybar.hidden = false;
    }
  }

  // ------------------------------------------------------------------ запуск

  function errorState() {
    return h('div', { class: 'empty empty--error' },
      h('div', { class: 'empty__icon', 'aria-hidden': 'true' }, icon('alert')),
      h('div', { class: 'empty__title' }, 'Не удалось загрузить каталог'),
      h('p', { class: 'empty__text' }, 'Проверь интернет и попробуй ещё раз.'),
      h('button', { class: 'btn btn--dark', type: 'button', onclick: function () { location.reload(); } },
        icon('refresh'), 'Обновить'));
  }

  async function init() {
    document.querySelectorAll('[data-icon]').forEach(function (el) {
      el.replaceChildren(icon(el.getAttribute('data-icon')));
    });
    if (inTelegram) {
      tg.ready();
      tg.expand();
      if (supports('6.1')) {
        // до Bot API 6.9 шапке можно задать только цвет из темы Telegram
        attempt(function () { tg.setHeaderColor(supports('6.9') ? COLORS.bg : 'secondary_bg_color'); });
        attempt(function () { tg.setBackgroundColor(COLORS.bg); });
        tg.BackButton.onClick(goBack);
      }
      if (supports('7.10')) attempt(function () { tg.setBottomBarColor(COLORS.bar); });
      if (supports('7.7')) attempt(function () { tg.disableVerticalSwipes(); });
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
