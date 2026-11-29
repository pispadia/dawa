// Application d'urgence Dawa : SOS, santé proche, premiers secours, fiche médicale.
// Tout marche hors connexion sauf l'envoi des signalements.
import { t, tFr, changerLangue, langueActuelle } from './i18n.js';
import { FICHES, FICHE_PAR_URGENCE } from './secours.js';
import { FICHES_EN } from './secours-en.js';
import { echapper, toast, demanderTexte } from './commun.js';
import { VILLES } from './villes.js';
import { illustration } from './illustrations.js';
import { vueGuide, demarrerGuide, arreterGuide, activerBoussole } from './guide.js';

const vue = document.getElementById('vue');

// --- Constantes -------------------------------------------------------------

const NUMEROS = [
  { n: '1515', cle: 'samu', icone: '🚑' },
  { n: '18', cle: 'pompiers', icone: '🚒' },
  { n: '17', cle: 'police', icone: '👮' },
];

const TYPES_URGENCE = [
  ['accouchement', '🤱'], ['accident', '🚗'], ['malaise', '😵'], ['saignement', '🩸'],
  ['morsure', '🐍'], ['brulure', '🔥'], ['enfant', '👶'], ['autre', '❗'],
];

// Les pompiers gèrent aussi les secours routiers et les incendies au Sénégal.
const NUMERO_PAR_URGENCE = { accident: '18', brulure: '18' };

const FILTRES = {
  tous: ['hopital', 'centre', 'maternite', 'poste', 'case', 'clinique'],
  urgence: ['hopital', 'centre', 'maternite'],
  poste: ['poste', 'case'],
  clinique: ['clinique', 'cabinet'],
  pharmacie: ['pharmacie'],
};
// Structures à prévenir pendant une alerte (pas les pharmacies ni les cabinets).
const TYPES_SOIN = ['hopital', 'centre', 'maternite', 'poste', 'case', 'clinique'];


// --- Stockage local (toujours protégé : mode privé, mémoire pleine…) ---------

function lire(cle, defaut, stockage = localStorage) {
  try { return JSON.parse(stockage.getItem(cle)) ?? defaut; } catch { return defaut; }
}
function ecrire(cle, valeur, stockage = localStorage) {
  try { stockage.setItem(cle, JSON.stringify(valeur)); return true; } catch { return false; }
}

const FICHE_VIDE = { nom: '', annee: '', groupe: '', allergies: '', maladies: [], traitements: '', notes: '', contacts: [], partageSecours: false };
let fiche = { ...FICHE_VIDE, ...lire('dawa.fiche', {}) };

// --- Position ---------------------------------------------------------------

let position = lire('dawa.position', null); // { la, lo, precision, quand }
let villeChoisie = lire('dawa.ville', null);

function obtenirPosition() {
  return new Promise((resoudre) => {
    if (!navigator.geolocation) return resoudre(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        position = { la: p.coords.latitude, lo: p.coords.longitude, precision: Math.round(p.coords.accuracy), quand: Date.now() };
        ecrire('dawa.position', position);
        resoudre(position);
      },
      () => resoudre(null),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  });
}

function origine() {
  if (position) return [position.la, position.lo];
  if (villeChoisie && VILLES[villeChoisie]) return VILLES[villeChoisie];
  return null;
}

function distanceKm([la1, lo1], [la2, lo2]) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const formatDistance = (km) => (km < 1 ? `${Math.round(km * 1000)} ${t('m')}` : `${km < 10 ? km.toFixed(1) : Math.round(km)} ${t('km')}`);

// --- Structures de santé (fichier mis en cache par le service worker) -------

let structures = null;
async function chargerStructures() {
  if (structures) return structures;
  try {
    const res = await fetch('/data/structures.json');
    structures = (await res.json()).structures;
  } catch {
    structures = [];
  }
  return structures;
}

function plusProches(types, nombre, { avecTel = false } = {}) {
  const o = origine();
  if (!o || !structures) return [];
  return structures
    .filter((s) => types.includes(s.t) && (!avecTel || s.tel))
    .map((s) => ({ ...s, km: distanceKm(o, [s.la, s.lo]) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, nombre);
}

const nomStructure = (s) => s.n || `${t(`ty_${s.t}`)} (${t('sans_nom')})`;
const lienItineraire = (s) => `https://www.google.com/maps/dir/?api=1&destination=${s.la},${s.lo}`;
const lienTel = (n) => `tel:${String(n).replace(/[^\d+]/g, '')}`;

// Garde 24 h/24 et services, déclarés par la structure dans son espace Dawa.
const ICONES_SERVICES = { urgences: '🚑', maternite: '🤱', bloc: '⚕️', ambulance: '🚐', transfusion: '🩸', pediatrie: '👶', antivenin: '🐍' };
function badgesServices(s) {
  const morceaux = [];
  if (s.g) morceaux.push(`<span class="pastille bleue">🕐 ${t('garde24')}</span>`);
  for (const k of s.sv || []) if (ICONES_SERVICES[k]) morceaux.push(`<span class="pastille">${ICONES_SERVICES[k]} ${t(`sv_${k}`)}</span>`);
  return morceaux.join('');
}

// Badge du numéro : vérifié par l'équipe (avec la date) ou encore à vérifier (numéro venu d'OSM).
function badgeNumero(s) {
  if (!s.tel) return '';
  if (!s.ok) return `<span class="pastille orange">${t('a_verifier')}</span>`;
  const date = s.vl ? new Date(`${s.vl}T12:00:00Z`).toLocaleDateString('fr-FR') : '';
  return `<span class="pastille verte">✔ ${date ? t('verifie_le', { date }) : t('verifie')}</span>`;
}

// SMS aux proches : un message par personne, l'un après l'autre. Un seul SMS à plusieurs numéros
// ne marche pas sur beaucoup de téléphones (Samsung notamment) ou part en MMS de groupe, qui demande internet.
const smsDejaEnvoye = (tel) => Boolean(alerte?.smsEnvoyes?.includes(tel));

function boutonSmsSuivant(contacts, texte) {
  const restants = contacts.filter((c) => !smsDejaEnvoye(c.tel));
  if (!restants.length) return `<p class="sms-tous-ok">✔ ${t('sms_tous_envoyes')}</p>`;
  const suivant = restants[0];
  const rang = contacts.length - restants.length + 1;
  const libelle = contacts.length === 1 || rang === 1
    ? `${t('envoyer_tous')}${contacts.length > 1 ? ` (${contacts.length})` : ''}`
    : t('sms_suivant', { nom: suivant.nom || suivant.tel, k: rang, n: contacts.length });
  return `<a class="bouton enorme" href="${echapper(lienSms([suivant.tel], texte))}" data-sms-tel="${echapper(suivant.tel)}">💬 ${echapper(libelle)}</a>`;
}

function lienSms(numeros, texte) {
  const sep = /iPhone|iPad|iPod/.test(navigator.userAgent) ? '&' : '?';
  return `sms:${numeros.map((n) => n.replace(/[^\d+]/g, '')).join(',')}${sep}body=${encodeURIComponent(texte)}`;
}

// --- Message d'alerte ---------------------------------------------------------

function resumeMedical() {
  const morceaux = [];
  if (fiche.groupe) morceaux.push(`Groupe ${fiche.groupe}`);
  if (fiche.allergies) morceaux.push(`Allergies : ${fiche.allergies}`);
  if (fiche.maladies.length) morceaux.push(fiche.maladies.map((m) => tFr(`m_${m}`)).join(', '));
  if (fiche.traitements) morceaux.push(`Traitement : ${fiche.traitements}`);
  return morceaux.join('. ');
}

function texteAlerte(alerte) {
  const lignes = [tFr('sms_texte', { type: tFr(`t_${alerte.type}`), nom: fiche.nom || 'Une personne' })];
  const p = alerte.position;
  lignes.push(p
    ? tFr('sms_position', { lien: `https://maps.google.com/?q=${p.la.toFixed(5)},${p.lo.toFixed(5)}`, m: p.precision })
      + (p.ancienne ? ' (dernière position connue)' : '')
    : tFr('sms_sans_position'));
  if (alerte.suivi) lignes.push(tFr('sms_suivi', { lien: lienSuivi(alerte.suivi.id) }));
  const med = resumeMedical();
  if (med) lignes.push(med);
  lignes.push(tFr('sms_fin'));
  return lignes.join('\n');
}

// --- Écran SOS -----------------------------------------------------------------
// L'alerte en cours est gardée en sessionStorage : elle survit au passage par l'appli Téléphone.

let etapeSos = lire('dawa.alerte', null, sessionStorage) ? 'alerte' : 'accueil';
let alerte = lire('dawa.alerte', null, sessionStorage);
let minuteurCompte = null;

function vueSos() {
  if (etapeSos === 'types') return vueTypes();
  if (etapeSos === 'compte') return vueCompte();
  if (etapeSos === 'alerte' && alerte) return vueAlerte();
  return `
    <section class="sos-accueil">
      <h1>${t('sos_titre')}</h1>
      <p class="sous-titre" style="margin:0 auto;max-width:34ch">${t('sos_aide')}</p>
      <button class="bouton-sos" data-action="sos" aria-label="SOS">${t('sos_bouton')}</button>
      <div class="titre-section">${t('numeros')}</div>
      ${blocNumeros()}
      <button class="bouton enorme secondaire" data-action="partager" style="margin-top:20px">📤 ${t('partager')}</button>
    </section>`;
}

// Partage du lien de l'app : feuille de partage du téléphone si elle existe, sinon WhatsApp.
async function partager() {
  const url = location.origin + '/';
  const texte = t('partage_texte');
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Dawa', text: texte, url });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return; // la personne a fermé la fenêtre de partage
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${texte} ${url}`)}`, '_blank', 'noopener');
}

const blocNumeros = () => `<div class="numeros">${NUMEROS.map((x) => `
  <a class="numero" href="${lienTel(x.n)}"><span>${x.icone}</span><b>${x.n}</b><small>${t(x.cle)}</small></a>`).join('')}</div>`;

function vueTypes() {
  return `
    <button class="bouton petit secondaire" data-action="sos-retour">← ${t('retour')}</button>
    <h1 style="margin-top:14px">${t('quel_type')}</h1>
    <div class="types">${TYPES_URGENCE.map(([type, icone]) => `
      <button class="type-urgence" data-action="choisir-type" data-type="${type}">${illustration(type, icone)}${t(`t_${type}`)}</button>`).join('')}
    </div>
    <div class="titre-section">${t('numeros')}</div>
    ${blocNumeros()}`;
}

function vueCompte() {
  return `
    <section class="compte">
      <h1>${t(`t_${alerte.type}`)}</h1>
      <p style="margin:0">${t('envoi_dans')}</p>
      <div class="chiffre" id="chiffre">${alerte.compte}</div>
      <button class="bouton enorme secondaire" data-action="annuler-alerte">${t('annuler')}</button>
    </section>`;
}

function etatPosition() {
  if (alerte.positionStatut === 'attente') return `<div class="etat-position">📡 ${t('position_cherche')}</div>`;
  if (alerte.position) {
    // GPS en échec : on a repris la dernière position connue, il faut le dire.
    if (alerte.position.ancienne) {
      const min = Math.max(1, Math.round((Date.now() - alerte.position.quand) / 60000));
      return `<div class="etat-position ko">📍 ${t('position_ancienne', { min })}
        <button class="bouton petit secondaire" data-action="reessayer-position" style="margin-left:auto">${t('reessayer')}</button></div>`;
    }
    return `<div class="etat-position ok">📍 ${t('position_ok', { m: alerte.position.precision })}</div>`;
  }
  return `<div class="etat-position ko">⚠️ ${t('position_ko')}
    <button class="bouton petit secondaire" data-action="reessayer-position" style="margin-left:auto">${t('reessayer')}</button></div>`;
}

function vueAlerte() {
  const principal = NUMERO_PAR_URGENCE[alerte.type] || '1515';
  const autres = NUMEROS.filter((x) => x.n !== principal);
  const infoPrincipal = NUMEROS.find((x) => x.n === principal);
  const texte = texteAlerte(alerte);
  const contacts = fiche.contacts.filter((c) => c.tel);
  // Une structure joignable à plus de 50 km n'aide pas : on montre alors seulement la plus proche.
  const soin = plusProches(TYPES_SOIN, 1, { avecTel: true }).find((s) => s.km <= 50);
  const plusProche = plusProches(TYPES_SOIN, 1)[0];
  const ficheGeste = FICHES.find((f) => f.id === FICHE_PAR_URGENCE[alerte.type]);

  return `
    <h1>🚨 ${t('alerte_titre')} : ${t(`t_${alerte.type}`)}</h1>
    ${etatPosition()}

    <section class="carte etape">
      <h2><span class="num">1</span>${t('etape_appeler')}</h2>
      <a class="bouton enorme sos" href="${lienTel(principal)}">${infoPrincipal.icone} ${t(infoPrincipal.cle)} : ${principal}</a>
      <div class="ligne-boutons">${autres.map((x) => `<a class="bouton secondaire" href="${lienTel(x.n)}">${x.icone} ${t(x.cle)} ${x.n}</a>`).join('')}</div>
      <p class="aide-petite">${t('appel_gratuit')}</p>
      ${blocPositionADire(plusProche)}
    </section>

    <section class="carte etape">
      <h2><span class="num">2</span>${t('etape_proches')}</h2>
      ${contacts.length ? `
        ${boutonSmsSuivant(contacts, texte)}
        <div class="contacts-alerte">${contacts.map((c) => `
          <div class="contact-alerte">
            <a class="bouton petit secondaire" href="${echapper(lienSms([c.tel], texte))}" data-sms-tel="${echapper(c.tel)}">${smsDejaEnvoye(c.tel) ? '✔' : '💬'} ${echapper(c.nom || c.tel)}</a>
            <a class="bouton petit secondaire" href="${lienTel(c.tel)}" aria-label="${t('appeler')} ${echapper(c.nom)}">📞 ${t('appeler')}</a>
          </div>`).join('')}</div>
        <p class="aide-petite">${t(contacts.length > 1 ? 'sms_un_par_un' : 'sms_appuie')}</p>`
      : `<p style="margin:0">${t('aucun_proche')}</p><a class="bouton secondaire" href="#fiche">${t('ajouter_proches')}</a>`}
      ${alerte.suivi ? `<p class="suivi-actif">🔴 ${t('suivi_actif')}</p>` : ''}
    </section>

    <section class="carte etape">
      <h2><span class="num">3</span>${t('etape_poste')}</h2>
      ${alerte.positionStatut === 'attente' || !structures ? '<p class="aide-petite">…</p>'
        : !origine() || !plusProche ? `<p class="aide-petite">${t('position_ko')}</p><a class="bouton secondaire" href="#proche">🏥 ${t('nav_proche')}</a>`
        // La plus proche d'abord, même sans numéro : c'est là qu'on ira.
        : `<p class="sous-etape">📍 ${t('la_plus_proche')}</p>${carteStructureAlerte(plusProche, texte)}
          ${plusProche.tel ? '' : soin
            ? `<p class="sous-etape">📞 ${t('la_plus_proche_joignable')}</p>${carteStructureAlerte(soin, texte)}`
            : `<p class="aide-petite">${t('aucune_structure_joignable')}</p>`}`}
    </section>

    ${ficheGeste ? `
      <a class="carte etape" href="#secours/${ficheGeste.id}" style="text-decoration:none;color:inherit">
        <h2><span class="mini-illu">${illustration(ficheGeste.id, ficheGeste.icone)}</span>${t('gestes')} :${echapper(contenuFiche(ficheGeste).titre)} →</h2>
      </a>` : ''}

    ${blocFicheSecours()}

    <button class="bouton enorme secondaire" data-action="fin-alerte" style="margin-top:20px">${t('fin_urgence')}</button>`;
}

function carteStructureAlerte(s, texte) {
  return `
    <div class="structure-alerte">
      <div><b>${echapper(nomStructure(s))}</b> <span class="pastille">${t(`ty_${s.t}`)}</span><br>
        <span class="aide-petite">${formatDistance(s.km)}${s.v ? ` · ${echapper(s.v)}` : ''}${s.tel ? ` · ${echapper(s.tel)}` : ` · ${t('pas_de_numero')}`}</span> ${badgeNumero(s)}${badgesServices(s)}</div>
      <div class="ligne-boutons">
        ${s.tel ? `<a class="bouton" href="${lienTel(s.tel)}">📞 ${t('appeler')}</a>
        <a class="bouton secondaire" href="${echapper(lienSms([s.tel], texte))}">💬 ${t('sms')}</a>` : ''}
        <a class="bouton ${s.tel ? 'secondaire' : ''}" href="#guide/${s.id}">🧭 ${t('guider')}</a>
        <a class="bouton secondaire" href="${lienItineraire(s)}" target="_blank" rel="noopener">🗺️ ${t('itineraire')}</a>
      </div>
    </div>`;
}

// Sans crédit ni internet, l'appel au 1515 reste possible : il faut alors pouvoir dire où on est.
function blocPositionADire(plusProche) {
  const p = alerte.position;
  if (!p) return '';
  const repere = plusProche && plusProche.km <= 3 ? t('pres_de', { lieu: nomStructure(plusProche) }) : '';
  const zone = plusProche?.r ? `${t('zone_de', { ville: plusProche.r })}` : '';
  return `
    <div class="position-a-dire">
      <div class="aide-petite">🗣️ ${t('dire_position')}</div>
      ${repere || zone ? `<div><b>${echapper([repere, zone].filter(Boolean).join(', '))}</b></div>` : ''}
      <div class="coords">${p.la.toFixed(5)}, ${p.lo.toFixed(5)}</div>
    </div>`;
}

function blocFicheSecours() {
  const lignes = [
    [t('nom'), fiche.nom],
    [t('annee'), fiche.annee],
    [t('groupe'), fiche.groupe],
    [t('allergies'), fiche.allergies],
    [t('maladies'), fiche.maladies.map((m) => t(`m_${m}`)).join(', ')],
    [t('traitements'), fiche.traitements],
    [t('notes'), fiche.notes],
  ].filter(([, v]) => v);
  if (!lignes.length) return '';
  return `
    <section class="carte fiche-secours" style="margin-top:14px">
      <h2>🩺 ${t('ma_fiche_secours')}</h2>
      <dl>${lignes.map(([k, v]) => `<dt>${k}</dt><dd>${echapper(v)}</dd>`).join('')}</dl>
    </section>`;
}

async function lancerAlerte(type) {
  alerte = { type, compte: 5, position: null, positionStatut: 'attente', debut: Date.now() };
  etapeSos = 'compte';
  rendre();
  // On cherche la position pendant le compte à rebours pour gagner du temps.
  const p = obtenirPosition();
  chargerStructures();
  minuteurCompte = setInterval(() => {
    alerte.compte -= 1;
    const el = document.getElementById('chiffre');
    if (el) el.textContent = alerte.compte;
    if (alerte.compte <= 0) {
      clearInterval(minuteurCompte);
      etapeSos = 'alerte';
      ecrire('dawa.alerte', alerte, sessionStorage);
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      rendre();
      demarrerSuivi();
    }
  }, 1000);
  const trouvee = await p;
  if (!alerte) return;
  // Sans GPS, on se rabat sur la dernière position connue.
  alerte.position = trouvee || (position ? { ...position, ancienne: true } : null);
  alerte.positionStatut = alerte.position ? 'ok' : 'ko';
  if (etapeSos === 'alerte') ecrire('dawa.alerte', alerte, sessionStorage);
  if (alerte.suivi && alerte.position) envoyerPositionSuivi(alerte.position, true);
  await chargerStructures();
  if (etapeSos === 'alerte' && location.hash.startsWith('#sos')) rendre();
}

// --- Suivi de la position en direct (pour les proches) ---------------------------
// Avec internet, l'alerte crée un lien de suivi ajouté au SMS. Tant que l'alerte dure,
// la position y est envoyée toutes les 15 s au plus. Sans internet, le SMS garde la position fixe.

const lienSuivi = (id) => `${location.origin}/suivi?i=${encodeURIComponent(id)}`;
let veilleSuivi = null;
let dernierEnvoiSuivi = 0;
let creationSuivi = false;

async function demarrerSuivi() {
  if (!alerte || etapeSos !== 'alerte' || alerte.suivi || creationSuivi) return;
  creationSuivi = true;
  try {
    const p = alerte.position;
    const res = await fetch('/api/suivi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(p ? { la: p.la, lo: p.lo, precision: p.precision } : {}),
        type: alerte.type,
        // La fiche ne part que si la personne l'a accepté dans « Ma fiche ».
        ...(fiche.partageSecours ? { fiche: { nom: fiche.nom, annee: fiche.annee, resume: resumeMedical() } } : {}),
      }),
    });
    if (!res.ok) return;
    const { id, cle } = await res.json();
    if (!alerte) {
      envoyerFinSuivi({ id, cle });
      return;
    }
    alerte.suivi = { id, cle };
    ecrire('dawa.alerte', alerte, sessionStorage);
    surveillerPosition();
    if (location.hash === '' || location.hash.startsWith('#sos')) rendre();
  } catch {
    // Pas d'internet : l'alerte marche sans suivi.
  } finally {
    creationSuivi = false;
  }
}

function envoyerPositionSuivi(p, forcer = false) {
  if (!alerte?.suivi || (!forcer && Date.now() - dernierEnvoiSuivi < 15000)) return;
  dernierEnvoiSuivi = Date.now();
  fetch(`/api/suivi/${encodeURIComponent(alerte.suivi.id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cle: alerte.suivi.cle, la: p.la, lo: p.lo, precision: p.precision }),
  }).catch(() => {});
}

function surveillerPosition() {
  if (veilleSuivi !== null || !navigator.geolocation) return;
  veilleSuivi = navigator.geolocation.watchPosition((g) => {
    if (!alerte) return;
    const p = { la: g.coords.latitude, lo: g.coords.longitude, precision: Math.round(g.coords.accuracy), quand: Date.now() };
    const avant = alerte.position;
    alerte.position = p;
    alerte.positionStatut = 'ok';
    ecrire('dawa.alerte', alerte, sessionStorage);
    envoyerPositionSuivi(p);
    // On redessine seulement si la position était inconnue ou ancienne (sinon l'écran bougerait sans arrêt).
    if ((!avant || avant.ancienne) && etapeSos === 'alerte' && location.hash.startsWith('#sos')) rendre();
  }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
}

function envoyerFinSuivi(suivi) {
  fetch(`/api/suivi/${encodeURIComponent(suivi.id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cle: suivi.cle, fin: true }),
    keepalive: true,
  }).catch(() => {});
}

function arreterSuivi() {
  if (veilleSuivi !== null) navigator.geolocation.clearWatch(veilleSuivi);
  veilleSuivi = null;
  if (alerte?.suivi) envoyerFinSuivi(alerte.suivi);
}

function terminerAlerte() {
  clearInterval(minuteurCompte);
  arreterSuivi();
  alerte = null;
  etapeSos = 'accueil';
  try { sessionStorage.removeItem('dawa.alerte'); } catch {}
  rendre();
}

// --- Santé proche ------------------------------------------------------------

// Par défaut tous les lieux de soins : en urgence, le plus proche compte plus que le type.
let filtreProche = 'tous';
let rechercheProcheEnCours = false;
let affichageProche = lire('dawa.affichage', 'liste'); // 'liste' ou 'carte'

// --- Carte (Leaflet, chargée seulement si on l'ouvre ; le fond de carte demande internet) ---
const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
let carteLeaflet = null;
let promesseLeaflet = null;
const COULEURS_TYPES = {
  hopital: '#d92d20', centre: '#e8590c', maternite: '#c2185b', poste: '#0f7b5a',
  case: '#2f9e44', clinique: '#1d5fa8', cabinet: '#5f3dc4', pharmacie: '#0b7285',
};

function chargerLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  promesseLeaflet ??= new Promise((resoudre, rejeter) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${LEAFLET}leaflet.min.css` });
    const js = Object.assign(document.createElement('script'), { src: `${LEAFLET}leaflet.min.js` });
    js.onload = () => resoudre(window.L);
    js.onerror = () => { promesseLeaflet = null; rejeter(new Error('leaflet')); };
    document.head.append(css, js);
  });
  return promesseLeaflet;
}

function detruireCarte() {
  if (carteLeaflet) { carteLeaflet.remove(); carteLeaflet = null; }
}

async function afficherCarte(liste) {
  const zone = document.getElementById('carte-structures');
  const o = origine();
  if (!zone || !o) return;
  let L;
  try {
    L = await chargerLeaflet();
  } catch {
    zone.innerHTML = `<p class="vide">🗺️ ${t('carte_hors_ligne')}</p>`;
    return;
  }
  if (!document.getElementById('carte-structures')) return; // l'écran a changé entre-temps
  detruireCarte();
  carteLeaflet = L.map(zone, { zoomControl: true }).setView(o, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© les contributeurs d\'OpenStreetMap',
  }).addTo(carteLeaflet);
  L.circleMarker(o, { radius: 9, color: '#fff', weight: 3, fillColor: '#1d5fa8', fillOpacity: 1 })
    .addTo(carteLeaflet).bindPopup(`<b>${t('vous_etes_ici')}</b>`);
  const points = [o];
  for (const s of liste) {
    const tel = s.tel ? `<a href="${lienTel(s.tel)}">📞 ${t('appeler')}</a> · ` : '';
    L.circleMarker([s.la, s.lo], { radius: 8, color: '#fff', weight: 2, fillColor: COULEURS_TYPES[s.t] || '#555', fillOpacity: 0.95 })
      .addTo(carteLeaflet)
      .bindPopup(`<b>${echapper(nomStructure(s))}</b><br>${t(`ty_${s.t}`)} · ${formatDistance(s.km)}<br>${s.tel ? `${badgeNumero(s)}<br>` : ''}${badgesServices(s) ? `${badgesServices(s)}<br>` : ''}${tel}<a href="#guide/${s.id}">🧭 ${t('guider')}</a>`);
    points.push([s.la, s.lo]);
  }
  // On cadre sur les 5 plus proches pour rester lisible.
  carteLeaflet.fitBounds(L.latLngBounds(points.slice(0, 6)), { padding: [30, 30], maxZoom: 15 });
}

function vueProche() {
  const o = origine();
  const liste = o ? plusProches(FILTRES[filtreProche], 25) : [];
  const libelleFiltre = { tous: 'f_tous', urgence: 'f_urgence', poste: 'f_poste', clinique: 'f_clinique', pharmacie: 'f_pharmacie' };
  return `
    <h1>${t('proche_titre')}</h1>
    <p class="sous-titre">${t('proche_aide')}</p>
    <div class="carte position-choix">
      <button class="bouton" data-action="ma-position" ${rechercheProcheEnCours ? 'disabled' : ''}>
        📍 ${rechercheProcheEnCours ? t('position_cherche') : t('ma_position')}</button>
      <div>
        <label for="ville">${t('ou_choisir')}</label>
        <select id="ville" data-action="ville">
          <option value="">—</option>
          ${Object.keys(VILLES).map((v) => `<option ${!position && villeChoisie === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      ${position ? `<p class="aide-petite" style="grid-column:1/-1">${t('position_ok', { m: position.precision })}</p>` : ''}
    </div>
    <div class="filtres" role="group">${Object.keys(FILTRES).map((f) => `
      <button data-action="filtre" data-filtre="${f}" aria-pressed="${f === filtreProche}">${t(libelleFiltre[f])}</button>`).join('')}
    </div>
    ${filtreProche === 'pharmacie' ? `<a class="carte" href="/pharmacies" style="display:block;margin-bottom:10px;text-decoration:none">💊 ${t('pharmacies_garde')} →</a>` : ''}
    ${o ? `<div class="bascule-affichage" role="group">
      <button data-action="affichage" data-affichage="liste" aria-pressed="${affichageProche === 'liste'}">📋 ${t('vue_liste')}</button>
      <button data-action="affichage" data-affichage="carte" aria-pressed="${affichageProche === 'carte'}">🗺️ ${t('vue_carte')}</button>
    </div>` : ''}
    ${o && affichageProche === 'carte' ? `<div id="carte-structures" class="carte-structures"><p class="vide">…</p></div>` : ''}
    <div class="liste-pharmas ${affichageProche === 'carte' ? 'cache' : ''}">${!o ? '' : !structures ? '<p class="vide">…</p>' : liste.map((s) => `
      <article class="carte structure">
        <div class="structure-tete">
          <div>
            <div class="structure-nom">${echapper(nomStructure(s))}</div>
            <div class="pharma-meta"><span class="pastille">${t(`ty_${s.t}`)}</span>${s.v ? `<span>${echapper(s.v)}</span>` : ''}${s.tel ? `<span>${echapper(s.tel)}</span>` : ''}${badgeNumero(s)}${badgesServices(s)}</div>
          </div>
          <div class="structure-dist">${formatDistance(s.km)}</div>
        </div>
        <div class="ligne-boutons">
          ${s.tel ? `<a class="bouton petit" href="${lienTel(s.tel)}">📞 ${t('appeler')}</a>`
            : `<button class="bouton petit secondaire" data-action="proposer-numero" data-id="${s.id}">➕ ${t('ajouter_numero')}</button>`}
          <a class="bouton petit secondaire" href="#guide/${s.id}">🧭 ${t('guider')}</a>
          <a class="bouton petit secondaire" href="${lienItineraire(s)}" target="_blank" rel="noopener">🗺️ ${t('itineraire')}</a>
        </div>
        <button class="lien-discret" data-action="signaler" data-id="${s.id}">${t('signaler')}</button>
      </article>`).join('')}
    </div>
    <p class="aide-petite" style="margin-top:16px;text-align:center">${t('source_osm')}</p>`;
}

// Le numéro proposé n'apparaît qu'après vérification par l'équipe (appel à la structure).
async function proposerNumero(id) {
  const s = structures?.find((x) => x.id === id);
  const tel = await demanderTexte(t('numero_question', { nom: s ? nomStructure(s) : '' }), { type: 'tel', placeholder: '77 123 45 67', valider: t('envoyer'), annuler: t('annuler') });
  if (!tel || !tel.trim()) return;
  try {
    const res = await fetch('/api/numeros', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structure_id: id, tel }),
    });
    const r = await res.json().catch(() => ({}));
    toast(res.ok ? t('numero_merci') : r.erreur || t('hors_ligne'));
  } catch {
    toast(t('hors_ligne'));
  }
}

async function signaler(id) {
  const s = structures?.find((x) => x.id === id);
  const message = await demanderTexte(t('signale_question'), { valider: t('envoyer'), annuler: t('annuler') });
  if (!message || !message.trim()) return;
  try {
    const res = await fetch('/api/signalements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structure_id: id, nom: s ? nomStructure(s) : '', message }),
    });
    if (!res.ok) throw new Error();
    toast(t('signale_merci'));
  } catch {
    toast(t('hors_ligne'));
  }
}

// --- Premiers secours ----------------------------------------------------------

// Texte d'une fiche dans la langue choisie : anglais complet ; wolof et pulaar pour le titre seulement
// (le corps reste en français en attendant une traduction relue).
function contenuFiche(f) {
  const l = langueActuelle();
  const en = l === 'en' ? FICHES_EN[f.id] : null;
  if (en) return { titre: en.titre, faire: en.faire, eviter: en.eviter, danger: en.danger, lang: 'en-GB' };
  return { titre: f.titre[l] || f.titre.fr, faire: f.faire, eviter: f.eviter, danger: f.danger, lang: 'fr-FR' };
}

function vueSecours() {
  return `
    <h1>${t('secours_titre')}</h1>
    <p class="sous-titre">${t('secours_aide')}</p>
    <p class="avertissement">⚠️ ${t('a_valider')}</p>
    <div class="liste-fiches">${FICHES.map((f) => `
      <a class="carte-fiche" href="#secours/${f.id}">${illustration(f.id, f.icone)}${echapper(contenuFiche(f).titre)}</a>`).join('')}
    </div>`;
}

function vueFicheSecours(id) {
  const f = FICHES.find((x) => x.id === id);
  if (!f) return vueSecours();
  const l = langueActuelle();
  const c = contenuFiche(f);
  const info = NUMEROS.find((x) => x.n === f.numero);
  return `
    <a class="bouton petit secondaire" href="#secours">← ${t('retour')}</a>
    <h1 style="margin-top:14px">${f.icone} ${echapper(c.titre)}</h1>
    <a class="bouton enorme sos" href="${lienTel(f.numero)}">${info.icone} ${t('appelle_dabord', { n: f.numero })}</a>
    <div class="ligne-boutons" style="margin-top:10px">
      <button class="bouton secondaire" data-action="ecouter" data-id="${f.id}">🔊 ${t('ecouter')}</button>
    </div>
    ${l === 'wo' ? `<p class="aide-petite" style="margin-top:8px">${t(audiosWolof.includes(f.id) ? 'audio_wolof' : 'audio_wolof_bientot')}</p>` : ''}
    <section class="carte bloc"><h2>✅ ${t('a_faire')}</h2><ol class="etapes">${c.faire.map((x) => `<li><span>${echapper(x)}</span></li>`).join('')}</ol></section>
    <section class="carte bloc"><h2>🚫 ${t('a_eviter')}</h2><ul class="liste-eviter">${c.eviter.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul></section>
    ${c.danger ? `<section class="carte bloc"><h2>⚠️ ${t('danger')}</h2><ul class="liste-danger">${c.danger.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul></section>` : ''}
    <p class="avertissement" style="margin-top:16px">⚠️ ${t('a_valider')}</p>`;
}

// Fiches qui ont un enregistrement en wolof (liste gardée pour le hors ligne).
let audiosWolof = lire('dawa.audios', []);
fetch('/api/audio').then((r) => r.json()).then((r) => {
  const avant = audiosWolof.join();
  audiosWolof = r.wo || [];
  ecrire('dawa.audios', audiosWolof);
  if (avant !== audiosWolof.join() && location.hash.startsWith('#secours/')) rendre();
}).catch(() => {});

let lectureEnCours = null;
function ecouter(id, bouton) {
  const f = FICHES.find((x) => x.id === id);
  if (lectureEnCours) {
    lectureEnCours.stop();
    return;
  }
  const finir = () => { lectureEnCours = null; bouton.textContent = `🔊 ${t('ecouter')}`; };
  const lireTexteFrancais = () => {
    if (!('speechSynthesis' in window)) return finir();
    // Anglais : lu en anglais ; autres langues : le texte français (seul corps complet disponible).
    const c = langueActuelle() === 'en' ? contenuFiche(f) : { ...f, titre: f.titre.fr, lang: 'fr-FR' };
    const aEviter = c.lang === 'en-GB' ? t('a_eviter') : tFr('a_eviter');
    const texte = [c.titre, ...c.faire, aEviter, ...c.eviter, ...(c.danger || [])].join('. ');
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = c.lang;
    u.rate = 0.95;
    u.onend = finir;
    u.onerror = finir;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    lectureEnCours = { stop: () => { speechSynthesis.cancel(); finir(); } };
  };
  bouton.textContent = `⏹ ${t('arreter')}`;
  // L'enregistrement en wolof de l'équipe passe en priorité ; sinon, lecture du texte français.
  if (langueActuelle() === 'wo' && audiosWolof.includes(id)) {
    const audio = new Audio(`/audio/${id}-wo`);
    audio.onended = finir;
    audio.onerror = lireTexteFrancais;
    audio.play().catch(lireTexteFrancais);
    lectureEnCours = { stop: () => { audio.pause(); finir(); } };
  } else {
    lireTexteFrancais();
  }
}

// --- Ma fiche médicale ---------------------------------------------------------

const MALADIES = ['diabete', 'hypertension', 'drepanocytose', 'asthme', 'epilepsie', 'cardiaque', 'grossesse', 'vih'];
const GROUPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function vueMaFiche() {
  const contacts = fiche.contacts.length ? fiche.contacts : [{ nom: '', tel: '' }];
  return `
    <h1>${t('fiche_titre')}</h1>
    <p class="note-confidentialite">🔒 ${t('fiche_aide')}</p>
    <form id="form-fiche" class="formulaire">
      <div class="carte formulaire">
        <div><label for="f-nom">${t('nom')}</label><input id="f-nom" name="nom" value="${echapper(fiche.nom)}" maxlength="60" autocomplete="name"></div>
        <div class="ligne">
          <div><label for="f-annee">${t('annee')}</label><input id="f-annee" name="annee" inputmode="numeric" maxlength="4" value="${echapper(fiche.annee)}"></div>
          <div><label for="f-groupe">${t('groupe')}</label>
            <select id="f-groupe" name="groupe"><option value="">${t('inconnu')}</option>
              ${GROUPES.map((g) => `<option ${fiche.groupe === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
        </div>
        <div><label for="f-allergies">${t('allergies')}</label><input id="f-allergies" name="allergies" placeholder="${t('allergies_ex')}" value="${echapper(fiche.allergies)}" maxlength="120"></div>
        <div><label>${t('maladies')}</label><div class="cases">${MALADIES.map((m) => `
          <label><input type="checkbox" name="maladies" value="${m}" ${fiche.maladies.includes(m) ? 'checked' : ''}> ${t(`m_${m}`)}</label>`).join('')}</div></div>
        <div><label for="f-traitements">${t('traitements')}</label><input id="f-traitements" name="traitements" value="${echapper(fiche.traitements)}" maxlength="120"></div>
        <div><label for="f-notes">${t('notes')}</label><textarea id="f-notes" name="notes" maxlength="300">${echapper(fiche.notes)}</textarea></div>
      </div>
      <div class="carte formulaire">
        <h2 style="margin:0">📇 ${t('contacts')}</h2>
        <div id="contacts" class="formulaire">${contacts.map(ligneContact).join('')}</div>
        <button type="button" class="bouton petit secondaire" data-action="ajouter-contact" style="justify-self:start">+ ${t('ajouter')}</button>
      </div>
      <label class="carte case-partage"><input type="checkbox" name="partage" ${fiche.partageSecours ? 'checked' : ''}>
        <span><b>${t('partage_secours')}</b><br><span class="aide-petite">${t('partage_secours_aide')}</span></span></label>
      <button class="bouton enorme" type="submit">${t('enregistrer')}</button>
    </form>`;
}

const ligneContact = (c) => `
  <div class="contact-ligne">
    <div class="champ-nom"><label>${t('contact_nom')}</label><input name="c-nom" value="${echapper(c.nom)}" maxlength="40"></div>
    <div><label>${t('contact_tel')}</label><input name="c-tel" value="${echapper(c.tel)}" inputmode="tel" placeholder="77 123 45 67" maxlength="20"></div>
    <button type="button" class="bouton petit danger" data-action="retirer-contact" aria-label="${t('retirer')}">✕</button>
  </div>`;

// « 77 123 45 67 » devient « +221771234567 » pour que le SMS parte même depuis l'étranger.
function normaliserTel(brut) {
  const n = String(brut).replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (/^[1-9]\d{8}$/.test(n)) return `+221${n}`;
  return n;
}

function enregistrerFiche(form) {
  const d = new FormData(form);
  const noms = d.getAll('c-nom');
  const tels = d.getAll('c-tel');
  fiche = {
    nom: String(d.get('nom') || '').trim(),
    annee: String(d.get('annee') || '').replace(/\D/g, ''),
    groupe: String(d.get('groupe') || ''),
    allergies: String(d.get('allergies') || '').trim(),
    maladies: d.getAll('maladies').map(String),
    traitements: String(d.get('traitements') || '').trim(),
    notes: String(d.get('notes') || '').trim(),
    contacts: tels.map((tel, i) => ({ nom: String(noms[i] || '').trim(), tel: normaliserTel(tel) }))
      .filter((c) => c.tel.replace(/\D/g, '').length >= 9)
      .slice(0, 6),
    partageSecours: d.get('partage') === 'on',
  };
  toast(ecrire('dawa.fiche', fiche) ? t('enregistre') : t('stockage_ko'));
  rendre();
}

// --- Routeur et navigation -----------------------------------------------------

const ONGLETS = [
  ['sos', '🆘', 'nav_sos'],
  ['proche', '🏥', 'nav_proche'],
  ['secours', '🩹', 'nav_secours'],
  ['fiche', '🪪', 'nav_fiche'],
];

function rendre() {
  const [onglet, param] = (location.hash.slice(1) || 'sos').split('/');
  document.getElementById('barre-nav').innerHTML = ONGLETS.map(([id, icone, cle]) => `
    <a href="#${id}" class="${id === 'sos' ? 'nav-sos' : ''}" ${id === onglet ? 'aria-current="page"' : ''}><span>${icone}</span><span>${t(cle)}</span></a>`).join('');
  document.querySelectorAll('[data-langue]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.langue === langueActuelle()));
  const avisLangue = document.getElementById('avis-langue');
  avisLangue.textContent = langueActuelle() === 'ff' ? `⚠️ ${tFr('a_relire')}` : '';
  avisLangue.classList.toggle('cache', langueActuelle() !== 'ff');

  if (onglet !== 'guide') arreterGuide();
  detruireCarte();

  if (onglet === 'guide') {
    if (!structures) {
      vue.innerHTML = '<p class="vide">…</p>';
      chargerStructures().then(() => location.hash.startsWith('#guide') && rendre());
      return;
    }
    const s = structures.find((x) => x.id === param);
    if (!s) { location.hash = '#proche'; return; }
    vue.innerHTML = vueGuide(s, echapper(nomStructure(s)), { tel: s.tel ? lienTel(s.tel) : '', itineraire: lienItineraire(s) });
    demarrerGuide(s, alerte?.position || position);
  } else if (onglet === 'proche') {
    vue.innerHTML = vueProche();
    if (!structures) chargerStructures().then(() => location.hash.startsWith('#proche') && rendre());
    else if (affichageProche === 'carte') afficherCarte(plusProches(FILTRES[filtreProche], 25));
  } else if (onglet === 'secours') {
    vue.innerHTML = param ? vueFicheSecours(param) : vueSecours();
  } else if (onglet === 'fiche') {
    vue.innerHTML = vueMaFiche();
  } else {
    vue.innerHTML = vueSos();
  }
}

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  if (lectureEnCours) lectureEnCours.stop();
  rendre();
});

// On note chaque SMS ouvert (sans bloquer le lien) ; au retour dans Dawa, le bouton passe au proche suivant.
vue.addEventListener('click', (e) => {
  const lien = e.target.closest('[data-sms-tel]');
  if (!lien || !alerte) return;
  alerte.smsEnvoyes = [...new Set([...(alerte.smsEnvoyes || []), lien.dataset.smsTel])];
  ecrire('dawa.alerte', alerte, sessionStorage);
  setTimeout(() => { if (surEcranAlerte()) rendre(); }, 800);
});
const surEcranAlerte = () => Boolean(alerte) && etapeSos === 'alerte' && (location.hash.slice(1) || 'sos').startsWith('sos');
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && surEcranAlerte()) rendre();
});

vue.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'SELECT') return;
  const action = el.dataset.action;
  if (action === 'sos') { etapeSos = 'types'; rendre(); }
  else if (action === 'sos-retour') { etapeSos = 'accueil'; rendre(); }
  else if (action === 'choisir-type') lancerAlerte(el.dataset.type);
  else if (action === 'annuler-alerte' || action === 'fin-alerte') terminerAlerte();
  else if (action === 'reessayer-position') {
    alerte.positionStatut = 'attente';
    rendre();
    obtenirPosition().then((p) => {
      if (!alerte) return;
      alerte.position = p || (alerte.position && { ...alerte.position, ancienne: true });
      alerte.positionStatut = alerte.position ? 'ok' : 'ko';
      ecrire('dawa.alerte', alerte, sessionStorage);
      if (alerte.suivi && p) envoyerPositionSuivi(p, true);
      rendre();
    });
  } else if (action === 'ma-position') {
    rechercheProcheEnCours = true;
    rendre();
    Promise.all([obtenirPosition(), chargerStructures()]).then(([p]) => {
      rechercheProcheEnCours = false;
      if (!p) toast(t('position_ko'));
      rendre();
    });
  } else if (action === 'filtre') { filtreProche = el.dataset.filtre; rendre(); }
  else if (action === 'affichage') { affichageProche = el.dataset.affichage; ecrire('dawa.affichage', affichageProche); rendre(); }
  else if (action === 'partager') partager();
  else if (action === 'signaler') signaler(el.dataset.id);
  else if (action === 'proposer-numero') proposerNumero(el.dataset.id);
  else if (action === 'guide-retour') { if (history.length > 1) history.back(); else location.hash = '#proche'; }
  else if (action === 'activer-boussole') activerBoussole();
  else if (action === 'ecouter') ecouter(el.dataset.id, el);
  else if (action === 'ajouter-contact') document.getElementById('contacts').insertAdjacentHTML('beforeend', ligneContact({ nom: '', tel: '' }));
  else if (action === 'retirer-contact') el.closest('.contact-ligne').remove();
});

vue.addEventListener('change', (e) => {
  if (e.target.id === 'ville') {
    villeChoisie = e.target.value || null;
    // Choisir une ville remplace la position GPS pour la recherche.
    position = null;
    try { localStorage.removeItem('dawa.position'); } catch {}
    ecrire('dawa.ville', villeChoisie);
    chargerStructures().then(rendre);
  }
});

vue.addEventListener('submit', (e) => {
  if (e.target.id === 'form-fiche') {
    e.preventDefault();
    enregistrerFiche(e.target);
  }
});

document.querySelectorAll('[data-langue]').forEach((b) => b.addEventListener('click', () => {
  changerLangue(b.dataset.langue);
  rendre();
  majHorsLigne();
}));

// --- Hors ligne et installation ------------------------------------------------

const bandeau = document.getElementById('bandeau-hors-ligne');
function majHorsLigne() {
  bandeau.textContent = t('hors_ligne');
  bandeau.classList.toggle('cache', navigator.onLine);
}
window.addEventListener('online', majHorsLigne);
window.addEventListener('offline', majHorsLigne);

let invitationInstall = null;
const boutonInstaller = document.getElementById('installer');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  invitationInstall = e;
  boutonInstaller.textContent = `⬇ ${t('installer')}`;
  boutonInstaller.classList.remove('cache');
});
boutonInstaller.addEventListener('click', async () => {
  if (!invitationInstall) return;
  invitationInstall.prompt();
  await invitationInstall.userChoice;
  invitationInstall = null;
  boutonInstaller.classList.add('cache');
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

changerLangue(langueActuelle());
majHorsLigne();
rendre();
// Alerte en cours retrouvée (retour depuis l'appli Téléphone ou SMS) : le suivi reprend.
if (alerte && etapeSos === 'alerte') {
  if (alerte.suivi) surveillerPosition();
  else demarrerSuivi();
}
// On charge les structures dès l'ouverture : en cas d'alerte, elles sont déjà prêtes.
chargerStructures().then(() => { if (alerte || location.hash.startsWith('#proche')) rendre(); });
