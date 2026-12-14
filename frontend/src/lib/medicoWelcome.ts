/** Nombre para el saludo; si no hay nombre completo, usa el login. */
export function medicoWelcomeDisplayName(
  medicoNombre: string | null | undefined,
  username: string | null | undefined,
): string {
  const name = medicoNombre?.trim();
  const user = username?.trim();
  if (name) return name;
  return user ?? "";
}

/** Muestra píldora @usuario cuando el nombre completo difiere del login. */
export function shouldShowMedicoUsernamePill(
  medicoNombre: string | null | undefined,
  username: string | null | undefined,
): boolean {
  const name = medicoNombre?.trim();
  const user = username?.trim();
  if (!user || !name) return false;
  return name.toUpperCase() !== user.toUpperCase();
}