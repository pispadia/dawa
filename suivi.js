// Suivi de la position en direct pendant une alerte SOS.
// Le téléphone en alerte crée un suivi, puis envoie sa position ; les proches ouvrent /suivi?i=<id>.
// Gardé en mémoire seulement : un suivi dure au plus 2 heures, puis il est effacé.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ErreurMetier } from './services.js';

const DUREE = 2 * 60 * 60 * 1000;
const MAX_SUIVIS = 5000;
const INTERVALLE_MIN = 5000; // une mise à jour toutes les 5 s au plus
const suivis = new Map(); // id -> { cle, la, lo, precision, maj, cree, expire, termine }

function lirePosition({ la, lo, precision } = {}) {
  const a = Number(la);
  const o = Number(lo);
  if (!Number.isFinite(a) || !Number.isFinite(o) || Math.abs(a) > 90 || Math.abs(o) > 180) return null;
  const p = Number(precision);
  return { la: Math.round(a * 1e6) / 1e6, lo: Math.round(o * 1e6) / 1e6, precision: Number.isFinite(p) ? Math.min(Math.round(p), 100000) : null };
}

function trouver(id) {
  const s = suivis.get(String(id));
  if (!s || Date.now() > s.expire) throw new ErreurMetier('Suivi introuvable ou terminé.', 404);
  return s;
}

function memeCle(s, cle) {
  const a = Buffer.from(String(cle ?? ''));
  const b = Buffer.from(s.cle);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function creerSuivi(corps) {
  if (suivis.size >= MAX_SUIVIS) throw new ErreurMetier('Service de suivi saturé, réessaie plus tard.');
  const id = randomBytes(9).toString('base64url');
  const cle = randomBytes(18).toString('base64url');
  const maintenant = Date.now();
  const pos = lirePosition(corps);
  suivis.set(id, { cle, ...(pos ?? {}), maj: pos ? maintenant : null, cree: maintenant, expire: maintenant + DUREE, termine: false });
  return { id, cle, expire: maintenant + DUREE };
}

// Corps : { cle, la, lo, precision } pour une nouvelle position, ou { cle, fin: true } pour arrêter.
export function majSuivi(id, corps) {
  const s = trouver(id);
  if (!memeCle(s, corps.cle)) throw new ErreurMetier('Clé de suivi invalide.', 403);
  if (corps.fin) {
    s.termine = true;
    // On garde le suivi 10 minutes pour que les proches voient « alerte terminée ».
    s.expire = Math.min(s.expire, Date.now() + 10 * 60 * 1000);
    return { ok: true };
  }
  if (s.termine) return { ok: true };
  const pos = lirePosition(corps);
  if (!pos) throw new ErreurMetier('Position invalide.');
  if (s.maj && Date.now() - s.maj < INTERVALLE_MIN) return { ok: true };
  Object.assign(s, pos, { maj: Date.now() });
  return { ok: true };
}

// Ce que voient les proches : jamais la clé.
export function lireSuivi(id) {
  const s = trouver(id);
  return { la: s.la ?? null, lo: s.lo ?? null, precision: s.precision ?? null, maj: s.maj, cree: s.cree, expire: s.expire, termine: s.termine, maintenant: Date.now() };
}

setInterval(() => {
  const t = Date.now();
  for (const [id, s] of suivis) if (t > s.expire) suivis.delete(id);
}, 5 * 60 * 1000).unref();
