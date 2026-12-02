/* Контурные иконки 24×24, stroke 1.5, currentColor.
   Используются вместо эмодзи в карточках тем и блоках «Проверка». */

const svg = (paths, size = 20) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

const TOPICS = {
  computer:
    '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
  languages:
    '<path d="m9 8-5 4 5 4"/><path d="m15 8 5 4-5 4"/><path d="M13 5l-2 14"/>',
  choosing:
    '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8Z"/>',
  basics:
    '<path d="M6 8h9v5a4 4 0 0 1-4 4h-1a4 4 0 0 1-4-4Z"/><path d="M15 9h1.5a2 2 0 0 1 0 4H15"/><path d="M6 20h10"/>',
  tools:
    '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5 12 12l8-4.5"/><path d="M12 12v9"/>',
  bytecode:
    '<ellipse cx="8" cy="12" rx="2.6" ry="4"/><path d="M15 8v8"/><path d="M13.6 9.4 15 8"/><path d="M13.5 16h3"/>',
  typing:
    '<path d="M5 6h14M5 10h10M5 14h12M5 18h7"/>',
  styles:
    '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
  memory:
    '<rect x="4" y="7" width="16" height="10" rx="1.5"/><path d="M8 11v2M12 11v2M16 11v2M7 4v3M12 4v3M17 4v3"/>',
  variables:
    '<path d="M4 4h7l9 9-7 7-9-9Z"/><circle cx="9" cy="9" r="1.4"/>',
  primitives:
    '<circle cx="8" cy="8" r="3.5"/><rect x="13" y="13" width="7" height="7" rx="1"/><path d="m7 21 3-6 3 6Z"/>',
  codesnips:
    '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="m7 10 2.5 2L7 14"/><path d="m16 10-2.5 2 2.5 2"/>',
  classes:
    '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>',
  methods:
    '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
};

const CHECKS = {
  review: '<path d="M4 11a8 8 0 0 1 13.7-5.7L20 7"/><path d="M20 3v4h-4"/><path d="M20 13a8 8 0 0 1-13.7 5.7L4 17"/><path d="M4 21v-4h4"/>',
  all: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m8 10 4 2.3 4-2.3"/><path d="M12 12.3V17"/>',
  exam: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
};

export const topicIcon = (key, size = 20) => svg(TOPICS[key] || "", size);

export const checkIcon = (key, size = 20) => svg(CHECKS[key] || "", size);
