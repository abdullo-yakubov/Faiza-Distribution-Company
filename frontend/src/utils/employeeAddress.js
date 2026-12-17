// Keep the stored address format compatible with existing personnel cards.
export function parseEmployeeAddress(value = '') {
  const text = String(value || '');
  const match = /^\u0433\. ([^,]+), \u0443\u043b\. ([^,]+), \u0434\. ([^,]+)(?:, \u043a\u0432\. ([^,]+))?$/.exec(text);
  return match ? {city: match[1], street: match[2], building: match[3], apartment: match[4] || '', legacy: ''}
    : {city: '', street: '', building: '', apartment: '', legacy: text};
}

export function formatEmployeeAddress({city = '', street = '', building = '', apartment = ''}) {
  const parts = [city, street, building, apartment].map(value => String(value).trim());
  if (!parts.slice(0, 3).every(Boolean) || parts.some(value => value.includes(',') || /[\r\n\0]/.test(value))) return null;
  return `\u0433. ${parts[0]}, \u0443\u043b. ${parts[1]}, \u0434. ${parts[2]}` + (parts[3] ? `, \u043a\u0432. ${parts[3]}` : '');
}