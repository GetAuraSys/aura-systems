// Misma regla que normalizeMxPhone del bot (aura-whatsapp-bot/src/utils/phone.js):
// 521 + últimos 10 dígitos. Devuelve null si hay menos de 10 dígitos.
export function normalizeMxPhone(rawPhone: unknown): string | null {
  if (!rawPhone || typeof rawPhone !== 'string') return null
  const digitsOnly = rawPhone.replace(/\D/g, '')
  if (digitsOnly.length < 10) return null
  return `521${digitsOnly.slice(-10)}`
}
