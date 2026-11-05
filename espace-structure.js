// Espace des structures de santé (hôpitaux, centres, postes…) : démonstration.
// L'équipe remet un code d'accès à une structure après l'avoir appelée. Avec ce code, la structure :
//   - voit les alertes Dawa en cours à moins de 30 km et peut signaler qu'elle se prépare ;
//   - met à jour son numéro, sa garde 24 h/24 et ses services (publiés dans l'app).
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { ErreurMetier } from './services.js';
import { structuresBase, publier, TYPES_SOIN } from './structures.js';
import { inserer, modifier, maintenant } from './persistance.js';
import { ajouterVerifie, JETON_ADMIN } from './admin.js';
import { alertesProches, marquerPreparation } from './suivi.js';

export const SERVICES = ['urgences', 'maternite', 'bloc', 'ambulance', 'transfusion', 'pediatrie', 'antivenin'];
const RAYON_KM = 30;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I

const hacher = (code) => createHash('sha256').update(String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const signer = (accesId) => createHmac('sha256', `structure|${JETON_ADMIN}`).update(String(accesId)).digest('base64url');

function nouveauCode() {
  let c = '';
  for (let i = 0; i < 8; i++) c += ALPHABET[randomInt(ALPHABET.length)];
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

function structure(id) {
  const s = structuresBase().find((x) => x.id === id);
  if (!s) throw new ErreurMetier('Structure inconnue.');
  return s;
}

// Jeton sans état : « id d'accès . signature ». Il survit aux redémarrages du serveur
// et cesse de marcher dès que l'équipe désactive l'accès.
export function structureConnectee(db, req) {
  const [id, sig] = String((req.headers.authorization || '').replace(/^Bearer\s+/i, '')).split('.');
  if (!id || !sig) return null;
  const attendu = Buffer.from(signer(id));
  const recu = Buffer.from(sig);
  if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) return null;
  const acces = db.prepare('SELECT id, structure_id FROM acces_structures WHERE id = ? AND actif = 1').get(Number(id));
  return acces ? acces.structure_id : null;
}

// Garde et services, pour la publication dans structures.json.
export function infosParStructure(db) {
  return new Map(db.prepare('SELECT structure_id, garde24h, services FROM infos_structures').all()
    .map((r) => [r.structure_id, { garde24h: Boolean(r.garde24h), services: r.services ? r.services.split(',') : [] }]));
}

export function routesStructure(db, lireCorps) {
  return {
    publiques: {
      'POST /api/structure/connexion': async (req) => {
        const { code } = await lireCorps(req);
        const acces = db.prepare('SELECT id, structure_id FROM acces_structures WHERE code_hash = ? AND actif = 1').get(hacher(code));
        if (!acces) throw new ErreurMetier('Code d\'accès incorrect ou désactivé.', 401);
        const s = structure(acces.structure_id);
        return { jeton: `${acces.id}.${signer(acces.id)}`, nom: s.n };
      },
    },

    // Routes appelées avec le jeton de la structure : (structureId, req) => …
    privees: {
      'GET /api/structure/moi': (sid) => {
        const s = structuresBase().find((x) => x.id === sid);
        const publiee = (s && infosParStructure(db).get(sid)) || { garde24h: false, services: [] };
        const ligneTel = db.prepare("SELECT tel, COALESCE(verifie_le, cree_le) AS le FROM numeros WHERE structure_id = ? AND statut = 'verifie' ORDER BY id DESC LIMIT 1").get(sid);
        return {
          structure: s && { id: s.id, nom: s.n, type: s.t, la: s.la, lo: s.lo, zone: s.r, tel: ligneTel?.tel || s.tel || '', tel_verifie_le: ligneTel?.le || null },
          infos: publiee,
          services_possibles: SERVICES,
          rayon_km: RAYON_KM,
          alertes: s ? alertesProches(s.la, s.lo, RAYON_KM, sid) : [],
        };
      },

      // Le numéro donné par la structure elle-même compte comme vérifié (source « structure »).
      'POST /api/structure/infos': async (sid, req) => {
        const { tel, garde24h, services } = await lireCorps(req);
        const s = structure(sid);
        if (!TYPES_SOIN.includes(s.t)) throw new ErreurMetier('Type de structure non pris en charge.');
        const liste = (Array.isArray(services) ? services : []).filter((x) => SERVICES.includes(x));
        if (tel && String(tel).trim()) {
          const actuel = db.prepare("SELECT tel FROM numeros WHERE structure_id = ? AND statut = 'verifie' ORDER BY id DESC LIMIT 1").get(sid);
          const n = await ajouterVerifie(db, { structure_id: sid, tel, source: 'structure', note: 'Saisi par la structure' }, { siDifferent: actuel?.tel });
          if (!n) throw new ErreurMetier(`Numéro invalide : « ${tel} ».`);
        }
        const champs = { garde24h: garde24h ? 1 : 0, services: liste.join(','), maj: maintenant() };
        const ligne = db.prepare('SELECT id FROM infos_structures WHERE structure_id = ?').get(sid);
        if (ligne) await modifier(db, 'infos_structures', ligne.id, champs);
        else await inserer(db, 'infos_structures', { structure_id: sid, ...champs });
        publier(db);
        return { ok: true };
      },

      'POST /api/structure/alertes/preparation': async (sid, req) => {
        const { id } = await lireCorps(req);
        return marquerPreparation(id, sid, structure(sid).n || 'Structure de santé');
      },
    },

    admin: {
      'GET /api/admin/acces': () => {
        const noms = new Map(structuresBase().map((s) => [s.id, s]));
        return db.prepare('SELECT id, structure_id, contact, actif, cree_le FROM acces_structures ORDER BY id DESC').all()
          .map((a) => ({ ...a, structure: noms.get(a.structure_id)?.n || '(sans nom)', type: noms.get(a.structure_id)?.t, zone: noms.get(a.structure_id)?.r }));
      },

      // Le code n'est montré qu'une fois : seule son empreinte est gardée.
      'POST /api/admin/acces': async (req) => {
        const { structure_id, contact } = await lireCorps(req);
        const s = structure(String(structure_id ?? ''));
        if (!TYPES_SOIN.includes(s.t)) throw new ErreurMetier('Les accès sont réservés aux structures de soins.');
        const code = nouveauCode();
        await inserer(db, 'acces_structures', {
          structure_id: s.id, code_hash: hacher(code), contact: String(contact ?? '').trim().slice(0, 120) || null, actif: 1,
        });
        return { code, structure: s.n };
      },

      'POST /api/admin/acces/desactiver': async (req) => {
        const { id } = await lireCorps(req);
        await modifier(db, 'acces_structures', Number(id), { actif: 0 });
        return { ok: true };
      },
    },
  };
}
