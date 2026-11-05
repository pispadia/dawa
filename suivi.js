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

const TYPES = ['accouchement', 'accident', 'malaise', 'saignement', 'morsure', 'brulure', 'enfant', 'autre'];
const texteCourt = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Corps : { la, lo, precision, type, fiche? }. La fiche (résumé médical) n'est envoyée que si la personne l'a accepté
// dans « Ma fiche » ; elle n'est montrée qu'au tableau de bord des secours, jamais aux proches.
export function creerSuivi(corps, { demo = false } = {}) {
  if (suivis.size >= MAX_SUIVIS) throw new ErreurMetier('Service de suivi saturé, réessaie plus tard.');
  const id = randomBytes(9).toString('base64url');
  const cle = randomBytes(18).toString('base64url');
  const maintenant = Date.now();
  const pos = lirePosition(corps);
  const fiche = corps.fiche && typeof corps.fiche === 'object'
    ? { resume: texteCourt(corps.fiche.resume, 300), annee: texteCourt(corps.fiche.annee, 4), nom: texteCourt(corps.fiche.nom, 60) }
    : null;
  suivis.set(id, {
    cle, ...(pos ?? {}), maj: pos ? maintenant : null, cree: maintenant, expire: maintenant + DUREE, termine: false,
    type: TYPES.includes(corps.type) ? corps.type : 'autre', fiche, demo, vu: null,
  });
  return { id, cle, expire: maintenant + DUREE };
}

// --- Tableau de bord des secours (démo : réservé à l'équipe, pas encore relié au SAMU) ---------

function distanceKm(la1, lo1, la2, lo2) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const preparationsVisibles = (s) => [...(s.preparations ?? new Map()).values()];

// Pour l'espace d'une structure : alertes en cours dans un rayon donné, la plus proche d'abord.
export function alertesProches(la, lo, rayonKm, structureId) {
  const t = Date.now();
  return [...suivis.entries()]
    .filter(([, s]) => t <= s.expire && s.la !== undefined)
    .map(([id, s]) => ({
      id, type: s.type, la: s.la, lo: s.lo, precision: s.precision ?? null, cree: s.cree, maj: s.maj,
      termine: s.termine, fiche: s.fiche, demo: s.demo, km: Math.round(distanceKm(la, lo, s.la, s.lo) * 10) / 10,
      prepare: s.preparations?.has(structureId) ?? false,
    }))
    .filter((a) => a.km <= rayonKm)
    .sort((a, b) => a.termine - b.termine || a.km - b.km);
}

// Une structure signale qu'elle se prépare à recevoir la personne (visible des secours, pas de la personne).
export function marquerPreparation(id, structureId, nom) {
  const s = trouver(id);
  s.preparations ??= new Map();
  if (s.preparations.has(structureId)) s.preparations.delete(structureId);
  else s.preparations.set(structureId, { nom, quand: Date.now() });
  return { ok: true, prepare: s.preparations.has(structureId) };
}

export function alertesPourSecours() {
  const t = Date.now();
  return [...suivis.entries()]
    .filter(([, s]) => t <= s.expire)
    .map(([id, s]) => ({
      id, type: s.type, la: s.la ?? null, lo: s.lo ?? null, precision: s.precision ?? null,
      cree: s.cree, maj: s.maj, termine: s.termine, fiche: s.fiche, demo: s.demo, vu: s.vu,
      preparations: preparationsVisibles(s),
    }))
    .sort((a, b) => b.cree - a.cree);
}

// « Pris en charge » n'est visible que sur le tableau de bord : on ne rassure jamais la personne
// en alerte tant qu'aucun service de secours réel n'est branché.
export function marquerVu(id) {
  const s = trouver(id);
  s.vu = s.vu ? null : Date.now();
  return { ok: true, vu: s.vu };
}

// Alertes fictives pour présenter le tableau de bord sans téléphone (elles bougent un peu toutes les 15 s).
const SCENARIOS = [
  { type: 'accouchement', la: 12.8939, lo: -14.9406, fiche: { nom: 'Awa (fictif)', annee: '1999', resume: 'Groupe O+. Enceinte. Allergies : aucune connue' } },
  { type: 'accident', la: 14.7886, lo: -16.9260, fiche: { nom: 'Moussa (fictif)', annee: '1987', resume: 'Groupe A+. Diabète. Traitement : metformine' } },
  { type: 'morsure', la: 16.6520, lo: -14.9590, fiche: null },
  { type: 'malaise', la: 14.6937, lo: -17.4441, fiche: { nom: 'Fatou (fictif)', annee: '1958', resume: 'Groupe B-. Hypertension, Maladie du cœur. Allergies : pénicilline' } },
  { type: 'enfant', la: 12.5833, lo: -16.2719, fiche: { nom: 'Ibrahima (fictif)', annee: '2021', resume: 'Drépanocytose' } },
];
let prochainScenario = 0;
export function creerAlerteDemo() {
  const sc = SCENARIOS[prochainScenario++ % SCENARIOS.length];
  const bruit = () => (Math.random() - 0.5) * 0.01;
  return creerSuivi({ ...sc, la: sc.la + bruit(), lo: sc.lo + bruit(), precision: 10 + Math.round(Math.random() * 30) }, { demo: true });
}

export function effacerAlertesDemo() {
  let n = 0;
  for (const [id, s] of suivis) if (s.demo) { suivis.delete(id); n++; }
  return { effacees: n };
}

setInterval(() => {
  for (const s of suivis.values()) {
    if (!s.demo || s.termine || s.la === undefined) continue;
    s.la += (Math.random() - 0.5) * 0.0006;
    s.lo += (Math.random() - 0.5) * 0.0006;
    s.maj = Date.now();
  }
}, 15000).unref();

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
