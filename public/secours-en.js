// English version of the first-aid sheets (same order and ids as secours.js).
// ⚠️ Translation of the French draft: to be reviewed together with the French sheets by a health professional.

export const FICHES_EN = {
  inconscient: {
    titre: 'Unconscious person',
    faire: [
      'Speak loudly to them and touch their shoulders. If they do not react, call 1515.',
      'Check if they are breathing: does the chest rise? Watch and listen for 10 seconds.',
      'If they are breathing: turn them on their side (recovery position), head slightly tilted back, mouth towards the ground.',
      'If they are not breathing: lay them on their back on a hard surface. Put one hand on top of the other in the centre of the chest, arms straight.',
      'Push hard and fast: press down 5 cm, about 2 times per second. Do not stop until help arrives. If someone can take over, swap every 2 minutes.',
      'Cover them so they do not get cold and stay with them.',
    ],
    eviter: [
      'Do not give them anything to drink or eat.',
      'Do not leave them on their back if they are breathing: they could choke.',
      'Do not throw water on their face.',
    ],
  },
  etouffement: {
    titre: 'Choking',
    faire: [
      'If the person is coughing hard: let them cough and encourage them. Do not hit their back.',
      'If they can no longer speak or breathe: lean them forward and give 5 firm blows on the back, between the shoulder blades, with the flat of your hand.',
      'If it does not come out: stand behind them, place a fist above the belly button, your other hand over it, and pull hard inwards and upwards, 5 times.',
      'Alternate 5 back blows and 5 abdominal thrusts until it comes out.',
      'For a baby under one year: lay the baby along your forearm, head lower than the body, and give 5 back blows. Then turn the baby over and press 5 times in the centre of the chest with 2 fingers.',
      'If the person loses consciousness: call 1515 and start chest compressions (sheet "Unconscious person").',
    ],
    eviter: [
      'Do not put your fingers blindly down their throat.',
      'Do not shake a baby by the feet.',
      'Do not give water to drink.',
    ],
  },
  saignement: {
    titre: 'Severe bleeding',
    faire: [
      'Press hard and directly on the wound with a clean cloth (wrapper, T-shirt) or with your hand protected by a plastic bag.',
      'Do not release the pressure. If the cloth is soaked, add another one on top without removing the first.',
      'Lay the person down and raise their legs if they are pale or dizzy.',
      'Once the bleeding has stopped, tie a firm bandage with a cloth.',
      'Cover the person and talk to them while waiting for help.',
    ],
    eviter: [
      'Do not put earth, ash, coffee, oil or plants on the wound.',
      'Do not pull out an object stuck in the wound: press around it.',
      'Do not release the pressure to "have a look".',
    ],
  },
  accouchement: {
    titre: 'Unexpected birth',
    faire: [
      'Call 1515 or the midwife at the health post. Keep the phone close to you.',
      'Wash your hands well with soap. Settle the mother on a clean cloth, lying down or half sitting.',
      'Let the baby come out on its own with the pushes. Gently support its head, never pull.',
      'Dry the baby straight away with a clean cloth and lay it naked on its mother\'s belly (skin to skin). Cover them both.',
      'If the baby does not cry or breathe: rub its back and dry it vigorously.',
      'Put the baby to the breast as soon as possible.',
      'The placenta comes out on its own, usually within 30 minutes. Keep it to show the midwife.',
      'Then go to the health post or maternity ward, even if everything seems fine.',
    ],
    eviter: [
      'Never pull on the baby or on the cord.',
      'Do not cut the cord without a new blade and clean thread: wait for the midwife.',
      'Do not put anything on the cord (dung, powder, oil).',
      'Do not leave the baby alone or uncovered.',
    ],
    danger: [
      'the mother is bleeding heavily (the cloth is soaked)',
      'the mother has convulsions or a strong headache',
      'the baby is not breathing well or turns blue',
      'the placenta has not come out after 30 minutes',
    ],
  },
  serpent: {
    titre: 'Snake bite',
    faire: [
      'Move the person away from the snake and reassure them: staying calm slows the venom.',
      'Lay them down and keep them as still as possible. They must not walk.',
      'Remove rings, bracelets, watch and shoes from the bitten limb, because it will swell.',
      'Keep the bitten limb still with a splint (stick and cloth), without tightening.',
      'Take them to the hospital or health centre as fast as possible, carried or by vehicle if you can.',
      'Note the time of the bite and, if possible, take a photo of the snake from a distance.',
    ],
    eviter: [
      'Do not use a tourniquet.',
      'Do not cut or suck the wound.',
      'Do not put a black stone, plants or ice on the bite.',
      'Do not waste time at a traditional healer: only the antivenom at the hospital works.',
      'Do not try to catch or kill the snake.',
    ],
  },
  scorpion: {
    titre: 'Scorpion sting',
    faire: [
      'Reassure the person and keep them calm.',
      'Wash the sting with soap and water.',
      'Put a cloth soaked in cool water on the sting to ease the pain.',
      'For a child: go to the health post straight away, even if the child seems fine.',
    ],
    eviter: [
      'Do not cut or suck the sting.',
      'No tourniquet.',
    ],
    danger: [
      'it is a child or an elderly person',
      'they sweat a lot, vomit, have trouble breathing or are shaking',
    ],
  },
  brulure: {
    titre: 'Burn',
    faire: [
      'If their clothes are on fire: roll the person on the ground or cover them with a blanket.',
      'Hold the burn under clean, cool (not ice-cold) water for 20 minutes.',
      'Remove rings, bracelets and any clothing that is not stuck to the skin.',
      'Cover the burn loosely with a clean cloth or cling film.',
      'Give the person something to drink if they are conscious and the burn is large.',
    ],
    eviter: [
      'No oil, shea butter, toothpaste, egg or plants.',
      'No ice directly on the skin.',
      'Do not burst blisters.',
      'Do not pull off clothing stuck to the skin.',
    ],
    danger: [
      'the burn is larger than the palm of the hand',
      'it is on the face, hands, feet or genitals',
      'it is a child, or an electrical or chemical burn',
    ],
  },
  convulsions: {
    titre: 'Seizures',
    faire: [
      'Move away anything that could hurt them (objects, fire, water).',
      'Protect their head with a folded piece of clothing or your hands.',
      'Check the time: note how long the shaking lasts.',
      'When the shaking stops, turn them on their side (recovery position).',
      'For a child with fever: remove extra clothing and go to the health post.',
    ],
    eviter: [
      'Do not put anything in their mouth: no spoon, no finger, no onion.',
      'Do not hold them down by force.',
      'Do not give them anything to drink during the seizure.',
    ],
    danger: [
      'the seizure lasts more than 5 minutes: call 1515',
      'it is the first seizure',
      'they do not wake up after the seizure',
      'the person is pregnant',
    ],
  },
  accident: {
    titre: 'Road accident',
    faire: [
      'Protect yourself first: park, turn on your hazard lights and wave to warn other vehicles.',
      'Call 18 (fire brigade). Give the exact place, the number of injured people and their condition.',
      'Switch off the engines of the vehicles involved. Do not let anyone smoke nearby.',
      'Talk to the injured, reassure them and cover them.',
      'If someone is bleeding heavily: press hard on the wound (sheet "Severe bleeding").',
      'If someone is not breathing: sheet "Unconscious person".',
    ],
    eviter: [
      'Do not move an injured person unless there is immediate danger (fire, drowning).',
      'Do not remove a motorcyclist\'s helmet.',
      'Do not give the injured anything to drink or eat.',
    ],
  },
  deshydratation: {
    titre: 'Child with diarrhoea',
    faire: [
      'Give ORS (oral rehydration salts) from the first watery stools, in small sips, after each stool.',
      'If you have no ORS: 1 litre of boiled and cooled water, 6 level teaspoons of sugar and ½ level teaspoon of salt.',
      'Keep breastfeeding and giving the usual food.',
      'Go to the health post: the health worker can give zinc for 10 days.',
      'Wash your hands with soap after changing the child.',
    ],
    eviter: [
      'Do not stop breastfeeding.',
      'Do not give anti-diarrhoea medicine without the health worker\'s advice.',
      'Do not put too much salt in the solution: it is dangerous.',
    ],
    danger: [
      'the child can no longer drink or breastfeed',
      'the child vomits everything they drink',
      'the child is very weak, sleepy, or has sunken eyes',
      'there is blood in the stools',
      'the child has a fever',
    ],
  },
  fievre: {
    titre: 'Fever (malaria?)',
    faire: [
      'Any fever can be malaria: go to the health post the same day for a rapid test (RDT).',
      'Give the person plenty to drink.',
      'Remove extra clothing. Wipe the body with a cloth soaked in lukewarm water.',
      'Paracetamol can bring the fever down, at the dose indicated for the person\'s age.',
      'Sleep under an insecticide-treated mosquito net.',
    ],
    eviter: [
      'Do not take leftover malaria medicine without a test.',
      'Do not put the child in cold water.',
      'Do not wait several days before seeing a health worker.',
    ],
    danger: [
      'convulsions, or the person is very drowsy',
      'they can no longer drink or eat',
      'they vomit everything',
      'it is a pregnant woman or a baby under 2 months',
    ],
  },
};
