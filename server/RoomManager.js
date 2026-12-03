/**
 * =====================================================================
 *  server/RoomManager.js — L'ANNUAIRE DES SALLES
 * =====================================================================
 *  Crée les salles avec un code unique et les retrouve à partir du code.
 *  Les salles vivent en mémoire : si le serveur redémarre, elles
 *  disparaissent (c'est normal pour un jeu de soirée).
 */
const crypto = require('crypto');
const Room = require('./Room');
const { UserError } = require('./errors');

class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map(); // code → Room
  }

  /** Génère un code du type TRH-5821 qui n'est pas déjà utilisé. */
  generateCode() {
    for (let i = 0; i < 1000; i++) {
      const code = `TRH-${crypto.randomInt(1000, 10000)}`;
      if (!this.rooms.has(code)) return code;
    }
    throw new UserError('Trop de salles ouvertes, réessayez plus tard.');
  }

  createRoom() {
    const code = this.generateCode();
    const room = new Room(code, this.io, () => {
      this.rooms.delete(code);
      console.log(`🗑️  Salle ${code} supprimée (vide)`);
    });
    this.rooms.set(code, room);
    console.log(`🏠 Salle ${code} créée`);
    return room;
  }

  /** Accepte "TRH-5821", "trh-5821", "trh5821" ou simplement "5821". */
  normalizeCode(input) {
    const digits = String(input || '').replace(/\D/g, '');
    return digits ? `TRH-${digits}` : '';
  }

  getRoom(code) {
    return this.rooms.get(this.normalizeCode(code)) || null;
  }
}

module.exports = RoomManager;
