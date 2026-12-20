/* global config */
// Дописывается web-образом в config.js (deploy/jitsi-dev.sh и deploy/vm/setup.sh копируют в config/web/).
// Плитки без обрезки краёв текста: без responsive tiles и увеличения плиток.
config.disableResponsiveTiles = true;
config.disableTileEnlargement = true;
// Значки качества связи закрывают начало заголовков плиток; тулбар прячется, не закрывая нижний ряд.
config.connectionIndicators = { disabled: true };
config.toolbarConfig = { alwaysVisible: false, initialTimeout: 2000, timeout: 2000 };
