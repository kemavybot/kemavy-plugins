/*
 * Kemavy Plugins — чистая логика мини-приложения (без DOM).
 * Работает и в браузере (window.KemavyLogic), и в Node для тестов (require).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KemavyLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ID = /^[a-z0-9][a-z0-9-]{0,23}$/;
  const TAB_ROUTES = ['pay', 'buys', 'help'];
  const TAB_HASH = { catalog: '#/', pay: '#/pay', buys: '#/buys', help: '#/help' };

  /** plural(5, 'плагин', 'плагина', 'плагинов') → 'плагинов' */
  function plural(n, one, few, many) {
    const m = Math.abs(n) % 100;
    if (m >= 11 && m <= 14) return many;
    const d = m % 10;
    if (d === 1) return one;
    if (d >= 2 && d <= 4) return few;
    return many;
  }

  function countPlugins(n) {
    return n + ' ' + plural(n, 'плагин', 'плагина', 'плагинов');
  }

  /** '#/', '#/c/games', '#/p/steam-resale', '#/pay', '#/buys', '#/help' → маршрут */
  function parseRoute(hash) {
    const path = String(hash || '').replace(/^#/, '').replace(/^\/+|\/+$/g, '');
    const parts = path ? path.split('/') : [];
    if (parts.length === 2 && parts[0] === 'c' && ID.test(parts[1])) {
      return { name: 'catalog', category: parts[1], tab: 'catalog' };
    }
    if (parts.length === 2 && parts[0] === 'p' && ID.test(parts[1])) {
      return { name: 'plugin', id: parts[1], tab: 'catalog' };
    }
    if (parts.length === 1 && TAB_ROUTES.indexOf(parts[0]) !== -1) {
      return { name: parts[0], tab: parts[0] };
    }
    return { name: 'catalog', category: 'all', tab: 'catalog' };
  }

  /** Параметр запуска (t.me/<бот>/<app>?startapp=…) → адрес внутри приложения. */
  function startParamRoute(param) {
    const p = String(param || '');
    if (/^p-/.test(p) && ID.test(p.slice(2))) return '#/p/' + p.slice(2);
    if (/^c-/.test(p) && ID.test(p.slice(2))) return '#/c/' + p.slice(2);
    if (TAB_ROUTES.indexOf(p) !== -1) return '#/' + p;
    return '';
  }

  function findPlugin(catalog, id) {
    return catalog.plugins.find(function (p) { return p.id === id; }) || null;
  }

  function findCategory(catalog, id) {
    return catalog.categories.find(function (c) { return c.id === id; }) || null;
  }

  function pluginsIn(catalog, categoryId) {
    return catalog.plugins.filter(function (p) { return categoryId === 'all' || p.category === categoryId; });
  }

  function categoryCounts(catalog) {
    const counts = {};
    catalog.plugins.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });
    return counts;
  }

  /** Другие плагины той же категории — для блока «Ещё в категории». */
  function related(catalog, plugin) {
    return catalog.plugins.filter(function (p) { return p.category === plugin.category && p.id !== plugin.id; });
  }

  function buyLabel(plugin) {
    return plugin.free ? 'Получить бесплатно' : 'Купить за ' + plugin.price_text;
  }

  /**
   * Текст окна, которое показывается при выборе способа оплаты: оплата пока не подключена.
   * Ограничения Telegram для showPopup: заголовок до 64 символов, текст до 256.
   */
  function stubPopup(catalog, method, plugin) {
    let title = 'Оплата';
    if (method) title = 'Оплата · ' + method.title;
    else if (plugin && plugin.free) title = 'Получение плагина';
    let message = catalog.shop.payment_stub + ' 🙏';
    if (plugin) message += '\n\n' + plugin.name + ' подождёт тебя в каталоге.';
    return { title: title.slice(0, 64), message: message.slice(0, 256) };
  }

  /** Ссылка, которая открывает чат с ботом на нужном разделе (/start support и т. п.). */
  function botLink(bot, payload) {
    return 'https://t.me/' + encodeURIComponent(bot) + '?start=' + encodeURIComponent(payload || 'support');
  }

  return {
    TAB_HASH: TAB_HASH,
    plural: plural,
    countPlugins: countPlugins,
    parseRoute: parseRoute,
    startParamRoute: startParamRoute,
    findPlugin: findPlugin,
    findCategory: findCategory,
    pluginsIn: pluginsIn,
    categoryCounts: categoryCounts,
    related: related,
    buyLabel: buyLabel,
    stubPopup: stubPopup,
    botLink: botLink,
  };
});
