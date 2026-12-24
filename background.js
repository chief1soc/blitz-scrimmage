importScripts("blitz-owner.js");

// Clicking the toolbar icon opens the game in the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error("[blitz]", e));
