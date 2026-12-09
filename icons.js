/*
 * Kemavy Plugins — линейные иконки мини-приложения.
 * Сетка 24×24, обводка 1.8 со скруглёнными концами, цвет — currentColor.
 * Нарисованы простыми фигурами прямо здесь, ничего не грузится со стороны.
 * Работает и в браузере (window.KemavyIcons), и в Node для тестов (require).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KemavyIcons = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  function n(x) { return Math.round(x * 100) / 100; }

  /** Окружность одним путём. */
  function circle(cx, cy, r) {
    return 'M' + n(cx - r) + ' ' + n(cy) + 'a' + r + ' ' + r + ' 0 1 0 ' + n(2 * r) + ' 0' +
      'a' + r + ' ' + r + ' 0 1 0 ' + n(-2 * r) + ' 0';
  }

  /** Прямоугольник со скруглёнными углами одним путём. */
  function rect(x, y, w, h, r) {
    return 'M' + n(x + r) + ' ' + y + 'h' + n(w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r +
      'v' + n(h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r +
      'h' + n(2 * r - w) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r +
      'v' + n(2 * r - h) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'z';
  }

  /** Закрашенная точка (а не обводка). */
  function dot(cx, cy, r) { return { d: circle(cx, cy, r || 1), fill: true }; }

  const ICONS = {
    // нижнее меню
    grid: [rect(4, 4, 6, 6, 1.5), rect(14, 4, 6, 6, 1.5), rect(4, 14, 6, 6, 1.5), rect(14, 14, 6, 6, 1.5)],
    card: [rect(3, 5, 18, 14, 3), 'M3 10h18', 'M7 15h.01', 'M11 15h2'],
    package: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M12 12l8-4.5', 'M12 12v9', 'M12 12L4 7.5'],
    help: [circle(12, 12, 9), 'M12 16v.01', 'M12 13a2 2 0 0 0 .91-3.78 1.98 1.98 0 0 0-2.41.48'],

    // интерфейс
    search: [circle(10, 10, 7), 'M21 21l-6-6'],
    plus: ['M12 5v14', 'M5 12h14'],
    chevron: ['M9 6l6 6-6 6'],
    back: ['M5 12h14', 'M5 12l6 6', 'M5 12l6-6'],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    check: ['M5 12l5 5L20 7'],
    shield: ['M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21 12 12 0 0 1 3.5 6 12 12 0 0 0 12 3'],
    refresh: ['M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4', 'M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4'],
    tag: [dot(7.5, 7.5), 'M3 6v5.17a2 2 0 0 0 .59 1.42l7.71 7.71a2.41 2.41 0 0 0 3.41 0l5.59-5.59a2.41 2.41 0 0 0 ' +
      '0-3.41L12.59 3.59A2 2 0 0 0 11.17 3H6a3 3 0 0 0-3 3z'],
    send: ['M10 14L21 3', 'M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z'],
    lifebuoy: [circle(12, 12, 4), circle(12, 12, 9), 'M15 15l3.35 3.35', 'M9 15l-3.35 3.35', 'M5.65 5.65L9 9',
      'M18.35 5.65L15 9'],
    alert: [circle(12, 12, 9), 'M12 8v4', 'M12 16h.01'],

    // способы оплаты
    star: ['M12 17.75l-6.17 3.25 1.18-6.88-5-4.87 6.9-1L12 2l3.09 6.25 6.9 1-5 4.87 1.18 6.88z'],
    diamond: ['M6 5h12l3 5-8.5 9.5a.7.7 0 0 1-1 0L3 10z', 'M10 12L8 9.8l.6-1'],
    wallet: ['M17 8V5a1 1 0 0 0-1-1H6a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V6',
      'M20 12v4h-4a2 2 0 0 1 0-4z'],
    coin: [circle(12, 12, 9), 'M14.8 9a2 2 0 0 0-1.8-1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1-1.8-1',
      'M12 6v2m0 8v2'],

    // категории и плагины
    steam: [circle(12, 12, 9), circle(15.5, 9.5, 2.5), circle(9, 15, 1.5), 'M10.1 14l3.5-2.9'],
    gamepad: [rect(2, 6, 20, 12, 6), 'M6 12h4', 'M8 10v4', dot(15, 11), dot(18, 13)],
    tool: ['M7 10h3V7L6.5 3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1-3 3l-6-6a6 6 0 0 1-8-8z'],
    bell: ['M10 5a2 2 0 1 1 4 0 7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6',
      'M9 17v1a3 3 0 0 0 6 0v-1'],
    clock: [circle(12, 12, 9), 'M12 7v5l3 2'],
    sparkles: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
      'M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z'],
    target: [circle(12, 12, 9), circle(12, 12, 5), dot(12, 12, 1.3)],
    flame: ['M12 21a6 6 0 0 0 6-6c0-3.6-2.2-5.6-3.6-7.6-.6 2-1.6 3-2.9 3.2.3-2.6-.7-5.2-2.9-7.1C8.8 6.8 6 9.6 6 15' +
      'a6 6 0 0 0 6 6z', 'M12 21a2.5 2.5 0 0 1-2.5-2.5c0-1.8 1.4-2.6 2.5-4 1.1 1.4 2.5 2.2 2.5 4A2.5 2.5 0 0 1 12 21z'],
    ball: [circle(12, 12, 9), 'M12 7.5l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z', 'M12 7.5V3', 'M15.6 10.1l4.4-2.3',
      'M14.2 14.3l4 4.2', 'M9.8 14.3l-4 4.2', 'M8.4 10.1L4 7.8'],
    crown: ['M4 17V8l4.5 3.5L12 6l3.5 5.5L20 8v9z', 'M4 20h16'],
    bolt: ['M13 3L5 14h6l-1 7 8-11h-6z'],
    chat: ['M7 18H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 3z',
      dot(8.5, 11.5), dot(12, 11.5), dot(15.5, 11.5)],
    trend: ['M3 7l6 6 4-4 8 8', 'M21 10v7h-7'],
    edit: ['M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16z', 'M13.5 6.5l4 4', 'M14 20h6'],
    database: ['M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0', 'M4 6v6a8 3 0 0 0 16 0V6', 'M4 12v6a8 3 0 0 0 16 0v-6'],
    chart: [rect(4, 12, 4, 8, 1), rect(10, 8, 4, 12, 1), rect(16, 4, 4, 16, 1)],
    moon: ['M12 3h.39a7.5 7.5 0 0 0 7.92 12.45A9 9 0 1 1 12 3z'],
  };

  function has(name) { return Object.prototype.hasOwnProperty.call(ICONS, name); }

  /** SVG-элемент иконки; неизвестное имя — коробка, чтобы ничего не ломалось. */
  function icon(name, className) {
    const svg = document.createElementNS(NS, 'svg');
    const attrs = {
      viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
      class: 'icon' + (className ? ' ' + className : ''),
    };
    Object.keys(attrs).forEach(function (key) { svg.setAttribute(key, attrs[key]); });
    (has(name) ? ICONS[name] : ICONS.package).forEach(function (shape) {
      const path = document.createElementNS(NS, 'path');
      if (typeof shape === 'string') {
        path.setAttribute('d', shape);
      } else {
        path.setAttribute('d', shape.d);
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('stroke', 'none');
      }
      svg.appendChild(path);
    });
    return svg;
  }

  return { ICONS: ICONS, has: has, icon: icon };
});
