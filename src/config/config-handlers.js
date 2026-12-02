/**
 * config-handlers.js - Manejadores de eventos para opciones de configuración
 * Se carga después de UIController
 */

document.addEventListener('DOMContentLoaded', () => {
  // Wait for uiController to be initialized via a polling check
  const waitForUI = setInterval(() => {
    if (typeof uiController === 'undefined' || !uiController) return;
    clearInterval(waitForUI);

    // ========================================
    // LOGOS
    // ========================================
    const toggleLogos = document.getElementById('toggle-logos');
    if (toggleLogos) {
      toggleLogos.addEventListener('change', (e) => {
        if (uiController.logoManager) {
          uiController.logoManager.toggleLogos(e.target.checked);
          uiController.showNotification(
            e.target.checked ? 'Logos: Activados ✓' : 'Logos: Desactivados ✗',
            2000
          );
        }
      });
    }

    // ========================================
    // DIFICULTAD
    // ========================================
    const difficultySelect = document.getElementById('difficulty-select');
    if (difficultySelect) {
      difficultySelect.addEventListener('change', (e) => {
        localStorage.setItem('gameDifficulty', e.target.value);
        uiController.showNotification(
          `Dificultad: ${e.target.options[e.target.selectedIndex].text}`,
          2000
        );
      });
    }

    // Restaurar dificultad guardada
    const savedDifficulty = localStorage.getItem('gameDifficulty');
    if (savedDifficulty && difficultySelect) {
      difficultySelect.value = savedDifficulty;
    }

    // Sync language button state
    updateLanguageButtons();
  }, 100);
});

/**
 * Actualiza los botones de idioma
 */
function updateLanguageButtons() {
  const btnEs = document.getElementById('btn-lang-es');
  const btnEn = document.getElementById('btn-lang-en');
  const currentLang = i18n.getLanguage();

  if (btnEs) {
    btnEs.classList.toggle('active', currentLang === 'es');
  }
  if (btnEn) {
    btnEn.classList.toggle('active', currentLang === 'en');
  }
}

/**
 * Traduce los textos de la pantalla de inicio sin tocar la estructura de los botones
 */
function updateMainMenuTexts() {
  const setText = (selector, key) => {
    const el = document.querySelector(selector);
    if (el) el.textContent = i18n.t(key);
  };
  setText('#btn-new-game .mm-label', 'menu.newGame');
  setText('#btn-load-game .mm-label', 'menu.loadGame');
  setText('#btn-settings .mm-label', 'menu.settings');
  setText('#btn-changelog .mm-label', 'menu.changelog');
  setText('#mm-continue-label', 'menu.continue');
  setText('#mm-tagline', 'menu.tagline');
  setText('#mm-footer-text', 'menu.footer');
  setText('[data-i18n-stat="clubs"]', 'menu.clubs');
  setText('[data-i18n-stat="comps"]', 'menu.competitions');
  setText('[data-i18n-stat="players"]', 'menu.players');
  const season = document.getElementById('mm-season');
  if (season) season.textContent = `${i18n.t('menu.season')} 2025/26`;
}

/**
 * Actualiza todos los textos de UI (called from language change)
 */
function updateAllUITexts() {
  // Menú principal
  updateMainMenuTexts();

  console.log(`✅ UI actualizado a ${i18n.getLanguage().toUpperCase()}`);
}
