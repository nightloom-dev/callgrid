/* global config */
// Appended to config.js by the web image (deploy/jitsi-dev.sh and deploy/vm/setup.sh copy it to config/web/).
// Tiles without clipped text edges: no responsive tiles and no tile enlargement.
config.disableResponsiveTiles = true;
config.disableTileEnlargement = true;
// Connection quality icons cover the start of tile titles; the toolbar hides without covering the bottom row.
config.connectionIndicators = { disabled: true };
config.toolbarConfig = { alwaysVisible: false, initialTimeout: 2000, timeout: 2000 };
// "X joined / left the meeting" toasts over the tiles get in the way of the demo; the lobby knock (Admit/Deny) stays
config.disabledNotifications = ['notify.connectedOneMember', 'notify.connectedTwoMembers', 'notify.connectedThreePlusMembers', 'notify.leftOneMember', 'notify.leftTwoMembers', 'notify.leftThreePlusMembers'];
