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
 * Actualiza todos los textos de UI (called from language change)
 */
function updateAllUITexts() {
  // Botones del menú
  const btnNewGame = document.getElementById('btn-new-game');
  if (btnNewGame) btnNewGame.innerHTML = `<span>▶ ${i18n.t('menu.newGame')}</span>`;

  const btnLoadGame = document.getElementById('btn-load-game');
  if (btnLoadGame) btnLoadGame.innerHTML = `<span>📂 ${i18n.t('menu.loadGame')}</span>`;

  const btnSettings = document.getElementById('btn-settings');
  if (btnSettings) btnSettings.innerHTML = `<span>⚙ ${i18n.t('menu.settings')}</span>`;

  const btnExit = document.getElementById('btn-exit');
  if (btnExit) btnExit.innerHTML = `<span>🔴 ${i18n.t('menu.exit')}</span>`;

  // Selección de ligas
  const leagueTitle = document.getElementById('league-title');
  if (leagueTitle) leagueTitle.textContent = i18n.t('league.selectLeagues');

  const leagueSubtitle = document.getElementById('league-subtitle');
  if (leagueSubtitle) leagueSubtitle.textContent = i18n.t('league.chooseCompetencies');

  const btnConfirmLeagues = document.getElementById('btn-confirm-leagues');
  if (btnConfirmLeagues) btnConfirmLeagues.textContent = `✓ ${i18n.t('league.confirm')}`;

  console.log(`✅ UI actualizado a ${i18n.getLanguage().toUpperCase()}`);
}
