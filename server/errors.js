/**
 * Erreur "normale" destinée au joueur (ex : "La salle est pleine.").
 * Son message est affiché tel quel dans l'interface.
 * Les autres erreurs (bugs) sont masquées derrière un message générique.
 */
class UserError extends Error {}

module.exports = { UserError };
