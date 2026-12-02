/**
 * FormationManager.js - Sistema de Formaciones Visuales
 * Muestra jugadores posicionados en un campo de fútbol según formación
 * Soporta: 4-4-2, 4-3-3, 3-5-2, 4-2-3-1
 */

class FormationManager {
  constructor(dataManager) {
    this.dataManager = dataManager;

    // Formation definitions: [row from bottom to top]
    // Each row has positions and count
    this.formations = {
      '4-4-2': {
        label: '4-4-2',
        rows: [
          { positions: ['GK'], count: 1 },
          { positions: ['LB', 'CB', 'CB', 'RB'], count: 4 },
          { positions: ['LW', 'CM', 'CM', 'RW'], count: 4 },
          { positions: ['ST', 'ST'], count: 2 }
        ]
      },
      '4-3-3': {
        label: '4-3-3',
        rows: [
          { positions: ['GK'], count: 1 },
          { positions: ['LB', 'CB', 'CB', 'RB'], count: 4 },
          { positions: ['CM', 'CM', 'CM'], count: 3 },
          { positions: ['LW', 'ST', 'RW'], count: 3 }
        ]
      },
      '3-5-2': {
        label: '3-5-2',
        rows: [
          { positions: ['GK'], count: 1 },
          { positions: ['CB', 'CB', 'CB'], count: 3 },
          { positions: ['LB', 'CM', 'CM', 'CM', 'RB'], count: 5 },
          { positions: ['ST', 'ST'], count: 2 }
        ]
      },
      '4-2-3-1': {
        label: '4-2-3-1',
        rows: [
          { positions: ['GK'], count: 1 },
          { positions: ['LB', 'CB', 'CB', 'RB'], count: 4 },
          { positions: ['CM', 'CM'], count: 2 },
          { positions: ['LW', 'CM', 'RW'], count: 3 },
          { positions: ['ST'], count: 1 }
        ]
      }
    };
  }

  /**
   * Gets available formation names
   */
  getFormationNames() {
    return Object.keys(this.formations);
  }

  /**
   * Auto-assigns best players to a formation
   * Returns array of { player, assignedPosition, row, col }
   */
  assignPlayersToFormation(teamId, formationName) {
    const formation = this.formations[formationName];
    if (!formation) return [];

    const players = [...this.dataManager.getTeamPlayers(teamId)];
    const assigned = [];
    const usedPlayerIds = new Set();

    // For each row (bottom to top), assign best-fitting players
    formation.rows.forEach((row, rowIdx) => {
      row.positions.forEach((pos, colIdx) => {
        const best = this._findBestPlayerForPosition(players, pos, usedPlayerIds);
        if (best) {
          usedPlayerIds.add(best.id);
          assigned.push({
            player: best,
            assignedPosition: pos,
            row: rowIdx,
            col: colIdx,
            rowTotal: row.count
          });
        }
      });
    });

    return assigned;
  }

  /**
   * Finds the best available player for a position
   */
  _findBestPlayerForPosition(players, targetPos, usedIds) {
    // Priority: exact match > compatible position > any outfield
    const available = players.filter(p => !usedIds.has(p.id));
    if (available.length === 0) return null;

    // Exact position match
    const exact = available
      .filter(p => p.position === targetPos)
      .sort((a, b) => (b.overall || 70) - (a.overall || 70));
    if (exact.length > 0) return exact[0];

    // Compatible positions
    const compat = this._getCompatiblePositions(targetPos);
    const compatible = available
      .filter(p => compat.includes(p.position))
      .sort((a, b) => (b.overall || 70) - (a.overall || 70));
    if (compatible.length > 0) return compatible[0];

    // Fallback: any non-GK player for outfield, or GK for GK
    if (targetPos === 'GK') {
      return available.sort((a, b) => (b.overall || 70) - (a.overall || 70))[0];
    }
    const outfield = available.filter(p => p.position !== 'GK');
    if (outfield.length > 0) return outfield.sort((a, b) => (b.overall || 70) - (a.overall || 70))[0];
    return available[0];
  }

  /**
   * Returns compatible positions for a target position
   */
  _getCompatiblePositions(pos) {
    const map = {
      'GK': [],
      'CB': ['RB', 'LB'],
      'RB': ['CB', 'RW'],
      'LB': ['CB', 'LW'],
      'CM': ['RW', 'LW', 'ST'],
      'RW': ['CM', 'ST', 'RB'],
      'LW': ['CM', 'ST', 'LB'],
      'ST': ['RW', 'LW', 'CM']
    };
    return map[pos] || [];
  }

  /**
   * Generates HTML for the formation pitch view
   */
  renderFormationHTML(teamId, formationName, logoManager) {
    const formation = this.formations[formationName];
    if (!formation) return '<p>Formación no encontrada</p>';

    const assigned = this.assignPlayersToFormation(teamId, formationName);
    const totalRows = formation.rows.length;

    let html = `<div class="formation-pitch">`;

    // Render rows from top (attackers) to bottom (GK)
    for (let r = totalRows - 1; r >= 0; r--) {
      const rowPlayers = assigned.filter(a => a.row === r);
      const rowCount = formation.rows[r].count;

      html += `<div class="formation-row" style="display: flex; justify-content: space-evenly; align-items: center; padding: 12px 0;">`;

      rowPlayers.forEach(slot => {
        const p = slot.player;
        const ovrColor = (p.overall || 70) >= 80 ? '#2ecc71' : (p.overall || 70) >= 70 ? '#f39c12' : '#e74c3c';
        const isOutOfPosition = p.position !== slot.assignedPosition;
        const posLabel = isOutOfPosition ? `<span style="color: #f39c12;">${slot.assignedPosition}</span>` : slot.assignedPosition;

        html += `<div class="formation-player" style="
          text-align: center; width: ${Math.floor(90 / rowCount)}%;
          max-width: 100px; min-width: 60px;
        ">
          <div style="
            width: 44px; height: 44px; border-radius: 50%;
            background: linear-gradient(135deg, ${ovrColor}44, ${ovrColor}88);
            border: 2px solid ${ovrColor};
            display: flex; align-items: center; justify-content: center;
            margin: 0 auto 4px; font-weight: bold; font-size: 0.85rem;
          ">${p.overall || '?'}</div>
          <div style="font-size: 0.7rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 90px; margin: 0 auto;">
            ${p.name.split(' ').pop()}
          </div>
          <div style="font-size: 0.6rem; color: var(--text-muted);">${posLabel}</div>
        </div>`;
      });

      html += `</div>`;
    }

    html += `</div>`;
    return html;
  }

  /**
   * Gets bench players (not in starting XI)
   */
  getBenchPlayers(teamId, formationName) {
    const assigned = this.assignPlayersToFormation(teamId, formationName);
    const startingIds = new Set(assigned.map(a => a.player.id));
    const allPlayers = this.dataManager.getTeamPlayers(teamId);
    return allPlayers.filter(p => !startingIds.has(p.id));
  }

  /**
   * Evaluates squad depth by position
   */
  getSquadDepth(teamId) {
    const players = this.dataManager.getTeamPlayers(teamId);
    const positions = ['GK', 'CB', 'RB', 'LB', 'CM', 'RW', 'LW', 'ST'];

    return positions.map(pos => {
      const posPlayers = players.filter(p => p.position === pos);
      const avgOvr = posPlayers.length > 0
        ? Math.round(posPlayers.reduce((s, p) => s + (p.overall || 70), 0) / posPlayers.length)
        : 0;

      let status = 'weak';
      if (posPlayers.length >= 2 && avgOvr >= 75) status = 'strong';
      else if (posPlayers.length >= 1 && avgOvr >= 70) status = 'adequate';

      return {
        position: pos,
        count: posPlayers.length,
        avgOverall: avgOvr,
        status,
        players: posPlayers.sort((a, b) => (b.overall || 70) - (a.overall || 70))
      };
    });
  }
}

window.FormationManager = FormationManager;
