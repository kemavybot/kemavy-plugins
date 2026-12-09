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

  // ---------------------------------------------------------------- иконки (имена из icons.js)

  const PLUGIN_ICONS = {
    'steam-resale': 'steam', 'steam-rent': 'clock', 'hoyo-resale': 'sparkles', 'riot-resale': 'target',
    'bnet-resale': 'flame', 'ea-resale': 'ball', 'supercell-resale': 'crown', 'fortnite-resale': 'bolt',
    'ai-replies': 'chat', 'price-pilot': 'trend', 'bulk-editor': 'edit', 'lot-backup': 'database',
    'notify': 'bell', 'sales-stats': 'chart', 'review-boost': 'star', 'night-mode': 'moon',
  };
  const CATEGORY_ICONS = { steam: 'steam', games: 'gamepad', tools: 'tool', alerts: 'bell' };
  const PAYMENT_ICONS = { stars: 'star', cryptobot: 'diamond', lzt: 'wallet', crypto: 'coin' };
  // цвет значка и пастельный фон плитки
  const PAYMENT_STYLES = {
    stars: { color: '#b7791f', bg: '#fff3d6' },
    cryptobot: { color: '#1c6fb5', bg: '#e3f0fb' },
    lzt: { color: '#0b7a5c', bg: '#e5f6ee' },
    crypto: { color: '#5b4ee8', bg: '#efedff' },
  };

  /** Новый плагин без своей иконки получает иконку категории. */
  function pluginIcon(plugin) {
    return PLUGIN_ICONS[plugin.id] || CATEGORY_ICONS[plugin.category] || 'package';
  }

  function categoryIcon(category) { return CATEGORY_ICONS[category.id] || 'grid'; }

  function paymentIcon(method) { return PAYMENT_ICONS[method.id] || 'card'; }

  function paymentStyle(method) { return PAYMENT_STYLES[method.id] || PAYMENT_STYLES.crypto; }

  // ---------------------------------------------------------------- поиск

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }

  /**
   * Плагины по строке поиска: ищем в названии, описании, категории и теге лотов.
   * Каждое слово запроса должно найтись; пустой запрос — все плагины категории.
   */
  function searchPlugins(catalog, query, categoryId) {
    const pool = pluginsIn(catalog, categoryId || 'all');
    const words = normalize(query).split(' ').filter(Boolean);
    if (!words.length) return pool;
    return pool.filter(function (p) {
      const c = findCategory(catalog, p.category);
      const text = normalize([p.name, p.tagline, p.tag, c ? c.title : '', c ? c.short : ''].join(' '));
      return words.every(function (w) { return text.indexOf(w) !== -1; });
    });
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
    pluginIcon: pluginIcon,
    categoryIcon: categoryIcon,
    paymentIcon: paymentIcon,
    paymentStyle: paymentStyle,
    searchPlugins: searchPlugins,
  };
});
