// Normalise un numéro de téléphone au format international E.164 (+222XXXXXXXX).
// Les numéros mauritaniens à 8 chiffres reçoivent l'indicatif par défaut.
export function normalizePhone(raw, defaultCountryCode = '222') {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  if (trimmed.startsWith('+')) {
    // déjà international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.length === 8) {
    digits = defaultCountryCode + digits;
  } else if (!digits.startsWith(defaultCountryCode)) {
    return null;
  }

  // E.164 : 8 à 15 chiffres au total
  if (digits.length < 8 || digits.length > 15) return null;
  // Mauritanie : 8 chiffres après l'indicatif, mobiles commençant par 2, 3 ou 4
  if (digits.startsWith('222') && !/^222[234]\d{7}$/.test(digits)) return null;
  return `+${digits}`;
}
