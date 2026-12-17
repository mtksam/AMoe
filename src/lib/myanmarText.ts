/**
 * Lightweight Burmese Zawgyi <-> Unicode normalizer for search & display compatibility.
 * Ensures search queries typed in either Zawgyi or Unicode match Myanmar content reliably.
 */

const ZAWGYI_DETECT_REGEX =
  /[\u1031][\u1000-\u1021]|[\u103B-\u103E\u1060-\u1097]|[\u102D\u102E\u1032\u1036][\u1033\u1034]|^\u1031/;

export function isLikelyZawgyi(input: string): boolean {
  return ZAWGYI_DETECT_REGEX.test(input);
}

const ZAWGYI_RULES: Array<[RegExp, string]> = [
  [/\u106A/g, '\u1009'],
  [/\u106B/g, '\u100A'],
  [/\u108E/g, '\u100B\u1039\u100C'],
  [/\u106C/g, '\u100D\u1039\u100D'],
  [/\u106D/g, '\u100D\u1039\u100E'],
  [/\u106F/g, '\u100F\u1039\u100D'],
  [/\u1070/g, '\u1010\u1039\u1010'],
  [/\u1071|\u1072/g, '\u1010\u1039\u1011'],
  [/\u1073|\u1074/g, '\u1012\u1039\u1013'],
  [/\u1075/g, '\u1013\u1039\u1013'],
  [/\u1076/g, '\u1014\u1039\u1012'],
  [/\u1077/g, '\u1014\u1039\u1013'],
  [/\u1078/g, '\u1015\u1039\u1015'],
  [/\u1079/g, '\u1016\u1039\u1016'],
  [/\u107A/g, '\u1017\u1039\u1017'],
  [/\u107B/g, '\u1018\u1039\u1018'],
  [/\u107C/g, '\u1019\u1039\u1018'],
  [/\u1085/g, '\u101C\u1039\u101C'],
  [/\u1086/g, '\u103F'],
  [/\u108F/g, '\u1014'],
  [/\u1090/g, '\u101B'],
  [/\u1091/g, '\u100F\u1039\u100D'],
  [/\u1092/g, '\u100B\u1039\u100C'],
  [/\u1094|\u1095/g, '\u1037'],
  [/\u1097/g, '\u100B\u1039\u100B'],
  // Medial ya / ra / wa / ha
  [/\u103A/g, '\u103B'],
  [/\u107E|\u107F|\u1080|\u1081|\u1082|\u1083|\u1084/g, '\u103C'],
  [/\u103C/g, '\u103D'],
  [/\u103D/g, '\u103E'],
  [/\u1087|\u1088/g, '\u103E'],
  [/\u108A/g, '\u103D\u103E'],
  // Kinzi
  [/\u1064/g, '\u1004\u103A\u1039'],
  // Virama / Asat
  [/\u1039/g, '\u103A'],
  // Reorder pre-base vowel E (U+1031) after consonant + medials
  [/\u1031([\u1000-\u1021])([\u103B-\u103E]*)/g, '$1$2\u1031'],
  // Tall aa / short aa
  [/\u105A/g, '\u102B\u103A'],
  // Normalize whitespace
  [/\s+/g, ' '],
];

export function normalizeMyanmarSearch(text: string): string {
  if (!text) return '';
  let normalized = text.trim().toLowerCase();
  if (isLikelyZawgyi(text)) {
    for (const [pattern, replacement] of ZAWGYI_RULES) {
      normalized = normalized.replace(pattern, replacement);
    }
  }
  return normalized
    .replace(/[\u200B\u200C\u200D]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
