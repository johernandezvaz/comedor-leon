/** Reglas de captura del número de empleado (también se validan en el servidor). */
export const EMPLOYEE_NUMBER_MAX_DIGITS = 8

/** Agrega un dígito a lo capturado respetando el máximo; ignora lo que no sea dígito. */
export function appendDigit(current: string, key: string): string {
  if (!/^[0-9]$/.test(key)) return current
  if (current.length >= EMPLOYEE_NUMBER_MAX_DIGITS) return current
  return current + key
}

/** Quita ceros a la izquierda: "00123" → "123". Devuelve "" si no hay número válido. */
export function normalizeEmployeeNumber(raw: string): string {
  const digits = raw.trim()
  if (!/^[0-9]{1,8}$/.test(digits)) return ''
  return digits.replace(/^0+/, '')
}
